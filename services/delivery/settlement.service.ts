import "server-only";
import { Prisma, type RiderSettlement } from "@prisma/client";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { settle } from "@/lib/delivery/money";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { ACCOUNT } from "@/lib/finance/accounts";
import { sumMoney, toMinor } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { raiseAlerts } from "@/services/cx/alert.service";
import { cashBalances } from "./cash.service";
import { readRules } from "./config.service";
import { saveAt, type Tx } from "./job.service";
import type { Viewer } from "./lifecycle.service";

const amount = z.coerce.number().positive("Enter an amount.").max(10_000_000);
const zeroOrMore = z.coerce.number().min(0).max(10_000_000);
const text = z.string().trim().max(300);
/** Where handed-in cash can go, and where earnings can be paid from. */
const ACCOUNTS = [ACCOUNT.drawer, ACCOUNT.cash, ACCOUNT.bank] as const;
const requestKey = z.string().trim().min(8).max(64);

export const settlementInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), riderId: z.string().min(1), mode: z.enum(["GROSS", "NET"]).default("GROSS"), cashReceived: zeroOrMore, payEarnings: z.boolean().default(true), account: z.enum(ACCOUNTS).default(ACCOUNT.drawer), note: text.default(""), requestKey }),
  z.object({ action: z.literal("approve"), id: z.string().min(1) }),
  z.object({ action: z.literal("cancel"), id: z.string().min(1), reason: text.min(3, "Please give a reason.") }),
  z.object({ action: z.literal("receive"), id: z.string().min(1), amount, account: z.enum(ACCOUNTS).default(ACCOUNT.drawer), requestKey }),
  z.object({ action: z.literal("dispute"), id: z.string().min(1), reason: text.min(3, "Please describe the problem.") }),
  z.object({ action: z.literal("resolve"), id: z.string().min(1), reason: text.min(3, "Please describe the answer.") }),
  z.object({ action: z.literal("handIn"), riderId: z.string().min(1), amount, account: z.enum(ACCOUNTS).default(ACCOUNT.drawer), note: text.default(""), requestKey }),
  z.object({ action: z.literal("adjust"), riderId: z.string().min(1), kind: z.enum(["BONUS", "DEDUCTION", "OPENING", "CASH_MORE", "CASH_LESS"]), amount, note: text.min(3, "Please give a reason."), requestKey }),
]);
export type SettlementInput = z.infer<typeof settlementInput>;

const lockRider = async (tx: Tx, restaurantId: string, riderId: string) => {
  const [row] = await tx.$queryRaw<{ id: string; name: string }[]>`SELECT "id", "name" FROM "DeliveryRider" WHERE "id" = ${riderId} AND "restaurantId" = ${restaurantId} FOR UPDATE`;
  if (!row) throw new NotFoundError("Rider not found.");
  return row;
};

/** What a rider owes and is owed since the last settlement. */
export async function openFigures(db: Tx, restaurantId: string, riderId: string) {
  const last = await db.riderSettlement.findFirst({ where: { riderId, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const since = last?.createdAt ?? null;
  const [entries, earnings, deliveries] = await Promise.all([
    db.riderCash.findMany({ where: { restaurantId, riderId }, select: { kind: true, amount: true, createdAt: true, settlementId: true } }),
    // Rows held by a settlement that waits for approval are not offered twice.
    db.riderEarning.findMany({ where: { restaurantId, riderId, status: "PENDING", settlementId: null }, select: { id: true, kind: true, amount: true } }),
    db.deliveryJob.count({ where: { restaurantId, deliveredAt: since ? { gt: since } : { not: null }, delivery: { riderId } } }),
  ]);
  // Money moved by a settlement belongs to the past, however late it was approved.
  const isOld = (e: { createdAt: Date; settlementId: string | null }) => !!e.settlementId || (!!since && e.createdAt <= since);
  const now = entries.filter((e) => !isOld(e));
  const old = entries.filter(isOld);
  const cash = (...kinds: string[]) => sumMoney(now.filter((e) => kinds.includes(e.kind)).map((e) => e.amount));
  const pay = (kind: string) => sumMoney(earnings.filter((e) => e.kind === kind).map((e) => e.amount));
  return {
    since, deliveries, entryIds: earnings.map((e) => e.id),
    opening: sumMoney([...old.map((e) => e.amount), cash("OPENING")]), collected: cash("COLLECTED"), submitted: -cash("SUBMITTED", "KEPT") || 0, adjustments: cash("ADJUSTMENT"),
    earnings: pay("DELIVERY"), tips: pay("TIP"), bonuses: pay("BONUS"), deductions: pay("DEDUCTION"),
  };
}

export async function previewSettlement(restaurantId: string, riderId: string, mode: "GROSS" | "NET" = "GROSS", payEarnings = true) {
  if (!(await prisma.deliveryRider.count({ where: { id: riderId, restaurantId } }))) throw new NotFoundError("Rider not found.");
  const [figures, { settings }, waiting] = await Promise.all([
    openFigures(prisma, restaurantId, riderId), readRules(restaurantId), prisma.riderSettlement.findFirst({ where: { riderId, status: "PENDING" }, select: { number: true } }),
  ]);
  return { ...figures, entryIds: undefined, ...settle({ ...figures, mode, payEarnings }), netAllowed: settings.money.netAllowed, needsApproval: settings.money.approval, waiting: waiting?.number ?? null };
}

/** Moves the money of a settlement. Every row has a key, so running it again adds nothing. */
async function post(tx: Tx, s: RiderSettlement, received: number, by: { id?: string | null; name: string }) {
  const base = { restaurantId: s.restaurantId, riderId: s.riderId, settlementId: s.id, actorId: by.id, actorName: by.name };
  await tx.riderCash.createMany({
    skipDuplicates: true,
    data: [
      ...(received > 0 ? [{ ...base, kind: "SUBMITTED", amount: -received, key: `SUB:${s.id}`, accountCode: s.accountCode, note: `Settlement ${s.number}` }] : []),
      ...(Number(s.kept) > 0 ? [{ ...base, kind: "KEPT", amount: -Number(s.kept), key: `KEPT:${s.id}`, note: `Earnings kept from cash, ${s.number}` }] : []),
    ],
  });
  await tx.riderEarning.updateMany({ where: { settlementId: s.id, status: "PENDING" }, data: { status: "SETTLED" } });
}

const statusOf = (s: { cashDue: Prisma.Decimal; kept: Prisma.Decimal }, received: number) =>
  toMinor(received) >= toMinor(s.cashDue) - toMinor(s.kept) ? "COMPLETED" : "PARTIAL";

async function create(viewer: Viewer, input: Extract<SettlementInput, { action: "create" }>) {
  const { restaurantId } = viewer;
  const { settings, money } = await readRules(restaurantId);
  if (input.mode === "NET" && !settings.money.netAllowed) throw new ForbiddenError("Paying earnings out of the collected cash is switched off in Settings.");
  const by = { id: viewer.userId, name: viewer.name };
  return saveAt(async (tx) => {
    const rider = await lockRider(tx, restaurantId, input.riderId);
    const repeated = await tx.riderSettlement.findUnique({ where: { restaurantId_requestKey: { restaurantId, requestKey: input.requestKey } } });
    if (repeated) return repeated;
    if (await tx.riderSettlement.count({ where: { riderId: rider.id, status: "PENDING" } })) throw new ConflictError(`${rider.name} already has a settlement waiting for approval.`);

    const { entryIds, since, ...f } = await openFigures(tx, restaurantId, rider.id);
    const payEarnings = input.payEarnings && f.earnings + f.tips + f.bonuses - f.deductions > 0;
    const totals = settle({ ...f, mode: input.mode, payEarnings });
    if (toMinor(input.cashReceived) > toMinor(Math.max(0, totals.cashToHandIn))) throw new ConflictError(`${rider.name} only owes ${money(Math.max(0, totals.cashToHandIn))}.`);
    if (!input.cashReceived && !totals.kept && !totals.earningsToPay) throw new ConflictError("There is nothing to settle.");

    const now = new Date();
    const status = settings.money.approval ? "PENDING" : statusOf({ cashDue: new Prisma.Decimal(totals.cashDue), kept: new Prisma.Decimal(totals.kept) }, input.cashReceived);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`settlements:${restaurantId}`}))`;
    const count = await tx.riderSettlement.count({ where: { restaurantId } });
    const saved = await tx.riderSettlement.create({
      data: {
        restaurantId, riderId: rider.id, number: `RS-${String(count + 1).padStart(5, "0")}`, requestKey: input.requestKey, mode: input.mode, status, periodFrom: since, periodTo: now, ...f,
        cashDue: totals.cashDue, cashReceived: input.cashReceived, earningsDue: totals.earningsDue, earningsPaid: payEarnings ? totals.earningsToPay : 0, kept: totals.kept,
        accountCode: input.account, note: input.note || null, createdById: viewer.userId, createdBy: viewer.name,
        ...(settings.money.approval ? {} : { approvedById: viewer.userId, approvedBy: viewer.name, approvedAt: now }),
      },
    });
    if (payEarnings) await tx.riderEarning.updateMany({ where: { id: { in: entryIds }, settlementId: null }, data: { settlementId: saved.id } });
    if (status !== "PENDING") await post(tx, saved, input.cashReceived, by);
    else {
      await raiseAlerts(restaurantId, [{
        key: `settlement:${saved.id}`, audience: ["MANAGEMENT", "OWNER"], contextId: `settlement:${saved.id}`, href: `/dashboard/delivery?tab=settlements&open=${saved.id}`,
        title: "A rider settlement needs approval", message: `${rider.name}, ${saved.number}: ${money(input.cashReceived)} in cash.`,
      }], tx);
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: viewer.userId, action: `Rider settlement ${saved.number} for ${rider.name}`, entityType: "RiderSettlement", entityId: saved.id });
    return saved;
  });
}

const find = async (tx: Tx, restaurantId: string, id: string) => {
  await tx.$queryRaw`SELECT "id" FROM "RiderSettlement" WHERE "id" = ${id} AND "restaurantId" = ${restaurantId} FOR UPDATE`;
  const found = await tx.riderSettlement.findFirst({ where: { id, restaurantId } });
  if (!found) throw new NotFoundError("Settlement not found.");
  return found;
};

async function adjust(viewer: Viewer, input: Extract<SettlementInput, { action: "adjust" | "handIn" }>) {
  const { restaurantId } = viewer;
  await saveAt(async (tx) => {
    const rider = await lockRider(tx, restaurantId, input.riderId);
    const base = { restaurantId, riderId: rider.id, note: input.note || null, actorId: viewer.userId, actorName: viewer.name, key: `${input.action}:${input.requestKey}` };
    if (input.action === "handIn") {
      const owed = (await cashBalances(tx, restaurantId, rider.id)).get(rider.id) ?? 0;
      const repeated = await tx.riderCash.count({ where: { restaurantId, key: base.key } });
      if (!repeated && toMinor(input.amount) > toMinor(owed)) throw new ConflictError(`${rider.name} only owes ${owed}.`);
      await tx.riderCash.createMany({ skipDuplicates: true, data: [{ ...base, kind: "SUBMITTED", amount: -input.amount, accountCode: input.account }] });
    } else if (input.kind === "BONUS" || input.kind === "DEDUCTION") {
      await tx.riderEarning.createMany({ skipDuplicates: true, data: [{ ...base, kind: input.kind, amount: input.amount }] });
    } else {
      await tx.riderCash.createMany({ skipDuplicates: true, data: [{ ...base, kind: input.kind === "OPENING" ? "OPENING" : "ADJUSTMENT", amount: input.kind === "CASH_LESS" ? -input.amount : input.amount }] });
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: viewer.userId, action: `${input.action === "handIn" ? "Received cash from" : `Recorded ${input.kind.toLowerCase().replace("_", " ")} for`} ${rider.name}: ${input.amount}`, entityType: "DeliveryRider", entityId: rider.id });
  });
}

export async function settlementAction(viewer: Viewer, input: SettlementInput) {
  const { restaurantId } = viewer;
  if (!can(viewer, "delivery.settle")) throw new ForbiddenError("Your role cannot handle rider cash.");
  if (["approve", "cancel", "resolve", "adjust"].includes(input.action) && !can(viewer, "delivery.approve", "finance.approve")) throw new ForbiddenError("A manager must decide this.");
  if (input.action === "create") return { id: (await create(viewer, input)).id };
  if (input.action === "adjust" || input.action === "handIn") return adjust(viewer, input);

  const by = { id: viewer.userId, name: viewer.name };
  await saveAt(async (tx) => {
    const s = await find(tx, restaurantId, input.id);
    await lockRider(tx, restaurantId, s.riderId);
    switch (input.action) {
      case "approve": {
        if (s.status !== "PENDING") throw new ConflictError("This settlement was already decided.");
        if (s.createdById === viewer.userId) throw new ForbiddenError("Someone else must approve a settlement you made.");
        const received = Number(s.cashReceived);
        const saved = await tx.riderSettlement.update({ where: { id: s.id }, data: { status: statusOf(s, received), approvedById: viewer.userId, approvedBy: viewer.name, approvedAt: new Date() } });
        await post(tx, saved, received, by);
        break;
      }
      case "cancel":
        if (s.status !== "PENDING") throw new ConflictError("Money was already recorded for this settlement. Correct it with an adjustment.");
        await tx.riderEarning.updateMany({ where: { settlementId: s.id, status: "PENDING" }, data: { settlementId: null } });
        await tx.riderSettlement.update({ where: { id: s.id }, data: { status: "CANCELLED", disputeNote: input.reason } });
        break;
      case "receive": {
        const key = `SUB:${s.id}:${input.requestKey}`;
        if (await tx.riderCash.count({ where: { restaurantId, key } })) return;
        if (s.status !== "PARTIAL") throw new ConflictError("Nothing is outstanding on this settlement.");
        const open = sumMoney([s.cashDue, -Number(s.kept), -Number(s.cashReceived)]);
        if (toMinor(input.amount) > toMinor(open)) throw new ConflictError(`Only ${open} is outstanding on this settlement.`);
        await tx.riderCash.create({ data: { restaurantId, riderId: s.riderId, settlementId: s.id, kind: "SUBMITTED", amount: -input.amount, key, accountCode: input.account, actorId: by.id, actorName: by.name, note: `Rest of settlement ${s.number}` } });
        const received = sumMoney([s.cashReceived, input.amount]);
        await tx.riderSettlement.update({ where: { id: s.id }, data: { cashReceived: received, status: statusOf(s, received) } });
        break;
      }
      case "dispute": await openDispute(tx, s, input.reason, viewer.name); break;
      case "resolve":
        if (s.status !== "DISPUTED") throw new ConflictError("This settlement is not disputed.");
        await tx.riderSettlement.update({ where: { id: s.id }, data: { status: statusOf(s, Number(s.cashReceived)), disputeNote: `${s.disputeNote ?? ""}\nAnswer by ${viewer.name}: ${input.reason}`.trim() } });
        break;
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: viewer.userId, action: `Settlement ${s.number}: ${input.action}`, entityType: "RiderSettlement", entityId: s.id });
  });
}

async function openDispute(tx: Tx, s: RiderSettlement, why: string, by: string) {
  if (!["PARTIAL", "COMPLETED"].includes(s.status)) throw new ConflictError("This settlement cannot be disputed now.");
  await tx.riderSettlement.update({ where: { id: s.id }, data: { status: "DISPUTED", disputeNote: `${by}: ${why}` } });
  await raiseAlerts(s.restaurantId, [{
    key: `settlement-dispute:${s.id}:${Date.now()}`, audience: ["MANAGEMENT", "OWNER"], severity: "urgent", contextId: `settlement:${s.id}`, href: `/dashboard/delivery?tab=settlements&open=${s.id}`,
    title: "A rider settlement is disputed", message: `${s.number}: ${why}`,
  }], tx);
}

export const disputeByRider = (restaurantId: string, rider: { id: string; name: string }, id: string, why: string) =>
  saveAt(async (tx) => {
    const s = await find(tx, restaurantId, id);
    if (s.riderId !== rider.id) throw new NotFoundError("Settlement not found.");
    await openDispute(tx, s, why, rider.name);
  });

const MONEY_FIELDS = ["opening", "collected", "submitted", "adjustments", "cashDue", "cashReceived", "earnings", "tips", "bonuses", "deductions", "earningsDue", "earningsPaid", "kept"] as const;

export const settlementView = (s: RiderSettlement & { rider?: { name: string; riderCode: string } }) => ({
  id: s.id, number: s.number, status: s.status, mode: s.mode, riderId: s.riderId, rider: s.rider?.name ?? "", riderCode: s.rider?.riderCode ?? "", deliveries: s.deliveries,
  periodFrom: s.periodFrom?.toISOString() ?? null, periodTo: s.periodTo.toISOString(), createdAt: s.createdAt.toISOString(), approvedAt: s.approvedAt?.toISOString() ?? null,
  createdBy: s.createdBy, approvedBy: s.approvedBy, note: s.note, disputeNote: s.disputeNote, account: s.accountCode,
  ...(Object.fromEntries(MONEY_FIELDS.map((k) => [k, Number(s[k])])) as Record<(typeof MONEY_FIELDS)[number], number>),
  outstanding: s.status === "PENDING" || s.status === "CANCELLED" ? 0 : sumMoney([s.cashDue, -Number(s.kept), -Number(s.cashReceived)]),
});
export type SettlementView = ReturnType<typeof settlementView>;

export async function getSettlement(restaurantId: string, id: string, riderId?: string) {
  const row = await prisma.riderSettlement.findFirst({ where: { id, restaurantId, ...(riderId ? { riderId } : {}) }, include: { rider: { select: { name: true, riderCode: true } }, restaurant: { select: { name: true, currency: true, timezone: true, address: true, phone: true } }, entries: { orderBy: { createdAt: "asc" }, take: 500 } } });
  if (!row) throw new NotFoundError("Settlement not found.");
  const { restaurant, entries, ...s } = row;
  return { settlement: settlementView(s), restaurant, entries: entries.map((e) => ({ id: e.id, kind: e.kind, amount: Number(e.amount), note: e.note, at: e.createdAt.toISOString() })) };
}

export async function listSettlements(restaurantId: string, filter: { status?: string; riderId?: string; page: number }) {
  const size = 20;
  const where: Prisma.RiderSettlementWhereInput = { restaurantId, ...(filter.status ? { status: filter.status } : {}), ...(filter.riderId ? { riderId: filter.riderId } : {}) };
  const [total, rows, riders, cash, pending, restaurant, rules] = await Promise.all([
    prisma.riderSettlement.count({ where }),
    prisma.riderSettlement.findMany({ where, orderBy: { createdAt: "desc" }, skip: (filter.page - 1) * size, take: size, include: { rider: { select: { name: true, riderCode: true } } } }),
    prisma.deliveryRider.findMany({ where: { restaurantId }, orderBy: { name: "asc" }, select: { id: true, name: true, riderCode: true, isActive: true } }),
    cashBalances(prisma, restaurantId),
    prisma.riderEarning.groupBy({ by: ["riderId", "kind"], where: { restaurantId, status: "PENDING", settlementId: null }, _sum: { amount: true } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { currency: true, name: true } }),
    readRules(restaurantId),
  ]);
  const owedTo = (riderId: string) => sumMoney(pending.filter((p) => p.riderId === riderId).map((p) => (p.kind === "DEDUCTION" ? -Number(p._sum.amount ?? 0) : Number(p._sum.amount ?? 0))));
  return {
    currency: restaurant.currency, total, pages: Math.max(1, Math.ceil(total / size)), page: filter.page, rows: rows.map(settlementView), netAllowed: rules.settings.money.netAllowed, needsApproval: rules.settings.money.approval, paidByPayroll: rules.settings.money.earningsPaidBy === "PAYROLL",
    balances: riders.map((r) => ({ ...r, cash: cash.get(r.id) ?? 0, earnings: owedTo(r.id) })).filter((r) => r.isActive || r.cash || r.earnings),
  };
}
export type SettlementList = Awaited<ReturnType<typeof listSettlements>>;
