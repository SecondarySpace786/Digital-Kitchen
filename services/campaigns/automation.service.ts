import "server-only";
import { Prisma, type Automation, type LoyaltyEvent } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { actionSchema, conditionsSchema, unmetCondition, type AutomationAction, type AutomationInput, type EventFacts } from "@/lib/loyalty/campaigns";
import { daysUntil, selectCustomers, segmentRulesSchema, type CustomerFacts } from "@/lib/loyalty/segments";
import { prisma } from "@/lib/prisma";
import { getZonedParts } from "@/lib/timezone";
import { raiseAlerts } from "@/services/cx/alert.service";
import type { Staff } from "@/services/loyalty/catalog.service";
import { expiryFor, lockCustomer, openLedger, post, readProgram, type Tx } from "@/services/loyalty/ledger.service";
import { lockWallet } from "@/services/loyalty/wallet.service";
import { couponVoucher } from "@/services/loyalty/members.service";
import { reaches } from "@/services/loyalty/membership.service";
import { grantReward } from "@/services/loyalty/voucher.service";
import { customerFacts } from "./audience.service";
import { queueMessages, wordingFor, type Extra } from "./message.service";

const TX = { timeout: 30_000, maxWait: 10_000 };
const MAX_ATTEMPTS = 5;
const DAY = 86_400_000;

interface Happening { customerId: string; key: string; orders: number; spend: number; channel: string | null }

/** Runs one rule for one customer, once per key. Returns what it did, or null when the rule does not apply. */
async function runRule(tx: Tx, rule: Automation, happening: Happening, person: CustomerFacts, everyone: () => Promise<CustomerFacts[]>, now: Date): Promise<string | null> {
  const { restaurantId } = rule;
  const { customerId } = happening;
  const conditions = conditionsSchema.parse(rule.conditions);
  await lockCustomer(tx, restaurantId, customerId);
  if (person.suspended) return null;
  const last = await tx.automationRun.findFirst({ where: { automationId: rule.id, customerId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const facts: EventFacts = {
    orders: happening.orders, spend: happening.spend, levelId: person.levelId, language: person.language, channel: happening.channel, consents: person.consents, inSegment: false,
    daysSinceRun: last ? (now.getTime() - last.createdAt.getTime()) / DAY : null,
  };
  if (conditions.segmentId) {
    const segment = await tx.customerSegment.findFirst({ where: { id: conditions.segmentId, restaurantId } });
    facts.inSegment = !!segment && selectCustomers(await everyone(), segmentRulesSchema.parse(segment.rules), now).some((c) => c.id === customerId);
  }
  if (unmetCondition({ conditions, repeat: rule.repeat }, facts)) return null;
  const key = rule.repeat === "ONCE" ? `once:${customerId}` : happening.key;
  const { count } = await tx.automationRun.createMany({ data: [{ restaurantId, automationId: rule.id, customerId, key, status: "DONE" }], skipDuplicates: true });
  if (!count) return null;

  const notes: string[] = [];
  let problems = 0;
  const extra: Extra = {};
  const actions = actionSchema.array().parse(rule.actions);
  // What the customer receives comes first, so a message can name it.
  const ordered = [...actions].sort((a, b) => Number(MESSAGES.includes(a.type)) - Number(MESSAGES.includes(b.type)));
  for (const [index, action] of ordered.entries()) {
    try {
      notes.push(await act(tx, rule, action, `auto:${rule.id}:${key}:${index}`, person, extra));
    } catch (error) {
      // Refusals such as an ended coupon are recorded. Anything else undoes the whole run, to be tried again.
      if (!(error instanceof AppError)) throw error;
      problems++;
      notes.push(error.message);
    }
  }
  await tx.automationRun.update({ where: { automationId_key: { automationId: rule.id, key } }, data: { status: problems ? "PROBLEM" : "DONE", detail: notes.join(" · ").slice(0, 500) } });
  return notes.join(" · ");
}

const MESSAGES: string[] = ["EMAIL", "WHATSAPP", "IN_APP", "NOTIFY_STAFF"];

async function act(tx: Tx, rule: Automation, action: AutomationAction, key: string, person: CustomerFacts, extra: Extra): Promise<string> {
  const { restaurantId } = rule;
  const customerId = person.id;
  switch (action.type) {
    case "AWARD_POINTS": {
      const settings = await readProgram(tx, restaurantId);
      await post(tx, { restaurantId, customerId, type: rule.trigger === "BIRTHDAY" ? "BIRTHDAY_BONUS" : "CAMPAIGN_BONUS", points: action.points, key, reason: rule.name, source: { type: "AUTOMATION", id: rule.id }, expiresAt: expiryFor(settings) });
      extra.reward = `${action.points} points`;
      return `${action.points} points`;
    }
    case "ISSUE_COUPON": {
      const offer = await tx.loyaltyOffer.findFirst({ where: { id: action.offerId, restaurantId, kind: "COUPON", isActive: true } });
      if (!offer || (offer.endsAt && offer.endsAt <= new Date())) throw new ConflictError("The coupon is not active any more.");
      const { voucher } = await couponVoucher(tx, offer, customerId, key, "AUTOMATION");
      Object.assign(extra, { coupon: offer.code ?? offer.name, reward: voucher.name, expiry: voucher.expiresAt });
      return `Coupon ${offer.code}`;
    }
    case "UNLOCK_REWARD": {
      const voucher = await grantReward(tx, { restaurantId, customerId, rewardId: action.rewardId, key, source: "AUTOMATION" });
      Object.assign(extra, { reward: voucher.name, expiry: voucher.expiresAt });
      return `Reward ${voucher.name}`;
    }
    case "NOTIFY_STAFF":
      await raiseAlerts(restaurantId, [{ key, audience: ["MANAGEMENT"], severity: "success", title: rule.name, message: `${person.name ?? "A customer"}: ${action.note}`, href: `/dashboard/loyalty?tab=members&member=${customerId}` }], tx);
      return "Management told";
    default: {
      const fill = await wordingFor(tx, restaurantId);
      const purpose = rule.trigger === "BIRTHDAY" || rule.trigger === "ANNIVERSARY" ? "BIRTHDAY" : ["POINTS_EXPIRING", "STAMPS_COMPLETED", "LEVEL_UP"].includes(rule.trigger) ? "REWARDS" : "MARKETING";
      await queueMessages(tx, [{
        restaurantId, customerId, key, channel: action.type, purpose, subject: fill(action.subject, person, extra), body: fill(action.body, person, extra), ctaLabel: action.ctaLabel || null, ctaUrl: action.ctaUrl || null, automationId: rule.id,
      }]);
      return "Message queued";
    }
  }
}

/** Which rules an event can start. Spending limits are checked when an order is completed. */
function answers(rule: Automation, event: LoyaltyEvent): boolean {
  if (rule.activeSince > event.createdAt) return false;
  if (rule.trigger === "SPEND_REACHED") {
    const { spend, spendBefore } = event.data as { spend?: number; spendBefore?: number };
    return event.type === "ORDER_COMPLETED" && reaches(rule.value ?? 0, spendBefore ?? 0, spend ?? 0);
  }
  return rule.trigger === event.type;
}

/** Answers everything that happened since the last time. Several servers can do this together. */
export async function processEvents(restaurantId: string, options: { now?: Date; limit?: number } = {}) {
  const now = options.now ?? new Date();
  const result = { events: 0, runs: 0, failed: 0 };
  const waiting = await prisma.loyaltyEvent.findMany({ where: { restaurantId, processedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: options.limit ?? 200, select: { id: true } });
  if (!waiting.length) return result;
  const rules = await prisma.automation.findMany({ where: { restaurantId, isActive: true } });

  for (const { id } of waiting) {
    try {
      const runs = await prisma.$transaction(async (tx) => {
        const [mine] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "LoyaltyEvent" WHERE id = ${id} AND "processedAt" IS NULL FOR UPDATE SKIP LOCKED`;
        if (!mine) return null;
        const event = await tx.loyaltyEvent.findUniqueOrThrow({ where: { id } });
        const matching = rules.filter((rule) => answers(rule, event));
        let done = 0;
        if (matching.length) {
          const [person] = await customerFacts(restaurantId, now, [event.customerId], tx);
          const data = event.data as { orders?: number; spend?: number; channel?: string };
          const happening = { customerId: event.customerId, key: event.key, orders: data.orders ?? person.orders, spend: data.spend ?? person.spend, channel: data.channel ?? null };
          for (const rule of matching) done += Number(!!(await runRule(tx, rule, happening, person, () => customerFacts(restaurantId, now, undefined, tx), now)));
        }
        await tx.loyaltyEvent.update({ where: { id }, data: { processedAt: new Date(), attempts: { increment: 1 }, error: null } });
        return done;
      }, TX);
      if (runs === null) continue;
      result.events++;
      result.runs += runs;
    } catch (error) {
      result.failed++;
      const message = error instanceof Error ? error.name : "Unknown";
      const row = await prisma.loyaltyEvent.update({ where: { id }, data: { attempts: { increment: 1 }, error: message } });
      if (row.attempts >= MAX_ATTEMPTS) await prisma.loyaltyEvent.update({ where: { id }, data: { processedAt: new Date() } });
    }
  }
  return result;
}

/** Rules that depend on the calendar instead of on something the customer did. */
export async function runCalendarRules(restaurantId: string, now = new Date()) {
  const rules = await prisma.automation.findMany({ where: { restaurantId, isActive: true, trigger: { in: ["BIRTHDAY", "ANNIVERSARY", "INACTIVE", "POINTS_EXPIRING"] } } });
  if (!rules.length) return { runs: 0 };
  const [facts, anniversaries, { timezone }] = await Promise.all([
    customerFacts(restaurantId, now),
    prisma.membership.findMany({ where: { restaurantId, anniversaryMonth: { not: null } }, select: { customerId: true, anniversaryMonth: true, anniversaryDay: true } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }),
  ]);
  const today = getZonedParts(now, timezone);
  const yearIn = (days: number) => new Date(Date.UTC(today.year, today.month - 1, today.day + days)).getUTCFullYear();

  const keyFor = (rule: Automation, person: CustomerFacts): string | null => {
    const value = rule.value ?? 0;
    if (rule.trigger === "BIRTHDAY") return person.daysToBirthday !== null && person.daysToBirthday <= value ? `birthday:${person.id}:${yearIn(person.daysToBirthday)}` : null;
    if (rule.trigger === "ANNIVERSARY") {
      const date = anniversaries.find((a) => a.customerId === person.id);
      const days = date ? daysUntil(date.anniversaryMonth, date.anniversaryDay, today) : null;
      return days !== null && days <= value ? `anniversary:${person.id}:${yearIn(days)}` : null;
    }
    if (rule.trigger === "POINTS_EXPIRING") return person.expiringPoints > 0 ? `expiring:${person.id}:${today.year}-${today.month}` : null;
    if (!person.lastOrderAt) return null;
    const crossed = person.lastOrderAt.getTime() + value * DAY;
    // Customers who were already away when the rule was switched on are left to a campaign.
    return crossed <= now.getTime() && crossed >= rule.activeSince.getTime() - DAY ? `inactive:${person.id}:${person.lastOrderAt.toISOString()}` : null;
  };

  let runs = 0;
  for (const rule of rules) {
    for (const person of facts) {
      const key = keyFor(rule, person);
      if (!key) continue;
      const done = rule.repeat === "ONCE" ? `once:${person.id}` : key;
      if (await prisma.automationRun.count({ where: { automationId: rule.id, key: done } })) continue;
      runs += Number(!!(await prisma.$transaction((tx) => runRule(tx, rule, { customerId: person.id, key, orders: person.orders, spend: person.spend, channel: null }, person, async () => facts, now), TX)));
    }
  }
  return { runs };
}

/** Built-in birthday and anniversary gifts from the program settings, once per customer and year. */
export async function giveOccasionGifts(restaurantId: string, now = new Date()) {
  const settings = await readProgram(prisma, restaurantId);
  if (!settings.enabled || (!settings.birthday.enabled && !settings.anniversary.enabled)) return { gifts: 0 };
  const [{ timezone }, members, levels, consented] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }),
    prisma.membership.findMany({ where: { restaurantId, status: "ACTIVE", OR: [{ birthMonth: { not: null } }, { anniversaryMonth: { not: null } }] }, include: { customer: { select: { name: true, loyaltyPoints: true } } } }),
    prisma.membershipLevel.findMany({ where: { restaurantId, isActive: true }, select: { id: true, birthdayPoints: true } }),
    prisma.marketingConsent.findMany({ where: { restaurantId, granted: true, channel: { in: ["EMAIL", "WHATSAPP", "IN_APP"] } }, select: { customerId: true, channel: true } }),
  ]);
  const today = getZonedParts(now, timezone);
  let gifts = 0;
  for (const member of members) {
    for (const occasion of ["birthday", "anniversary"] as const) {
      const rule = settings[occasion];
      const days = occasion === "birthday" ? daysUntil(member.birthMonth, member.birthDay, today) : daysUntil(member.anniversaryMonth, member.anniversaryDay, today);
      if (!rule.enabled || days === null || days > rule.daysBefore) continue;
      const year = new Date(Date.UTC(today.year, today.month - 1, today.day + days)).getUTCFullYear();
      const key = `${occasion}:${member.customerId}:${year}`;
      const points = rule.points + (occasion === "birthday" ? (levels.find((l) => l.id === member.levelId)?.birthdayPoints ?? 0) : 0);
      gifts += Number(await prisma.$transaction(async (tx) => {
        await openLedger(tx, restaurantId);
        // One gift per person, also when they are a member in several branches.
        const { ids } = await lockWallet(tx, member.customerId);
        if (await tx.membershipEvent.count({ where: { customerId: { in: ids }, kind: "GIFT", reason: { in: ids.map((id) => `${occasion}:${id}:${year}`) } } })) return false;
        const presents: string[] = [];
        if (points) {
          await post(tx, { restaurantId, customerId: member.customerId, type: occasion === "birthday" ? "BIRTHDAY_BONUS" : "CAMPAIGN_BONUS", points, key, reason: occasion === "birthday" ? "Happy birthday" : "Happy anniversary", expiresAt: expiryFor(settings, now) });
          presents.push(`${points} points`);
        }
        let expiry: Date | null = null;
        if (rule.rewardId) {
          try {
            const voucher = await grantReward(tx, { restaurantId, customerId: member.customerId, rewardId: rule.rewardId, key: `${key}:reward`, source: occasion === "birthday" ? "BIRTHDAY" : "ANNIVERSARY", validDays: rule.validDays + days });
            presents.push(voucher.name);
            expiry = voucher.expiresAt;
          } catch (error) { if (!(error instanceof AppError)) throw error; }
        }
        if (!presents.length) return false;
        await tx.membershipEvent.create({ data: { restaurantId, customerId: member.customerId, kind: "GIFT", reason: key, actorName: "System" } });
        const fill = await wordingFor(tx, restaurantId);
        const person = { name: member.customer.name, points: member.customer.loyaltyPoints, levelId: member.levelId };
        const extra = { reward: presents.join(" + "), expiry };
        await queueMessages(tx, consented.filter((c) => c.customerId === member.customerId).map(({ channel }) => ({
          restaurantId, customerId: member.customerId, key: `${key}:${channel}`, channel: channel as "EMAIL", purpose: "BIRTHDAY" as const,
          subject: fill(occasion === "birthday" ? "Happy birthday, {{name}}!" : "Happy anniversary, {{name}}!", person, extra),
          body: fill(`Hi {{name}}, a gift from all of us at {{restaurant}}: {{reward}}.${expiry ? " Enjoy it until {{expiry}}." : ""}`, person, extra),
        })));
        return true;
      }, TX));
    }
  }
  return { gifts };
}

/** Tells customers once about points that are about to run out, if they asked for reward updates. */
export async function sendExpiryNotices(restaurantId: string, now = new Date()) {
  const settings = await readProgram(prisma, restaurantId);
  if (!settings.enabled) return { notices: 0 };
  const lots = await prisma.loyaltyEntry.groupBy({
    by: ["customerId"], where: { restaurantId, remaining: { gt: 0 }, expiresAt: { gt: now, lte: new Date(now.getTime() + settings.messages.expiryNoticeDays * DAY) } }, _sum: { remaining: true }, _min: { expiresAt: true },
  });
  if (!lots.length) return { notices: 0 };
  const [facts, fill] = await Promise.all([customerFacts(restaurantId, now, lots.map((l) => l.customerId)), wordingFor(prisma, restaurantId)]);
  const messages = lots.flatMap((lot) => {
    const person = facts.find((f) => f.id === lot.customerId);
    if (!person || person.suspended || !person.consents.includes("REWARDS")) return [];
    const extra = { expiry: lot._min.expiresAt };
    return (["EMAIL", "WHATSAPP", "IN_APP"] as const).filter((c) => person.consents.includes(c)).map((channel) => ({
      restaurantId, customerId: person.id, key: `expiry:${person.id}:${lot._min.expiresAt!.toISOString().slice(0, 10)}:${channel}`, channel, purpose: "REWARDS" as const,
      subject: `${lot._sum.remaining} points are about to expire`, body: fill(`Hi {{name}}, ${lot._sum.remaining} of your points at {{restaurant}} expire from {{expiry}}. Use them on your next visit.`, person, extra),
    }));
  });
  return { notices: await queueMessages(prisma, messages) };
}

export async function listAutomations(restaurantId: string) {
  const [rules, runs, recent] = await Promise.all([
    prisma.automation.findMany({ where: { restaurantId }, orderBy: [{ isActive: "desc" }, { createdAt: "desc" }] }),
    prisma.automationRun.groupBy({ by: ["automationId", "status"], where: { restaurantId }, _count: true, _max: { createdAt: true } }),
    prisma.automationRun.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: 60, include: { customer: { select: { name: true, email: true } }, automation: { select: { name: true } } } }),
  ]);
  return {
    rules: rules.map((rule) => {
      const mine = runs.filter((r) => r.automationId === rule.id);
      return { ...rule, conditions: conditionsSchema.parse(rule.conditions), actions: actionSchema.array().parse(rule.actions), runs: mine.reduce((sum, r) => sum + r._count, 0), problems: mine.find((r) => r.status === "PROBLEM")?._count ?? 0, lastRunAt: mine.map((r) => r._max.createdAt).sort((a, b) => +b! - +a!)[0] ?? null };
    }),
    history: recent.map((r) => ({ id: r.id, automation: r.automation.name, automationId: r.automationId, customer: r.customer.name ?? r.customer.email ?? "Customer", customerId: r.customerId, status: r.status, detail: r.detail, at: r.createdAt })),
  };
}

export async function saveAutomation(staff: Staff, id: string | null, input: AutomationInput) {
  const { restaurantId } = staff;
  const offers = input.actions.flatMap((a) => (a.type === "ISSUE_COUPON" ? [a.offerId] : []));
  const rewards = input.actions.flatMap((a) => (a.type === "UNLOCK_REWARD" ? [a.rewardId] : []));
  const [offerCount, rewardCount, segment, levels] = await Promise.all([
    prisma.loyaltyOffer.count({ where: { restaurantId, kind: "COUPON", id: { in: offers } } }), prisma.loyaltyReward.count({ where: { restaurantId, id: { in: rewards } } }),
    input.conditions.segmentId ? prisma.customerSegment.count({ where: { restaurantId, id: input.conditions.segmentId } }) : 1, prisma.membershipLevel.count({ where: { restaurantId, id: { in: input.conditions.levelIds } } }),
  ]);
  if (offerCount !== new Set(offers).size || rewardCount !== new Set(rewards).size || !segment || levels !== new Set(input.conditions.levelIds).size) throw new NotFoundError("Something chosen here no longer exists. Please choose again.");
  const data = { ...input, value: input.value ?? null, conditions: input.conditions as Prisma.InputJsonValue, actions: input.actions as Prisma.InputJsonValue };
  try {
    const current = id ? await prisma.automation.findFirst({ where: { id, restaurantId } }) : null;
    if (id && !current) throw new NotFoundError("Automation not found.");
    const fresh = input.isActive && !current?.isActive ? { activeSince: new Date() } : {};
    const saved = current ? await prisma.automation.update({ where: { id: current.id }, data: { ...data, ...fresh } }) : await prisma.automation.create({ data: { ...data, restaurantId, createdByName: staff.name } });
    await recordStaffActivitySafe(prisma, { restaurantId, userId: staff.userId, action: `Saved automation "${saved.name}" (${saved.isActive ? "on" : "off"})`, entityType: "Automation", entityId: saved.id });
    return { id: saved.id };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictError("Another automation already has this name.");
    throw error;
  }
}

export async function switchAutomation(staff: Staff, id: string, isActive: boolean) {
  const { restaurantId } = staff;
  const { count } = await prisma.automation.updateMany({ where: { id, restaurantId, isActive: !isActive }, data: { isActive, ...(isActive ? { activeSince: new Date() } : {}) } });
  if (count) await recordStaffActivitySafe(prisma, { restaurantId, userId: staff.userId, action: `Switched an automation ${isActive ? "on" : "off"}`, entityType: "Automation", entityId: id });
}

export async function deleteAutomation(staff: Staff, id: string) {
  const { restaurantId } = staff;
  if (await prisma.automationRun.count({ where: { restaurantId, automationId: id } })) throw new ConflictError("This automation has already run. Switch it off to keep its history.");
  await prisma.automation.deleteMany({ where: { id, restaurantId } });
}
