import "server-only";
import type { Prisma } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, ConflictError, ForbiddenError } from "@/lib/errors";
import { sumMoney, toMinor } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import type { OfflineAction, OfflineDecision, OfflineSaleInput, SyncReply } from "@/lib/validations/offline";
import { staffOf } from "@/services/organization/access.service";
import { orderNumberUsage } from "@/services/orders/order-number.service";
import { assertCan, isSupervisor, type PosActor } from "@/services/pos/context";
import { findSale, lockSale, submitSale } from "@/services/pos/sale.service";
import { getPosSettings } from "@/services/pos/settings.service";
import { offlineReady, requireOffline } from "./ready";

type Tx = Prisma.TransactionClient;
type Identity = Pick<OfflineSaleInput, "id" | "restaurantId" | "takenById" | "takenByName" | "localReference" | "deviceId" | "takenAt" | "sentAt" | "total">;

/** Older sales are still accepted, but a supervisor looks at them first. */
export const OLD_AFTER_HOURS = 72;
const HISTORY = 50;

/** The moment of the sale on the server's clock. A device whose clock is wrong is corrected by the same amount. */
export function takenAtServer(operation: Pick<Identity, "takenAt" | "sentAt">, now = new Date()) {
  const age = Math.max(0, Date.parse(operation.sentAt) - Date.parse(operation.takenAt));
  return new Date(now.getTime() - age);
}

const key = (operation: Pick<Identity, "id" | "restaurantId">) => ({ restaurantId_id: { restaurantId: operation.restaurantId, id: operation.id } });

/** A sale belongs to whoever took it. Only a supervisor may send it for somebody else. */
async function cashierOf(actor: PosActor, operation: Identity) {
  if (operation.restaurantId !== actor.restaurantId) throw new AppError("This sale belongs to another restaurant. Sign in there to send it.", 403, "OTHER_RESTAURANT");
  if (operation.takenById === actor.userId) return actor.name ?? operation.takenByName;
  if (!isSupervisor(actor)) throw new AppError("This sale was taken by someone else. They, or a supervisor, must send it.", 403, "OTHER_PERSON");
  const person = await prisma.user.findFirst({ where: { id: operation.takenById, ...(await staffOf(actor.restaurantId, { floor: false })) }, select: { name: true } });
  return person?.name ?? `${operation.takenByName || "Unknown"} (no longer here)`;
}

const identityRow = (actor: PosActor, operation: Identity, cashier: string, takenAt: Date, cash: number) => ({
  localReference: operation.localReference, takenById: operation.takenById, takenByName: cashier, sentById: actor.userId, sentByName: actor.name ?? "", deviceId: operation.deviceId, takenAt, total: operation.total, cash,
});

async function assertShiftOpen(tx: Tx, restaurantId: string, takenAt: Date, requireDrawer: boolean) {
  const shift = await tx.cashSession.findFirst({ where: { restaurantId, openedAt: { lte: takenAt } }, orderBy: { openedAt: "desc" } });
  const covered = shift && (!shift.closedAt || shift.closedAt > takenAt);
  if (covered && shift.closedAt) {
    throw new AppError(`The shift of ${shift.cashierName} in which this cash was collected is already closed and counted.`, 409, "SHIFT_CLOSED", { cashier: shift.cashierName, closedAt: shift.closedAt.toISOString() });
  }
  if (!covered && requireDrawer) throw new AppError("No cash drawer was open when this cash was collected.", 409, "NO_SHIFT");
}

const timeOf = (at: Date, timeZone: string) => at.toLocaleString("en-GB", { timeZone, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const cashIn = (operation: OfflineSaleInput) => sumMoney([...operation.sale.tenders.map((t) => t.amount), operation.sale.tip]);

async function record(actor: PosActor, operation: OfflineSaleInput, decision: OfflineDecision | null, cashier: string, takenAt: Date): Promise<SyncReply> {
  const { settings } = await getPosSettings(actor.restaurantId);
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: actor.restaurantId }, select: { timezone: true } });
  const cash = cashIn(operation);
  const row = identityRow(actor, operation, cashier, takenAt, cash);
  const now = new Date();
  const reply: { orderIds: string[]; orderNumber: string | null } = { orderIds: [], orderNumber: null };
  let change: { posted: number; extra: number } | null = null;

  await submitSale(actor, { ...operation.sale, action: "submit", requestId: operation.id }, {
    cashier,
    terms: {
      total: operation.total, takenAt, withOffers: operation.withOffers, note: `Taken offline ${timeOf(takenAt, timezone)}, paper ticket ${operation.localReference}`,
      ...(decision?.prices === "AS_SOLD" ? { asSold: operation.sold } : {}), ...(decision?.prices === "CURRENT" ? { acceptTotal: true } : {}),
    },
    check: async (tx) => {
      const known = await tx.offlineSale.findUnique({ where: key(operation), select: { status: true } });
      if (known?.status === "DISCARDED") throw new AppError("This sale was removed.", 409, "DISCARDED");
      if (decision) return;
      if (now.getTime() - takenAt.getTime() > OLD_AFTER_HOURS * 3_600_000) throw new AppError("This sale is more than three days old.", 409, "TOO_OLD");
      if (cash) await assertShiftOpen(tx, actor.restaurantId, takenAt, settings.requireDrawer);
    },
    ...(decision && operation.sale.tenders.length ? {
      settle: (due: number) => {
        const collected = sumMoney(operation.sale.tenders.map((t) => t.amount));
        const extra = sumMoney([collected, -Math.min(collected, due)]);
        change = { posted: Math.min(collected, due), extra };
        if (!extra) return { tenders: operation.sale.tenders, tip: operation.sale.tip };
        return { tenders: [{ method: "CASH" as const, amount: due }], tip: decision.extra === "TIP" ? sumMoney([operation.sale.tip, extra]) : operation.sale.tip };
      },
    } : {}),
    saved: async (tx, sale) => {
      const order = await tx.order.findFirst({ where: { id: { in: sale.orderIds } }, orderBy: { createdAt: "desc" }, select: { orderNumber: true } });
      Object.assign(reply, { orderIds: sale.orderIds, orderNumber: order?.orderNumber ?? null });
      const done = {
        ...row, status: "SYNCED", orderIds: sale.orderIds, orderNumber: reply.orderNumber, syncedAt: now, problem: null, message: null,
        ...(decision ? { decision: { ...decision, ...change } as Prisma.InputJsonValue, decidedByName: actor.name ?? "", decidedAt: now } : {}),
      };
      const known = await tx.offlineSale.findUnique({ where: key(operation), select: { status: true } });
      // What was recorded the first time stays: a repeat changes nothing.
      if (known?.status === "SYNCED") return;
      await tx.offlineSale.upsert({ where: key(operation), create: { ...done, id: operation.id, restaurantId: actor.restaurantId }, update: done });
    },
  });
  return { status: "SYNCED", ...reply, syncedAt: now.toISOString() };
}

const discarded = (row: { decidedByName: string | null; message: string | null }): SyncReply => ({ status: "DISCARDED", by: row.decidedByName, reason: row.message });

/** Answers that retrying cannot change. They wait for a person. Everything else is thrown, and the device tries again. */
const needsPerson = (error: unknown): error is AppError => error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500 && ![401, 429].includes(error.statusCode);

export async function syncOfflineSale(actor: PosActor, { operation, decision }: Extract<OfflineAction, { action: "sync" }>): Promise<SyncReply> {
  await requireOffline();
  const cashier = await cashierOf(actor, operation);
  if (decision && !isSupervisor(actor)) throw new ForbiddenError("A manager or the owner must decide this.");
  const takenAt = takenAtServer(operation);
  try {
    return await record(actor, operation, decision ?? null, cashier, takenAt);
  } catch (error) {
    if (!needsPerson(error)) throw error;
    const stored = await prisma.offlineSale.findUnique({ where: key(operation) });
    if (stored?.status === "DISCARDED") return discarded(stored);
    const review = { status: "REVIEW", problem: error.code, message: error.message, facts: (error.details ?? undefined) as Prisma.InputJsonValue | undefined };
    const row = { ...identityRow(actor, operation, cashier, takenAt, cashIn(operation)), ...review };
    // Another tab may have finished the sale meanwhile; a finished one never goes back to review.
    if (stored) await prisma.offlineSale.updateMany({ where: { restaurantId: actor.restaurantId, id: operation.id, status: "REVIEW" }, data: row });
    else await prisma.offlineSale.createMany({ data: [{ ...row, id: operation.id, restaurantId: actor.restaurantId }], skipDuplicates: true });
    return { status: "REVIEW", problem: error.code, message: error.message, facts: error.details ?? null };
  }
}

/** Gives up a sale that cannot be recorded. Who did it, why, and the cash involved stay on file. */
export async function discardOfflineSale(actor: PosActor, { operation, reason }: Extract<OfflineAction, { action: "discard" }>): Promise<SyncReply> {
  await requireOffline();
  const cashier = await cashierOf(actor, operation);
  if (operation.cash > 0 && !isSupervisor(actor)) throw new ForbiddenError("Cash was collected, so a manager or the owner must decide this.");
  assertCan(actor, "orders.cancel", "orders.create");
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await lockSale(tx, actor.restaurantId, operation.id);
    const sale = await findSale(tx, actor.restaurantId, operation.id);
    if (sale) throw new ConflictError("This sale was already recorded. Cancel the order instead.");
    const stored = await tx.offlineSale.findUnique({ where: key(operation) });
    if (stored?.status === "DISCARDED") return discarded(stored);
    const row = {
      ...identityRow(actor, operation, cashier, takenAtServer(operation, now), operation.cash),
      status: "DISCARDED", message: reason, decision: { action: "DISCARD", reason, cash: operation.cash }, decidedByName: actor.name ?? "", decidedAt: now,
    };
    const { takenByName, ...rest } = row;
    const done = await tx.offlineSale.upsert({ where: key(operation), create: { ...rest, takenByName, id: operation.id, restaurantId: actor.restaurantId }, update: rest });
    await recordStaffActivitySafe(tx, {
      restaurantId: actor.restaurantId, userId: actor.userId, entityType: "OfflineSale", entityId: operation.id,
      action: `Removed offline sale ${operation.localReference}${toMinor(operation.cash) ? ` with ${operation.cash} cash collected by ${takenByName}` : ""}: ${reason}`,
    });
    return discarded(done);
  }, { timeout: 20_000, maxWait: 10_000 });
}

/** What the server knows about offline sales. Staff see their own, supervisors see everyone's. */
export async function offlineOverview(actor: PosActor) {
  const supervisor = isSupervisor(actor);
  if (!(await offlineReady())) return { ready: false as const, supervisor, serverTime: new Date().toISOString(), rows: [], waiting: { count: 0, cash: 0 }, numbers: null };
  const where = { restaurantId: actor.restaurantId, ...(supervisor ? {} : { takenById: actor.userId }) };
  const [rows, waiting, numbers] = await Promise.all([
    prisma.offlineSale.findMany({ where, orderBy: { updatedAt: "desc" }, take: HISTORY }),
    prisma.offlineSale.aggregate({ where: { ...where, status: "REVIEW" }, _count: true, _sum: { cash: true } }),
    supervisor ? orderNumberUsage(actor.restaurantId) : null,
  ]);
  return {
    ready: true as const, supervisor, serverTime: new Date().toISOString(), numbers,
    waiting: { count: waiting._count, cash: Number(waiting._sum.cash ?? 0) },
    rows: rows.map((r) => ({
      id: r.id, status: r.status, localReference: r.localReference, orderNumber: r.orderNumber, takenBy: r.takenByName, takenById: r.takenById, reason: (r.decision as { reason?: string } | null)?.reason ?? null, sentBy: r.sentByName, takenAt: r.takenAt.toISOString(), syncedAt: r.syncedAt?.toISOString() ?? null,
      total: Number(r.total), cash: Number(r.cash), problem: r.problem, message: r.message, deviceId: r.deviceId, decidedBy: r.decidedByName, decidedAt: r.decidedAt?.toISOString() ?? null,
    })),
  };
}

export type OfflineOverview = Awaited<ReturnType<typeof offlineOverview>>;
