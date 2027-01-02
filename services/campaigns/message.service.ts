import "server-only";
import type { MarketingMessage, Prisma } from "@prisma/client";
import { getPublicAppUrl } from "@/lib/app-url";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { renderMarketingEmail, sendEmail } from "@/lib/email";
import { formatDate } from "@/lib/loyalty/dates";
import { CONSENT_CHANNELS, personalize, permissionsFor, type MessageChannel } from "@/lib/loyalty/campaigns";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { organizationReadyIn } from "@/services/organization/ready";
import { readProgram, type Tx } from "@/services/loyalty/ledger.service";
import { readConsents, unsubscribeLink } from "./consent.service";

export const MESSAGE_STATUSES = { QUEUED: "Waiting", SENDING: "Sending", SENT: "Sent", SUPPRESSED: "Not sent", FAILED: "Failed", CANCELLED: "Cancelled" } as const;
/** Longer than any single send can take, so a lease that ran out means the server stopped halfway. */
const LEASE_MS = 3 * 60_000;
const WEEK_MS = 7 * 86_400_000;

export interface NewMessage {
  restaurantId: string;
  customerId: string;
  key: string;
  channel: MessageChannel;
  purpose: "MARKETING" | "BIRTHDAY" | "REWARDS";
  subject: string;
  body: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  imageUrl?: string | null;
  offerId?: string | null;
  campaignId?: string | null;
  automationId?: string | null;
}

/** Adds messages to the queue. The same key is only ever queued once. */
export async function queueMessages(tx: Tx, messages: NewMessage[]) {
  // Set here because the database clock can run slightly ahead, which would hold a message back until the next run.
  const dueAt = new Date();
  return messages.length ? (await tx.marketingMessage.createMany({ data: messages.map((m) => ({ ...m, dueAt })), skipDuplicates: true })).count : 0;
}

export interface Extra { coupon?: string; reward?: string; expiry?: Date | null }
/** Fills the customer's own details into a text. */
export async function wordingFor(tx: Tx, restaurantId: string) {
  const [restaurant, levels, branch] = await Promise.all([
    tx.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true, timezone: true, address: true, phone: true, slug: true } }), tx.membershipLevel.findMany({ where: { restaurantId }, select: { id: true, name: true } }),
    organizationReadyIn(tx).then((ready) => (ready ? tx.branch.findUnique({ where: { restaurantId }, select: { city: true } }) : null)),
  ]);
  return (text: string, customer: { name: string | null; points: number; levelId: string | null }, extra: Extra = {}) => personalize(text, {
    name: customer.name ?? "there", restaurant: restaurant.name, points: String(customer.points), level: levels.find((l) => l.id === customer.levelId)?.name ?? "",
    coupon: extra.coupon ?? "", reward: extra.reward ?? "", expiry: extra.expiry ? formatDate(extra.expiry, restaurant.timezone) : "",
    address: restaurant.address ?? "", phone: restaurant.phone ?? "", city: branch?.city ?? "", link: absolute(`/delivery/${restaurant.slug}`) ?? "", menu: absolute(`/restaurants/${restaurant.slug}`) ?? "",
  });
}

const absolute = (url: string | null) => (url?.startsWith("/") ? `${getPublicAppUrl() ?? ""}${url}` : url);

/** Takes messages off the queue so that no other server can send the same one. */
async function claim(restaurantId: string, now: Date, limit: number) {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "MarketingMessage" SET status = 'SENDING', "leaseUntil" = ${new Date(now.getTime() + LEASE_MS)}, attempts = attempts + 1
    WHERE id IN (
      SELECT q.id FROM "MarketingMessage" q LEFT JOIN "Campaign" c ON c.id = q."campaignId"
      WHERE q."restaurantId" = ${restaurantId} AND q.status = 'QUEUED' AND q."dueAt" <= ${now} AND (q."campaignId" IS NULL OR c.status = 'PROCESSING')
      ORDER BY q."dueAt", q.id LIMIT ${limit} FOR UPDATE OF q SKIP LOCKED
    ) RETURNING id`;
  return prisma.marketingMessage.findMany({ where: { id: { in: rows.map((r) => r.id) } }, include: { customer: { select: { name: true, email: true, phone: true, membership: { select: { status: true } } } } } });
}
type Claimed = Awaited<ReturnType<typeof claim>>[number];

/** The last check before a message leaves. Anything that changed since it was queued counts. */
async function stopReason(message: Claimed, perWeek: number, now: Date): Promise<string | null> {
  const consents = await readConsents(prisma, message.customerId);
  const missing = permissionsFor(message.channel, message.purpose).find((p) => !consents[p]);
  if (missing) return `No permission: ${CONSENT_CHANNELS[missing]}`;
  if (message.customer.membership?.status === "SUSPENDED") return "Membership is paused";
  if (message.channel === "EMAIL" && !message.customer.email) return "No email address";
  if (message.channel === "WHATSAPP" && !message.customer.phone) return "No phone number";
  if (message.campaignId && !(await prisma.campaign.count({ where: { id: message.campaignId, status: "PROCESSING" } }))) return "Campaign was stopped";
  if (message.automationId && !(await prisma.automation.count({ where: { id: message.automationId, isActive: true } }))) return "Automation was switched off";
  if (message.purpose === "MARKETING" && message.channel !== "IN_APP") {
    const recent = await prisma.marketingMessage.count({ where: { customerId: message.customerId, purpose: "MARKETING", channel: { not: "IN_APP" }, status: "SENT", sentAt: { gte: new Date(now.getTime() - WEEK_MS) } } });
    if (recent >= perWeek) return `Already had ${recent} promotional messages this week`;
  }
  return null;
}

async function templateOf(message: MarketingMessage): Promise<{ name: string; languageCode: string } | null> {
  const parts: unknown[] = message.campaignId
    ? [(await prisma.campaign.findUnique({ where: { id: message.campaignId }, select: { content: true } }))?.content]
    : (((await prisma.automation.findUnique({ where: { id: message.automationId ?? "" }, select: { actions: true } }))?.actions ?? []) as unknown[]);
  const found = (parts as { whatsappTemplate?: string; whatsappLanguage?: string }[]).find((p) => p?.whatsappTemplate);
  return found ? { name: found.whatsappTemplate!, languageCode: found.whatsappLanguage || "en" } : null;
}

async function transmit(message: Claimed, restaurant: { name: string; logoUrl: string | null }): Promise<{ sent: boolean; reason?: string }> {
  if (message.channel === "IN_APP") return { sent: true };
  const leave = unsubscribeLink(message.customerId, message.channel);
  if (message.channel === "EMAIL") {
    const email = renderMarketingEmail({
      restaurantName: restaurant.name, logoUrl: absolute(restaurant.logoUrl), subject: message.subject, body: message.body, imageUrl: absolute(message.imageUrl),
      cta: message.ctaUrl ? { label: message.ctaLabel || "Open", url: absolute(message.ctaUrl)! } : null, unsubscribeUrl: leave,
    });
    return sendEmail({ ...email, restaurantId: message.restaurantId, to: message.customer.email!, fromName: restaurant.name, logTag: "MARKETING_EMAIL", unsubscribeUrl: leave });
  }
  const template = await templateOf(message);
  // WhatsApp only delivers promotions through a template approved by Meta.
  if (!template && !(await isDemoRestaurant(message.restaurantId))) return { sent: false, reason: "WHATSAPP_TEMPLATE_NEEDED" };
  const text = [message.body, absolute(message.ctaUrl), `Stop these messages: ${leave}`].filter(Boolean).join("\n\n");
  const result = await sendWhatsAppAlert(message.restaurantId, text, message.customer.phone!, {
    consentGranted: true, ...(template ? { template: { ...template, bodyParams: [message.customer.name ?? "there", message.body.replace(/\s+/g, " ")] } } : {}),
  });
  return result.reason === "DEMO_SANDBOX" ? { sent: true } : result;
}

/**
 * Sends what is due. A message is marked before it is sent, so a server that stops
 * halfway can leave one undelivered but can never send it twice.
 */
export async function deliverMessages(restaurantId: string, options: { now?: Date; limit?: number; budgetMs?: number } = {}) {
  const now = options.now ?? new Date();
  const until = Date.now() + (options.budgetMs ?? 40_000);
  const result = { sent: 0, suppressed: 0, failed: 0 };
  await prisma.marketingMessage.updateMany({ where: { restaurantId, status: "SENDING", leaseUntil: { lt: new Date() } }, data: { status: "FAILED", statusNote: "Interrupted while sending. It may have arrived.", leaseUntil: null } });
  const [{ messages }, restaurant] = await Promise.all([readProgram(prisma, restaurantId), prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true, logoUrl: true } })]);
  let left = options.limit ?? 500;
  while (left > 0 && Date.now() < until) {
    const batch = await claim(restaurantId, now, Math.min(left, 10));
    if (!batch.length) break;
    left -= batch.length;
    // One customer's messages go one after another, or the weekly limit could be passed by two at once.
    const people = Map.groupBy(batch, (m) => m.customerId);
    await Promise.all([...people.values()].map(async (list) => { for (const message of list) await deliver(message); }));
  }
  return result;

  async function deliver(message: Claimed) {
    const finish = (data: Prisma.MarketingMessageUpdateManyMutationInput) => prisma.marketingMessage.updateMany({ where: { id: message.id, status: "SENDING" }, data: { ...data, leaseUntil: null } });
    try {
      const stop = await stopReason(message, messages.perWeek, now);
      if (stop) { result.suppressed++; await finish({ status: "SUPPRESSED", statusNote: stop }); return; }
      const outcome = await transmit(message, restaurant);
      if (outcome.sent) { result.sent++; await finish({ status: "SENT", sentAt: now, statusNote: null }); return; }
      result.failed++;
      await finish({ status: "FAILED", statusNote: FAILURES[outcome.reason ?? ""] ?? "The provider did not accept it" });
    } catch (error) {
      console.error("[MARKETING_MESSAGE_ERROR]", error instanceof Error ? error.name : "unknown");
      result.failed++;
      await finish({ status: "FAILED", statusNote: "Something went wrong while sending" }).catch(() => undefined);
    }
  }
}

const FAILURES: Record<string, string> = {
  EMAIL_NOT_CONFIGURED: "Email is not set up", WHATSAPP_NOT_CONFIGURED: "WhatsApp is not set up", WHATSAPP_TEMPLATE_NEEDED: "WhatsApp needs an approved template",
  AUTH_FAILED: "The email account refused the sign-in", RATE_LIMITED: "The provider's sending limit was reached", INVALID_RECIPIENT: "The address does not exist", NETWORK_ERROR: "The provider could not be reached", SENDER_NOT_VERIFIED: "The sender address is not verified",
};

/** Puts failed messages back in the queue. Only people do this, because one may have arrived after all. */
export async function retryFailed(tx: Tx, where: { restaurantId: string; campaignId?: string; id?: string }) {
  return (await tx.marketingMessage.updateMany({ where: { ...where, status: "FAILED", attempts: { lt: 5 } }, data: { status: "QUEUED", statusNote: null, dueAt: new Date() } })).count;
}
