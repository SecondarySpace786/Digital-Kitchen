import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { NextResponse } from "next/server";
import { normalizePhone, type Identity } from "@/lib/cx/recognition";
import { sendEmail } from "@/lib/email";
import { AppError } from "@/lib/errors";
import { logError } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import type { PreferenceInput, VerifyInput } from "@/lib/validations/guest";
import { isPhoneCodeConfigured, sendPhoneCode } from "@/lib/whatsapp-code";
import type { CookieReader } from "@/services/guest.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { branchesSharingGuests, linkProven } from "@/services/organization/people.service";
import { organizationReadyIn } from "@/services/organization/ready";
import { cxReady, requireCx } from "./ready";
import { findKnownCustomers } from "./recognition.service";

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const CODES_PER_WINDOW = 3;
const DAY = 86_400;
const REMEMBER_SECONDS = 30 * DAY;
/** Without "remember me", the browser forgets on closing and the server after this long. */
const SHORT_SECONDS = 12 * 3600;

type Channel = "EMAIL" | "PHONE";
interface Restaurant { id: string; name: string }

export const identityCookieName = (restaurantId: string) => `tableos_guest_${restaurantId}`;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function hashCode(restaurantId: string, contact: string, code: string) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Set AUTH_SECRET to use verification codes.");
  return createHmac("sha256", secret).update(`${restaurantId}:${contact}:${code}`).digest("hex");
}

const customerFields = { id: true, name: true, email: true, phone: true, preference: true } satisfies Prisma.CustomerSelect;

async function liveSession(restaurantId: string, readCookie: CookieReader) {
  const token = readCookie(identityCookieName(restaurantId));
  if (!token) return null;
  const session = await prisma.customerSession.findUnique({ where: { tokenHash: hashToken(token) }, include: { customer: { select: customerFields } } });
  return session && session.restaurantId === restaurantId && !session.revokedAt && session.expiresAt >= new Date() ? session : null;
}

/** Somebody who proved a contact in one branch is the same person in the branches that share customers with it. */
async function sessionElsewhere(restaurantId: string, readCookie: CookieReader) {
  for (const branchId of await branchesSharingGuests(restaurantId)) {
    const session = await liveSession(branchId, readCookie);
    if (session) return session;
  }
  return null;
}

/** The person this browser proved to be at this restaurant, if any. */
export async function readGuestIdentity(restaurantId: string, readCookie: CookieReader) {
  if (!(await cxReady())) return null;
  // Being recognised is optional. When it fails, the guest goes on as an unknown guest and can still order.
  const session = await identify(restaurantId, readCookie).catch((error) => {
    logError("GUEST_IDENTITY", error);
    return null;
  });
  if (!session) return null;
  const { customer, channel, contact } = session;
  const saved = customer?.preference;
  return {
    customerId: customer?.id ?? null,
    name: customer?.name ?? null,
    channel: channel as Channel,
    contact,
    email: customer?.email ?? (channel === "EMAIL" ? contact : null),
    remembered: session.remembered,
    preference: saved ? { language: saved.language, allergies: saved.allergies, diets: saved.diets, favourites: saved.favourites as string[] } : null,
  };
}
async function identify(restaurantId: string, readCookie: CookieReader) {
  const own = await liveSession(restaurantId, readCookie);
  if (own) return own;
  const other = await sessionElsewhere(restaurantId, readCookie);
  if (!other) return null;
  const channel = other.channel as Channel;
  const customerId = await customerFor(restaurantId, channel, other.contact);
  await linkProven(restaurantId, customerId, channel, other.contact);
  return { ...other, customer: customerId ? await prisma.customer.findUnique({ where: { id: customerId }, select: customerFields }) : null };
}
export type GuestIdentity = NonNullable<Awaited<ReturnType<typeof readGuestIdentity>>>;

/** How a proven identity is passed to recognition. A shared phone stays uncertain. */
export const provenIdentity = (verified: GuestIdentity | null): Identity =>
  !verified ? {} : verified.customerId ? { customerId: verified.customerId } : verified.channel === "PHONE" ? { phone: verified.contact } : { verifiedEmail: verified.contact };

export const phoneCodesAvailable = () => isPhoneCodeConfigured();

/** The reply is the same whether or not the contact is known, so it reveals nothing about anyone. */
export async function sendCode(restaurant: Restaurant, channel: Channel, rawContact: string) {
  await requireCx();
  const contact = channel === "PHONE" ? normalizePhone(rawContact) : rawContact;
  if (channel === "PHONE" && !isPhoneCodeConfigured()) throw new AppError("Phone codes are not available here. Please use your email.", 503, "PHONE_CODES_UNAVAILABLE");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`code:${restaurant.id}:${contact}`}))`;
    const recent = await tx.contactVerification.count({ where: { restaurantId: restaurant.id, contact, createdAt: { gte: new Date(Date.now() - CODE_MINUTES * 60_000) } } });
    if (recent >= CODES_PER_WINDOW) throw new AppError("Too many codes were requested. Please wait a few minutes.", 429, "RATE_LIMITED");
    await tx.contactVerification.create({
      data: { restaurantId: restaurant.id, channel, contact, codeHash: hashCode(restaurant.id, contact, code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) },
    });
  });

  const line = `Your code for ${restaurant.name} is ${code}. It works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this message.`;
  const result = channel === "PHONE"
    ? await sendPhoneCode(restaurant.id, contact, code)
    : await sendEmail({
        restaurantId: restaurant.id, to: contact, subject: `${code} is your ${restaurant.name} code`, text: line, html: `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`,
        fromName: restaurant.name, logTag: "EMAIL_VERIFICATION",
      });
  if (!result.sent) throw new AppError("The code could not be sent. Please ask our staff for help.", 503, "EMAIL_NOT_SENT");
}

/** Contacts that were proven for these customers, here or in a branch that shares customers. Typed contacts are not among them. */
async function provenContacts(db: Prisma.TransactionClient, customerIds: string[]) {
  const sessions = await db.customerSession.findMany({ where: { customerId: { in: customerIds } }, select: { customerId: true, channel: true, contact: true }, distinct: ["customerId", "channel", "contact"] });
  const links = (await organizationReadyIn(db)) ? await db.organizationCustomerLink.findMany({ where: { customerId: { in: customerIds } }, select: { customerId: true, person: { select: { phone: true, email: true } } } }) : [];
  return new Map(customerIds.map((id) => [id, new Set([
    ...sessions.filter((s) => s.customerId === id).map((s) => s.contact),
    ...links.filter((l) => l.customerId === id).flatMap(({ person }) => [person.phone, person.email].filter((c) => c !== null)),
  ])]));
}

/**
 * The customer behind a proven contact: the only match, a new record, or nobody when several share it.
 * A record that somebody else proved is never handed over because this contact was typed on it as well.
 * `signedInAs` is the customer the same browser already proved to be.
 */
async function customerFor(restaurantId: string, channel: Channel, contact: string, signedInAs?: string | null): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer:${restaurantId}:${contact}`}))`;
    const known = await findKnownCustomers(restaurantId, channel === "PHONE" ? { phone: contact } : { email: contact }, tx);
    const matches = known.filter((c) => channel === "EMAIL" || normalizePhone(c.phone) === contact);
    if (matches.length) {
      const proven = await provenContacts(tx, matches.map((c) => c.id));
      const theirs = matches.filter((c) => proven.get(c.id)!.has(contact) || c.id === signedInAs);
      const free = matches.filter((c) => !proven.get(c.id)!.size);
      const [only, ...more] = theirs.length ? theirs : free;
      return only && !more.length ? only.id : null;
    }
    return (await tx.customer.create({ data: { restaurantId, ...(channel === "EMAIL" ? { email: contact } : { phone: contact }) } })).id;
  });
}

export async function confirmCode(restaurantId: string, input: Extract<VerifyInput, { action: "confirm" }>, signedInAs?: string | null) {
  await requireCx();
  const contact = input.channel === "PHONE" ? normalizePhone(input.contact) : input.contact;
  const latest = await prisma.contactVerification.findFirst({ where: { restaurantId, channel: input.channel, contact, verifiedAt: null }, orderBy: { createdAt: "desc" } });
  const invalid = new AppError("That code is wrong or has expired.", 400, "INVALID_CODE");
  if (!latest || latest.expiresAt < new Date()) throw invalid;
  // Counted before comparing, so parallel guesses cannot exceed the limit.
  const counted = await prisma.contactVerification.updateMany({ where: { id: latest.id, verifiedAt: null, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
  if (!counted.count || !timingSafeEqual(Buffer.from(latest.codeHash), Buffer.from(hashCode(restaurantId, contact, input.code)))) throw invalid;
  // A code works once, even when two copies of the request arrive together.
  const used = await prisma.contactVerification.updateMany({ where: { id: latest.id, verifiedAt: null }, data: { verifiedAt: new Date() } });
  if (!used.count) throw invalid;

  const customerId = await customerFor(restaurantId, input.channel, contact, signedInAs);
  // The sign-in counts in this branch even when joining the records of other branches fails.
  await linkProven(restaurantId, customerId, input.channel, contact).catch((error) => logError("LINK_CUSTOMER", error));
  return startCustomerSession(restaurantId, { customerId, channel: input.channel, contact, remember: input.remember });
}

/** Remembers a browser whose contact has just been proven. */
export async function startCustomerSession(restaurantId: string, input: { customerId: string | null; channel: Channel; contact: string; remember: boolean }) {
  const { customerId, channel, contact, remember } = input;
  const token = randomBytes(32).toString("base64url");
  const seconds = remember ? REMEMBER_SECONDS : SHORT_SECONDS;
  await prisma.customerSession.create({
    data: { restaurantId, customerId, channel, contact, tokenHash: hashToken(token), remembered: remember, expiresAt: new Date(Date.now() + seconds * 1000) },
  });
  return { customerId, token, maxAge: remember ? seconds : undefined };
}

export function setIdentityCookie(response: NextResponse, restaurantId: string, session: { token: string; maxAge?: number }) {
  response.cookies.set(identityCookieName(restaurantId), session.token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: session.maxAge, path: "/",
  });
}

/** Ends this browser's session, or every session of the same customer. */
export async function forgetIdentity(restaurantId: string, readCookie: CookieReader, everywhere: boolean) {
  if (!(await cxReady())) return;
  // Signing out of one branch has to end the sign-in of another branch too, or it would bring the person straight back.
  for (const branchId of [restaurantId, ...(await branchesSharingGuests(restaurantId))]) {
    const session = await liveSession(branchId, readCookie);
    if (!session) continue;
    await prisma.customerSession.updateMany({
      where: { restaurantId: branchId, revokedAt: null, ...(everywhere && session.customerId ? { customerId: session.customerId } : { id: session.id }) },
      data: { revokedAt: new Date() },
    });
  }
}

/**
 * After someone proves who they are, gives them what the same browser did here as a guest.
 * Only rows made by this browser's own visits are touched, and only when nobody else is linked.
 */
export async function adoptGuestHistory(restaurantId: string, customerId: string, guestKey: string, sessionIds: string[]) {
  if (!sessionIds.length) return;
  const mine = { restaurantId, guestKey, sessionId: { in: sessionIds } };
  await prisma.$transaction(async (tx) => {
    await tx.order.updateMany({ where: { restaurantId, guestKey, diningSessionId: { in: sessionIds }, customerId: null }, data: { customerId } });
    await tx.guestParticipant.updateMany({ where: { ...mine, customerId: null }, data: { customerId } });
    await tx.review.updateMany({ where: { restaurantId, customerId: null, screening: { guestKey, sessionId: { in: sessionIds } } }, data: { customerId } });
    // Meals finished before the customer said who they are still earn what they should.
    const finished = await tx.order.findMany({ where: { restaurantId, diningSessionId: { in: sessionIds }, status: "COMPLETED" }, select: { id: true }, orderBy: { id: "asc" } });
    for (const { id } of finished) await syncOrderLoyalty(tx, id);
    const complaints = await tx.complaint.findMany({ where: { ...mine, customerId: null }, select: { id: true } });
    if (!complaints.length) return;
    const ids = { in: complaints.map((c) => c.id) };
    await tx.complaint.updateMany({ where: { id: ids }, data: { customerId, identityVerified: true } });
    await tx.serviceRecovery.updateMany({ where: { complaintId: ids, customerId: null }, data: { customerId } });
    await tx.complaintEvent.createMany({ data: complaints.map((c) => ({ restaurantId, complaintId: c.id, kind: "CUSTOMER", message: "The guest confirmed who they are", actorName: "Guest" })) });
  }, { timeout: 15_000, maxWait: 10_000 });
}

export async function savePreference(restaurantId: string, customerId: string, input: PreferenceInput) {
  await requireCx();
  const { favourites } = input;
  const known = favourites?.length ? await prisma.menuItem.findMany({ where: { restaurantId, id: { in: favourites } }, select: { id: true } }) : [];
  const data = { ...input, favourites: favourites && known.map((dish) => dish.id) };
  await prisma.customerPreference.upsert({ where: { customerId }, create: { restaurantId, customerId, ...data }, update: data });
}
