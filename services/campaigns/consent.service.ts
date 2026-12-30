import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getPublicAppUrl } from "@/lib/app-url";
import { AppError } from "@/lib/errors";
import { CONSENT_CHANNELS, type ConsentChannel } from "@/lib/loyalty/campaigns";
import { prisma } from "@/lib/prisma";
import type { Tx } from "@/services/loyalty/ledger.service";

const CHANNELS = Object.keys(CONSENT_CHANNELS) as ConsentChannel[];
export type ConsentMap = Record<ConsentChannel, boolean>;

export async function readConsents(db: Tx, customerId: string): Promise<ConsentMap> {
  const rows = await db.marketingConsent.findMany({ where: { customerId, granted: true }, select: { channel: true } });
  return Object.fromEntries(CHANNELS.map((c) => [c, rows.some((r) => r.channel === c)])) as ConsentMap;
}

/** Saves only what really changed, with when and where the customer decided it. */
export async function saveConsents(tx: Tx, input: { restaurantId: string; customerId: string; changes: Partial<ConsentMap>; source: string }) {
  const { restaurantId, customerId, source } = input;
  const current = await readConsents(tx, customerId);
  for (const channel of CHANNELS) {
    const granted = input.changes[channel];
    if (granted === undefined || granted === current[channel]) continue;
    const data = { granted, source, changedAt: new Date() };
    await tx.marketingConsent.upsert({ where: { customerId_channel: { customerId, channel } }, create: { restaurantId, customerId, channel, ...data }, update: data });
    await tx.marketingConsentEvent.create({ data: { restaurantId, customerId, channel, granted, source } });
  }
  return readConsents(tx, customerId);
}

function sign(customerId: string, channel: string) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Set AUTH_SECRET to send marketing messages.");
  return createHmac("sha256", secret).update(`unsubscribe:${customerId}:${channel}`).digest("base64url").slice(0, 32);
}

/** Works without signing in and never runs out, so leaving is always one step. */
export const unsubscribeLink = (customerId: string, channel: string) => `${getPublicAppUrl() ?? ""}/unsubscribe/${customerId}.${channel}.${sign(customerId, channel)}`;

export function readUnsubscribe(token: string): { customerId: string; channel: ConsentChannel } {
  const [customerId = "", channel = "", signature = ""] = token.split(".");
  const expected = Buffer.from(sign(customerId, channel));
  const given = Buffer.from(signature);
  if (!CHANNELS.includes(channel as ConsentChannel) || expected.length !== given.length || !timingSafeEqual(expected, given)) {
    throw new AppError("This link is not valid.", 400, "INVALID_LINK");
  }
  return { customerId, channel: channel as ConsentChannel };
}

export async function unsubscribe(token: string) {
  const { customerId, channel } = readUnsubscribe(token);
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { restaurantId: true, restaurant: { select: { name: true } } } });
  if (!customer) throw new AppError("This link is not valid.", 400, "INVALID_LINK");
  await prisma.$transaction((tx) => saveConsents(tx, { restaurantId: customer.restaurantId, customerId, changes: { [channel]: false }, source: "Unsubscribe link" }));
  return { restaurant: customer.restaurant.name, channel: CONSENT_CHANNELS[channel] };
}
