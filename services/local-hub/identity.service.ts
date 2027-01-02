import "server-only";
import { createHash, createHmac, randomBytes, randomInt, X509Certificate } from "node:crypto";
import type { LocalHub } from "@prisma/client";
import type { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { getPublicAppUrl } from "@/lib/app-url";
import { AppError, NotFoundError } from "@/lib/errors";
import type { PassClaims, pairHubSchema, Refused } from "@/lib/local-hub/cloud-protocol";
import { prisma } from "@/lib/prisma";
import { assertSharedLimit } from "@/lib/rate-limit";
import type { TenantSession } from "@/types";
import { requireLocalHub } from "./ready";

export type HubManager = TenantSession & { restaurantId: string };

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_MINUTES = 10;
/** As long as the till's own copy of the menu may be used without a connection. */
const PASS_HOURS = 72;
/** A Hub that was heard from this recently is surely still running. */
const STILL_RUNNING_MS = 3 * 60_000;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const plain = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const refused = (code: Refused, message: string) => new AppError(message, code === "REFUSED" ? 401 : 409, code);

/** A code to type on the computer that becomes the Hub. Only its fingerprint is stored. */
export async function createHubCode(manager: HubManager) {
  await requireLocalHub();
  const code = Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const expiresAt = new Date(Date.now() + CODE_MINUTES * 60_000);
  await prisma.$transaction([
    prisma.localHubPairing.deleteMany({ where: { restaurantId: manager.restaurantId, usedAt: null } }),
    prisma.localHubPairing.create({ data: { restaurantId: manager.restaurantId, codeHash: hash(code), createdById: manager.userId, createdByName: manager.name, expiresAt } }),
  ]);
  return { code: `${code.slice(0, 5)}-${code.slice(5)}`, expiresAt: expiresAt.toISOString() };
}

export async function pairHub(input: z.infer<typeof pairHubSchema>, ip: string, requestOrigin: string) {
  await assertSharedLimit(`hub-pair:${ip}`, 10, 10 * 60_000);
  await requireLocalHub();
  const certificate = new X509Certificate(input.certificate);
  if (!certificate.ca) throw new AppError("This certificate cannot be used.", 400);
  const now = new Date();
  const hub = await prisma.$transaction(async (tx) => {
    // Claimed in one step, so a code can never connect two Hubs.
    const claimed = await tx.localHubPairing.updateManyAndReturn({ where: { codeHash: hash(plain(input.code)), usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (!claimed.length) throw new AppError("This code is wrong, was already used or has expired. Make a new one in Settings.", 403, "WRONG_CODE");
    const [{ restaurantId, createdById, createdByName }] = claimed;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`local-hub:${restaurantId}`}))`;
    const before = await tx.localHub.findUnique({ where: { activeFor: restaurantId } });
    if (before) {
      await tx.localHub.update({ where: { id: before.id }, data: { activeFor: null, retiredAt: now, retiredByName: createdByName } });
      await tx.localHubEvent.updateMany({ where: { hubId: before.id, kind: "OUTAGE", endedAt: null }, data: { endedAt: now } });
      await tx.localHubEvent.create({ data: { restaurantId, hubId: before.id, kind: "REPLACED", message: `${before.name} was replaced by ${input.name}`, byName: createdByName } });
    }
    const created = await tx.localHub.create({
      data: {
        id: input.hubId, restaurantId, activeFor: restaurantId, name: input.name, tokenHash: hash(input.token), instanceId: input.instanceId, certificate: input.certificate, fingerprint: certificate.fingerprint256, version: input.version, addresses: input.addresses, port: input.port,
        lastSeenAt: now, pairedById: createdById, pairedByName: createdByName,
      },
      include: { restaurant: { select: { name: true } } },
    });
    await tx.localHubEvent.create({ data: { restaurantId, hubId: created.id, kind: "PAIRED", message: `${input.name} was connected`, byName: createdByName } });
    await recordStaffActivitySafe(tx, { restaurantId, userId: createdById ?? "", action: `Connected the Local Hub ${input.name}`, entityType: "LocalHub", entityId: created.id });
    return created;
  });
  const own = getPublicAppUrl();
  return { restaurantId: hub.restaurantId, restaurantName: hub.restaurant.name, origins: [...new Set([requestOrigin, ...(own ? [new URL(own).origin] : [])])] };
}

/** The Hub behind a token. Its name for the restaurant comes from here, never from what it sends. */
export async function hubOf(authorization: string | null) {
  const token = /^Bearer ([\w-]{43,100})$/.exec(authorization ?? "")?.[1];
  const hub = token ? await prisma.localHub.findUnique({ where: { tokenHash: hash(token) }, include: { restaurant: { select: { isActive: true } } } }) : null;
  if (!hub || !hub.restaurant.isActive) throw refused("REFUSED", "This Hub no longer has access. Connect it again from Settings.");
  return hub;
}

/** Two computers with the same identity would give two answers to the same question, so only one may work. */
export function assertOnlyInstance(hub: Pick<LocalHub, "instanceId" | "lastSeenAt">, instanceId: string, now: number) {
  if (hub.instanceId && hub.instanceId !== instanceId && hub.lastSeenAt && now - hub.lastSeenAt.getTime() < STILL_RUNNING_MS) throw refused("COPY", "Another computer is already working as this Hub. Stop it first.");
}

/** Proof of who is signed in, for a Hub that cannot ask the cloud. Signed with what only the two of them know. */
export function passFor(hub: Pick<LocalHub, "id" | "tokenHash">, userId: string, now = Date.now()) {
  const claims: PassClaims = { hub: hub.id, user: userId, until: now + PASS_HOURS * 3_600_000 };
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return { pass: `${body}.${createHmac("sha256", hub.tokenHash).update(body).digest("base64url")}`, until: claims.until };
}

const activeHub = (restaurantId: string) => prisma.localHub.findUnique({ where: { activeFor: restaurantId } });

async function requireActive(manager: HubManager) {
  await requireLocalHub();
  const hub = await activeHub(manager.restaurantId);
  if (!hub) throw new NotFoundError("No Local Hub is connected.");
  return hub;
}

/** Ends a Hub's access at once. Its token stops working, and so do the passes signed with it. */
export async function removeHub(manager: HubManager) {
  const hub = await requireActive(manager);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.localHub.update({ where: { id: hub.id }, data: { activeFor: null, retiredAt: now, retiredByName: manager.name, tokenHash: hash(randomBytes(32).toString("hex")) } });
    await tx.localHubEvent.updateMany({ where: { hubId: hub.id, kind: "OUTAGE", endedAt: null }, data: { endedAt: now } });
    await tx.localHubEvent.create({ data: { restaurantId: manager.restaurantId, hubId: hub.id, kind: "REMOVED", message: `${hub.name} was removed`, byName: manager.name } });
    await recordStaffActivitySafe(tx, { restaurantId: manager.restaurantId, userId: manager.userId, action: `Removed the Local Hub ${hub.name}`, entityType: "LocalHub", entityId: hub.id });
  });
}

export async function revokeDevice(manager: HubManager, deviceId: string) {
  const hub = await requireActive(manager);
  const done = await prisma.localHubDevice.updateMany({ where: { hubId: hub.id, id: deviceId, restaurantId: manager.restaurantId }, data: { revokedAt: new Date(), revokedByName: manager.name } });
  if (!done.count) throw new NotFoundError("Device not found.");
  await recordStaffActivitySafe(prisma, { restaurantId: manager.restaurantId, userId: manager.userId, action: "Took away local access of a device", entityType: "LocalHubDevice", entityId: deviceId });
}

/** Public by nature: it lets a device check the Hub, and proves nothing about whoever holds it. */
export async function certificateOf(hubId: string) {
  await requireLocalHub();
  const hub = await prisma.localHub.findUnique({ where: { id: hubId }, select: { certificate: true, retiredAt: true } });
  if (!hub || hub.retiredAt) throw new NotFoundError("This Hub is no longer connected.");
  return hub.certificate;
}
