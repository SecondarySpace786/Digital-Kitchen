import "server-only";
import { Prisma, type Campaign } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { audienceSchema, campaignMove, contentSchema, EDITABLE, nextRun, type CampaignInput, type CampaignMove, type MessageChannel } from "@/lib/loyalty/campaigns";
import { prisma } from "@/lib/prisma";
import { getZonedParts, parseZonedDateTime } from "@/lib/timezone";
import type { Staff } from "@/services/loyalty/catalog.service";
import { blockedReason, findAudience } from "./audience.service";
import { alreadyReached, siblingCampaigns } from "./group.service";
import { queueMessages, retryFailed, wordingFor, type NewMessage } from "./message.service";

const TX = { timeout: 60_000, maxWait: 10_000 };

async function ownCampaign(restaurantId: string, id: string) {
  const campaign = await prisma.campaign.findFirst({ where: { id, restaurantId } });
  if (!campaign) throw new NotFoundError("Campaign not found.");
  return campaign;
}

const log = (staff: Staff, action: string, id: string) => recordStaffActivitySafe(prisma, { restaurantId: staff.restaurantId, userId: staff.userId, action, entityType: "Campaign", entityId: id });

export async function saveCampaign(staff: Staff, id: string | null, input: CampaignInput) {
  const { restaurantId } = staff;
  const { audience } = input;
  const [offer, design, segment, levels, customers, { timezone }] = await Promise.all([
    input.offerId ? prisma.loyaltyOffer.count({ where: { id: input.offerId, restaurantId, kind: "COUPON" } }) : 1,
    input.designId ? prisma.marketingDesign.count({ where: { id: input.designId, restaurantId } }) : 1,
    audience.segmentId ? prisma.customerSegment.count({ where: { id: audience.segmentId, restaurantId } }) : 1,
    prisma.membershipLevel.count({ where: { restaurantId, id: { in: audience.levelIds } } }), prisma.customer.count({ where: { restaurantId, id: { in: audience.customerIds } } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }),
  ]);
  if (!offer || !design || !segment || levels !== new Set(audience.levelIds).size || customers !== new Set(audience.customerIds).size) throw new NotFoundError("Something chosen here no longer exists. Please choose again.");
  if (input.repeat && !input.scheduledFor) throw new AppError("Choose the first date of a repeating campaign.", 422, "SCHEDULE_NEEDED");
  const { scheduledFor, ...rest } = input;
  const data = {
    ...rest, offerId: input.offerId ?? null, designId: input.designId ?? null, repeat: input.repeat ?? null, description: input.description || null, objective: input.objective || null,
    audience: audience as Prisma.InputJsonValue, content: input.content as Prisma.InputJsonValue, scheduledAt: scheduledFor ? parseZonedDateTime(scheduledFor, timezone) : null,
  };
  if (!id) {
    const created = await prisma.campaign.create({ data: { ...data, restaurantId, createdById: staff.userId, createdByName: staff.name } });
    await log(staff, `Created campaign "${created.name}"`, created.id);
    return { id: created.id };
  }
  await ownCampaign(restaurantId, id);
  const { count } = await prisma.campaign.updateMany({ where: { id, restaurantId, status: { in: EDITABLE }, round: 0 }, data: { ...data, status: "DRAFT", statusNote: null, approvedAt: null, approvedByName: null } });
  if (!count) throw new ConflictError("This campaign already started. Duplicate it to make changes.");
  await log(staff, `Edited campaign "${data.name}"`, id);
  return { id };
}

export async function duplicateCampaign(staff: Staff, id: string) {
  const source = await ownCampaign(staff.restaurantId, id);
  const { name, type, description, objective, audience, channels, content, offerId, designId } = source;
  const copy = await prisma.campaign.create({
    data: { name: `${name.slice(0, 92)} (copy)`, type, description, objective, audience: audience!, channels, content: content!, offerId, designId, restaurantId: staff.restaurantId, createdById: staff.userId, createdByName: staff.name },
  });
  return { id: copy.id };
}

export async function moveCampaign(staff: Staff, id: string, move: CampaignMove, note = "") {
  const { restaurantId } = staff;
  const campaign = await ownCampaign(restaurantId, id);
  const { from, to } = campaignMove(move);
  if (move === "approve" && campaign.repeat && campaign.scheduledAt && campaign.scheduledAt < new Date()) throw new ConflictError("The first date has passed. Choose a new one.");
  await prisma.$transaction(async (tx) => {
    const waiting = campaign.round ? await tx.marketingMessage.count({ where: { campaignId: id, status: { in: ["QUEUED", "SENDING"] } } }) : 0;
    // A campaign stopped halfway carries on with the people who are left.
    const next = (move === "resume" && waiting) || move === "retry" ? "PROCESSING" : to;
    const { count } = await tx.campaign.updateMany({
      where: { id, restaurantId, status: { in: from } },
      data: { status: next, statusNote: note || null, ...(move === "approve" ? { approvedAt: new Date(), approvedByName: staff.name } : {}), ...(move === "cancel" ? { finishedAt: new Date() } : {}), ...(move === "retry" ? { finishedAt: null } : {}) },
    });
    if (!count) throw new ConflictError("Someone else just changed this campaign. Please check it again.");
    if (move === "cancel") await tx.marketingMessage.updateMany({ where: { campaignId: id, status: "QUEUED" }, data: { status: "CANCELLED" } });
    if (move === "retry" && !(await retryFailed(tx, { restaurantId, campaignId: id }))) throw new ConflictError("There is nothing left to try again.");
  }, TX);
  await log(staff, `Campaign "${campaign.name}": ${move}`, id);
}

export async function retryCampaignFailures(staff: Staff, id: string) {
  const campaign = await ownCampaign(staff.restaurantId, id);
  if (!["COMPLETED", "PROCESSING", "FAILED"].includes(campaign.status)) throw new ConflictError("Only campaigns that were sent can be tried again.");
  await prisma.$transaction(async (tx) => {
    if (!(await retryFailed(tx, { restaurantId: staff.restaurantId, campaignId: id }))) throw new ConflictError("There is nothing left to try again.");
    await tx.campaign.update({ where: { id }, data: { status: "PROCESSING", finishedAt: null } });
  }, TX);
  await log(staff, `Tried failed messages of "${campaign.name}" again`, id);
}

export async function deleteCampaign(staff: Staff, id: string) {
  const { count } = await prisma.campaign.deleteMany({ where: { id, restaurantId: staff.restaurantId, round: 0, status: { in: ["DRAFT", "CANCELLED"] } } });
  if (!count) throw new ConflictError("Only drafts that were never sent can be deleted.");
}

/** Starts one due campaign: everyone's message is queued in the same step that marks it as started. */
async function start(campaign: Campaign, now: Date) {
  const { restaurantId } = campaign;
  const content = contentSchema.parse(campaign.content);
  const people = await findAudience(restaurantId, audienceSchema.parse(campaign.audience), now);
  const [offer, design, restaurant] = await Promise.all([
    campaign.offerId ? prisma.loyaltyOffer.findFirst({ where: { id: campaign.offerId, restaurantId } }) : null,
    campaign.designId ? prisma.marketingDesign.findFirst({ where: { id: campaign.designId, restaurantId }, select: { imageUrl: true } }) : null,
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { slug: true } }),
  ]);
  if (campaign.offerId && (!offer?.isActive || (offer.endsAt && offer.endsAt <= now))) throw new ConflictError("Its coupon is not active any more.");
  const [fill, group] = await Promise.all([wordingFor(prisma, restaurantId), siblingCampaigns(campaign.id)]);
  const round = campaign.round + 1;
  const all: NewMessage[] = people.flatMap((person) => (campaign.channels as MessageChannel[]).filter((c) => !blockedReason(person, c, "MARKETING")).map((channel) => ({
    restaurantId, customerId: person.id, key: `campaign:${campaign.id}:${round}:${channel}:${person.id}`, channel, purpose: "MARKETING" as const, campaignId: campaign.id, offerId: offer?.id ?? null,
    subject: fill(content.subject, person, { coupon: offer?.code ?? "", expiry: offer?.endsAt }), body: fill(content.body, person, { coupon: offer?.code ?? "", expiry: offer?.endsAt }),
    ctaLabel: content.ctaLabel || null, ctaUrl: content.ctaUrl || (content.ctaLabel ? `/delivery/${restaurant.slug}` : null), imageUrl: design?.imageUrl ?? null,
  })));
  await prisma.$transaction(async (tx) => {
    const reached = group ? await alreadyReached(tx, group, round, people.map((p) => p.id)) : null;
    const byId = new Map(people.map((p) => [p.id, p]));
    const messages = reached ? all.filter((m) => !reached(byId.get(m.customerId)!, m.channel)) : all;
    const { count } = await tx.campaign.updateMany({ where: { id: campaign.id, status: "SCHEDULED", round: campaign.round }, data: { status: "PROCESSING", round, startedAt: now, finishedAt: null, statusNote: messages.length ? null : all.length ? "Everybody already got it from another branch." : "Nobody could receive it: no permission or no contact details." } });
    if (count) for (let i = 0; i < messages.length; i += 500) await queueMessages(tx, messages.slice(i, i + 500));
  }, TX);
}

export async function startDueCampaigns(restaurantId: string, now = new Date()) {
  const due = await prisma.campaign.findMany({ where: { restaurantId, status: "SCHEDULED", OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }] }, orderBy: { scheduledAt: "asc" }, take: 10 });
  let started = 0;
  for (const campaign of due) {
    try {
      await start(campaign, now);
      started++;
    } catch (error) {
      const statusNote = error instanceof AppError ? error.message : "It could not be started. It will be tried again.";
      await prisma.campaign.updateMany({ where: { id: campaign.id, status: "SCHEDULED" }, data: { statusNote, ...(error instanceof AppError ? { status: "PAUSED" } : {}) } });
    }
  }
  return started;
}

/** Closes campaigns whose messages have all been dealt with, and plans the next round of repeating ones. */
export async function finishCampaigns(restaurantId: string, now = new Date()) {
  const running = await prisma.campaign.findMany({ where: { restaurantId, status: "PROCESSING" } });
  if (!running.length) return 0;
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  let finished = 0;
  for (const campaign of running) {
    const counts = await prisma.marketingMessage.groupBy({ by: ["status"], where: { campaignId: campaign.id, key: { startsWith: `campaign:${campaign.id}:${campaign.round}:` } }, _count: true });
    const of = (status: string) => counts.find((c) => c.status === status)?._count ?? 0;
    if (of("QUEUED") || of("SENDING")) continue;
    const failed = of("FAILED") > 0 && !of("SENT");
    let next: Date | null = null;
    if (campaign.repeat && campaign.scheduledAt && !failed) {
      const first = getZonedParts(campaign.scheduledAt, timezone);
      // Rounds missed while nothing was running are skipped instead of sent all at once.
      for (let times = 1; !next || next <= now; times++) next = parseZonedDateTime(nextRun(first, campaign.repeat, times), timezone);
    }
    const { count } = await prisma.campaign.updateMany({
      where: { id: campaign.id, status: "PROCESSING", round: campaign.round },
      data: next ? { status: "SCHEDULED", scheduledAt: next, finishedAt: now } : { status: failed ? "FAILED" : "COMPLETED", finishedAt: now, ...(failed ? { statusNote: "No message could be sent." } : {}) },
    });
    finished += count;
  }
  return finished;
}

type Counts = Record<"QUEUED" | "SENDING" | "SENT" | "SUPPRESSED" | "FAILED" | "CANCELLED" | "READ", number>;
const none = (): Counts => ({ QUEUED: 0, SENDING: 0, SENT: 0, SUPPRESSED: 0, FAILED: 0, CANCELLED: 0, READ: 0 });

export async function listCampaigns(restaurantId: string, id?: string) {
  const [campaigns, counts, results, { timezone }] = await Promise.all([
    prisma.campaign.findMany({ where: { restaurantId, ...(id ? { id } : {}) }, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.$queryRaw<{ campaignId: string; status: keyof Counts; count: number; read: number }[]>`
      SELECT "campaignId", status, COUNT(*)::int AS count, COUNT("readAt")::int AS read FROM "MarketingMessage" WHERE "restaurantId" = ${restaurantId} AND "campaignId" IS NOT NULL GROUP BY 1, 2`,
    // An order counts for a campaign when someone who received it used its coupon afterwards.
    prisma.$queryRaw<{ id: string; orders: number; customers: number; revenue: number; discount: number }[]>`
      SELECT c.id, COUNT(*)::int AS orders, COUNT(DISTINCT b."customerId")::int AS customers, COALESCE(SUM(o."totalAmount"), 0)::float8 AS revenue, COALESCE(SUM(b.amount), 0)::float8 AS discount
      FROM "Campaign" c
      JOIN "OrderBenefit" b ON b."refId" = c."offerId" AND b.kind = 'COUPON' AND b.status = 'USED' AND b."createdAt" >= c."startedAt"
      JOIN "Order" o ON o.id = b."orderId"
      WHERE c."restaurantId" = ${restaurantId} AND EXISTS (SELECT 1 FROM "MarketingMessage" m WHERE m."campaignId" = c.id AND m."customerId" = b."customerId" AND m.status = 'SENT')
      GROUP BY 1`,
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }),
  ]);
  return campaigns.map((campaign) => {
    const messages = none();
    for (const row of counts.filter((c) => c.campaignId === campaign.id)) { messages[row.status] = row.count; messages.READ += row.read; }
    const result = results.find((r) => r.id === campaign.id);
    const at = campaign.scheduledAt && getZonedParts(campaign.scheduledAt, timezone);
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      ...campaign, audience: audienceSchema.parse(campaign.audience), content: contentSchema.parse(campaign.content), channels: campaign.channels as MessageChannel[],
      scheduledFor: at ? `${at.year}-${pad(at.month)}-${pad(at.day)}T${pad(at.hour)}:${pad(at.minute)}` : "", messages, result: { orders: result?.orders ?? 0, customers: result?.customers ?? 0, revenue: result?.revenue ?? 0, discount: result?.discount ?? 0 },
    };
  });
}
export type CampaignView = Awaited<ReturnType<typeof listCampaigns>>[number];

export async function listMessages(restaurantId: string, filter: { campaignId?: string; status?: string; page?: number }) {
  const where: Prisma.MarketingMessageWhereInput = { restaurantId, ...(filter.campaignId ? { campaignId: filter.campaignId } : {}), ...(filter.status ? { status: filter.status } : {}) };
  const page = filter.page ?? 1;
  const [total, rows] = await Promise.all([
    prisma.marketingMessage.count({ where }),
    prisma.marketingMessage.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * 30, take: 30, include: { customer: { select: { name: true, email: true } } } }),
  ]);
  return { total, pages: Math.max(1, Math.ceil(total / 30)), rows: rows.map((m) => ({ id: m.id, customer: m.customer.name ?? m.customer.email ?? "Customer", customerId: m.customerId, channel: m.channel, subject: m.subject, status: m.status, note: m.statusNote, at: m.sentAt ?? m.createdAt, attempts: m.attempts })) };
}
