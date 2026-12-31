import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { DeliveryCode } from "@prisma/client";
import type { DeliverySettingsData } from "@/lib/delivery/settings";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/access";
import type { TenantSession } from "@/types";
import type { LockedDelivery, Tx } from "./job.service";

const secret = () => process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || (process.env.NODE_ENV === "production" ? "" : "delivery-codes-local");

function sign(purpose: string, deliveryId: string, value: string) {
  const key = secret();
  if (!key) throw new AppError("Delivery codes need AUTH_SECRET to be set.", 503, "SECRET_MISSING");
  return createHmac("sha256", key).update(`delivery-${purpose}:${deliveryId}:${value}`).digest();
}

/** The code itself is never stored. Only someone allowed to see the tracking page can have it worked out again. */
const digits = (deliveryId: string, nonce: string) => String(sign("code", deliveryId, nonce).readUInt32BE(0) % 1_000_000).padStart(6, "0");
const hash = (deliveryId: string, code: string) => sign("check", deliveryId, code).toString("hex");
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function fresh(deliveryId: string, minutes: number) {
  const nonce = randomBytes(16).toString("hex");
  return { nonce, codeHash: hash(deliveryId, digits(deliveryId, nonce)), expiresAt: new Date(Date.now() + minutes * 60_000), attempts: 0 };
}

/** Makes a code when the food leaves, and a new one for every new trip. */
export async function issueCode(tx: Tx, delivery: Pick<LockedDelivery, "id" | "restaurantId">, settings: DeliverySettingsData) {
  if (!settings.confirm.code) return;
  const data = { ...fresh(delivery.id, settings.confirm.codeMinutes), sends: 1, usedAt: null };
  await tx.deliveryCode.upsert({ where: { deliveryId: delivery.id }, create: { ...data, deliveryId: delivery.id, restaurantId: delivery.restaurantId }, update: data });
}

export const dropCode = (tx: Tx, deliveryId: string) => tx.deliveryCode.deleteMany({ where: { deliveryId } });

/** For the customer's own tracking page only. */
export const codeForCustomer = (deliveryId: string, row: DeliveryCode | null) =>
  row && !row.usedAt ? { code: row.expiresAt > new Date() ? digits(deliveryId, row.nonce) : null, expiresAt: row.expiresAt.toISOString(), expired: row.expiresAt <= new Date() } : null;

/** A customer asking for another code, for example after it ran out. */
export async function renewCode(deliveryId: string, settings: DeliverySettingsData) {
  const row = await prisma.deliveryCode.findUnique({ where: { deliveryId } });
  if (!row || row.usedAt) throw new NotFoundError("There is no code for this delivery.");
  // Conditional update: two requests at once cannot pass the limit.
  const { count } = await prisma.deliveryCode.updateMany({
    where: { deliveryId, usedAt: null, nonce: row.nonce, sends: { lt: settings.confirm.maxCodes } },
    data: { ...fresh(deliveryId, settings.confirm.codeMinutes), sends: { increment: 1 } },
  });
  if (!count) throw new AppError("No more codes can be made for this delivery. Please call the restaurant.", 429, "CODE_LIMIT");
}

export type CodeCheck = "OK" | "WRONG" | "EXPIRED" | "LOCKED" | "USED" | "MISSING";

/** Runs in its own transaction, so a wrong try stays counted when the delivery itself is refused. */
export async function checkCode(deliveryId: string, code: string, settings: DeliverySettingsData): Promise<CodeCheck> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "DeliveryCode" WHERE "deliveryId" = ${deliveryId} FOR UPDATE`;
    const row = await tx.deliveryCode.findUnique({ where: { deliveryId } });
    if (!row) return "MISSING";
    if (row.usedAt) return "USED";
    if (row.attempts >= settings.confirm.maxTries) return "LOCKED";
    if (row.expiresAt <= new Date()) return "EXPIRED";
    if (sameHash(row.codeHash, hash(deliveryId, code))) return "OK";
    const { attempts } = await tx.deliveryCode.update({ where: { deliveryId }, data: { attempts: { increment: 1 } } });
    return attempts >= settings.confirm.maxTries ? "LOCKED" : "WRONG";
  });
}

export const CODE_PROBLEM: Record<Exclude<CodeCheck, "OK">, string> = {
  WRONG: "This code is not right. Ask the customer to read it again.",
  EXPIRED: "This code has run out. Ask the customer to tap \"New code\" on their tracking page.",
  LOCKED: "Too many wrong codes. Ask a manager to confirm this delivery.",
  USED: "This code was already used.",
  MISSING: "There is no code for this delivery. Ask a manager to confirm it.",
};

/** Single use: the second of two identical requests finds the code already spent. */
export async function spendCode(tx: Tx, deliveryId: string, code: string) {
  const { count } = await tx.deliveryCode.updateMany({ where: { deliveryId, usedAt: null, codeHash: hash(deliveryId, code), expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
  if (!count) throw new AppError("This code can no longer be used. Ask the customer for the current one.", 409, "CODE_SPENT");
}

const SIGNATURES: [string, (b: Buffer) => boolean][] = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/webp", (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP"],
];
const MAX_PROOF = 3 * 1024 * 1024;

/** The type is read from the file's own bytes, not from what the browser claims. */
export async function saveProof(input: { restaurantId: string; deliveryId: string; kind: "PHOTO" | "SIGNATURE"; content: Buffer; by: string }) {
  const { content } = input;
  if (!content.length || content.length > MAX_PROOF) throw new AppError("Use a picture of up to 3 MB.", 400, "FILE_SIZE");
  const mime = SIGNATURES.find(([, matches]) => matches(content))?.[0];
  if (!mime) throw new AppError("Use a JPG, PNG or WebP picture.", 400, "FILE_TYPE");
  if ((await prisma.deliveryProof.count({ where: { deliveryId: input.deliveryId } })) >= 6) throw new AppError("This delivery already has enough pictures.", 400, "FILE_LIMIT");
  const row = await prisma.deliveryProof.create({
    data: {
      restaurantId: input.restaurantId, deliveryId: input.deliveryId, kind: input.kind, mime, size: content.length, content: new Uint8Array(content),
      fileName: `${input.kind.toLowerCase()}.${mime.split("/")[1]}`, uploadedBy: input.by,
    },
    select: { id: true, kind: true },
  });
  return row;
}

/** Staff who manage deliveries, or the rider who made this one. */
export async function readProof(viewer: TenantSession & { restaurantId: string }, id: string) {
  const proof = await prisma.deliveryProof.findFirst({ where: { id, restaurantId: viewer.restaurantId }, include: { delivery: { select: { rider: { select: { profile: { select: { userId: true } } } } } } } });
  if (!proof) throw new NotFoundError("Picture not found.");
  if (!can(viewer, "delivery.manage") && proof.delivery.rider?.profile?.userId !== viewer.userId) throw new ForbiddenError();
  return proof;
}

/** Deletes pictures that are older than the restaurant wants to keep them. */
export const purgeProofs = (restaurantId: string, days: number) =>
  prisma.deliveryProof.deleteMany({ where: { restaurantId, createdAt: { lt: new Date(Date.now() - days * 86_400_000) } } });
