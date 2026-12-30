import "server-only";
import type { Prisma } from "@prisma/client";
import {
  fromCents, orderRemaining, participantTotals, quoteSplit, toCents, type BillOrder, type OrderShare, type SplitMode,
} from "@/lib/cx/split-bill";
import type { CustomerExperienceSettings } from "@/lib/cx/settings";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { SplitPaymentInput, SplitQuoteInput } from "@/lib/validations/guest";
import { assertAcceptedMethod, assertGuestAccess, resolveGuest, type CookieReader } from "@/services/guest.service";
import { requireCx } from "./ready";

type Db = Prisma.TransactionClient;

const allowedModes = (cx: CustomerExperienceSettings, inGroup: boolean): SplitMode[] => [
  "FULL",
  "EQUAL",
  ...(cx.customSplitEnabled ? (["CUSTOM"] as const) : []),
  ...(cx.individualPaymentsEnabled ? (["SELECTED_ITEMS"] as const) : []),
  ...(cx.individualPaymentsEnabled && inGroup ? (["MY_ITEMS", "FOR_GUEST"] as const) : []),
  ...(cx.sharedDishSplittingEnabled && inGroup ? (["SPLIT_SHARED"] as const) : []),
];

async function member(slug: string, token: string, readCookie: CookieReader) {
  await requireCx();
  const found = await resolveGuest(slug, token, readCookie);
  if (found.access !== "MEMBER" || !found.session || !found.guestKey) {
    assertGuestAccess("ENDED");
  }
  const me = await prisma.guestParticipant.findFirst({ where: { sessionId: found.session!.id, guestKey: found.guestKey, status: "ACTIVE" } });
  return { ...found, sessionId: found.session!.id, guestKey: found.guestKey!, me };
}

/** The orders this guest may see and pay: the whole group's, or only their own. */
async function loadBill(db: Db, ctx: Awaited<ReturnType<typeof member>>) {
  const [rows, people] = await Promise.all([
    db.order.findMany({
      where: {
        restaurantId: ctx.restaurant.id, diningSessionId: ctx.sessionId, status: { not: "CANCELLED" },
        ...(ctx.restaurant.sharedTableOrders ? {} : { OR: [{ guestKey: ctx.guestKey }, { guestKey: null }, ...(ctx.me ? [{ itemShares: { some: {} } }] : [])] }),
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { items: { orderBy: { createdAt: "asc" } }, itemShares: true, payments: { where: { status: { in: ["SUCCEEDED", "PENDING"] } }, include: { share: true } } },
    }),
    db.guestParticipant.findMany({ where: { sessionId: ctx.sessionId }, orderBy: [{ joinedAt: "asc" }, { id: "asc" }] }),
  ]);
  const ordered = new Set(rows.flatMap((o) => o.itemShares.map((s) => s.participantId)));
  // People who left still count when they ordered something.
  const participants = people.filter((p) => p.status === "ACTIVE" || ordered.has(p.id));
  const orders: BillOrder[] = rows.filter((o) => o.status !== "PENDING_APPROVAL").map((order) => ({
    id: order.id,
    total: Number(order.totalAmount),
    lines: order.items.map((item) => {
      const share = order.itemShares.find((s) => s.orderItemId === item.id);
      return { id: item.id, price: Number(item.unitPrice) * item.quantity, participantId: share?.participantId ?? null, isShared: share?.isShared ?? false, sharedWith: (share?.sharedWith as string[]) ?? [] };
    }),
    payments: order.payments.map((p) => ({
      cents: toCents(Number(p.amount)), participantId: p.share?.participantId ?? null, mode: p.share?.mode ?? "STAFF", ways: p.share?.ways ?? null,
      items: (p.share?.itemAmounts as unknown as OrderShare["items"]) ?? [],
    })),
  }));
  return { rows, participants, orders, waiting: rows.filter((o) => o.status === "PENDING_APPROVAL").length };
}

const totalOf = (shares: OrderShare[]) => shares.reduce((sum, s) => sum + s.cents, 0);

function shareFor(ctx: Awaited<ReturnType<typeof member>>, bill: Awaited<ReturnType<typeof loadBill>>, input: SplitQuoteInput) {
  if (!allowedModes(ctx.cx, !!ctx.me).includes(input.mode)) throw new AppError("This way of splitting is switched off here.", 403, "SPLIT_DISABLED");
  const participantId = input.mode === "FOR_GUEST" ? input.participantId : ctx.me?.id;
  if (input.mode === "FOR_GUEST" && !bill.participants.some((p) => p.id === participantId)) throw new NotFoundError("Choose someone in your group.");
  return { participantId, shares: quoteSplit(bill.orders, bill.participants.map((p) => p.id), { ...input, participantId }) };
}

export async function getSplitBill(slug: string, token: string, readCookie: CookieReader) {
  const ctx = await member(slug, token, readCookie);
  const bill = await loadBill(prisma, ctx);
  const { totals, unclaimed } = participantTotals(bill.orders, bill.participants.map((p) => p.id));
  const paidOn = (itemId: string) => bill.orders.flatMap((o) => o.payments.flatMap((p) => p.items)).filter((i) => i.orderItemId === itemId).reduce((sum, i) => sum + i.cents, 0);
  const payments = bill.rows.flatMap((o) => o.payments);
  const sumPaid = (status: string) => payments.filter((p) => p.status === status).reduce((sum, p) => sum + toCents(Number(p.amount)), 0);
  return {
    modes: allowedModes(ctx.cx, !!ctx.me),
    methods: ctx.restaurant.acceptedPaymentMethods,
    total: fromCents(bill.orders.reduce((sum, o) => sum + toCents(o.total), 0)),
    remaining: fromCents(bill.orders.reduce((sum, o) => sum + orderRemaining(o), 0)),
    confirmed: fromCents(sumPaid("SUCCEEDED")),
    awaitingStaff: fromCents(sumPaid("PENDING")),
    ordersAwaitingApproval: bill.waiting,
    unclaimed: fromCents(unclaimed),
    me: ctx.me?.id ?? null,
    participants: bill.participants.map((p) => ({ id: p.id, name: p.name, total: fromCents(totals.get(p.id) ?? 0) })),
    items: bill.rows.filter((o) => o.status !== "PENDING_APPROVAL").flatMap((o) => o.items.map((item) => {
      const share = o.itemShares.find((s) => s.orderItemId === item.id);
      return {
        id: item.id, name: item.nameSnapshot, quantity: item.quantity, price: Number(item.unitPrice) * item.quantity,
        participantId: share?.participantId ?? null, isShared: share?.isShared ?? false, paid: fromCents(paidOn(item.id)),
      };
    })),
  };
}

export async function quoteGuestSplit(slug: string, token: string, input: SplitQuoteInput, readCookie: CookieReader) {
  const ctx = await member(slug, token, readCookie);
  const { shares } = shareFor(ctx, await loadBill(prisma, ctx), input);
  return { amount: fromCents(totalOf(shares)) };
}

const LABELS: Record<SplitMode, string> = {
  FULL: "Full bill", EQUAL: "Equal share", MY_ITEMS: "Own items", SELECTED_ITEMS: "Selected items", CUSTOM: "Custom amount",
  FOR_GUEST: "For another guest", SPLIT_SHARED: "Own and shared",
};

/** Reports a guest's share as paid. It stays pending until staff confirm the money arrived. */
export async function payGuestSplit(slug: string, token: string, input: SplitPaymentInput, readCookie: CookieReader) {
  const ctx = await member(slug, token, readCookie);
  assertAcceptedMethod(ctx.restaurant.acceptedPaymentMethods, input.method);
  const keyFor = (orderId: string) => `guest:${ctx.sessionId}:${input.requestId}:${orderId}`;

  return prisma.$transaction(async (tx) => {
    // Everyone paying at this table queues here, then sees what the previous payer left.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`split:${ctx.sessionId}`}))`;
    const earlier = await tx.payment.findMany({ where: { restaurantId: ctx.restaurant.id, providerEventId: { startsWith: `guest:${ctx.sessionId}:${input.requestId}:` } } });
    if (earlier.length) {
      return { status: "PENDING" as const, amount: fromCents(earlier.reduce((sum, p) => sum + toCents(Number(p.amount)), 0)), repeated: true };
    }
    const ids = await tx.order.findMany({ where: { diningSessionId: ctx.sessionId }, select: { id: true }, orderBy: { id: "asc" } });
    // The same lock staff payments take, in a fixed order.
    for (const { id } of ids) await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${id} FOR UPDATE`;

    const { shares, participantId } = shareFor(ctx, await loadBill(tx, ctx), input);
    const total = totalOf(shares);
    if (!total) throw new ConflictError("This part of the bill is already paid or waiting for staff.");
    if (total !== toCents(input.expected)) {
      throw new ConflictError("The bill just changed. Check the new amount before paying.", { amount: fromCents(total) });
    }
    const label = [ctx.me?.name, LABELS[input.mode]].filter(Boolean).join(" · ").slice(0, 60);
    for (const [index, share] of shares.entries()) {
      const amount = fromCents(share.cents);
      const tip = index === 0 ? fromCents(toCents(input.tipAmount)) : 0;
      await tx.payment.create({
        data: {
          restaurantId: ctx.restaurant.id, orderId: share.orderId, amount, tipAmount: tip, totalPaid: fromCents(share.cents + toCents(tip)),
          method: input.method, provider: "GUEST_SELF_PAY", providerEventId: keyFor(share.orderId), status: "PENDING", splitLabel: label, payerEmail: input.payerEmail || null,
          share: { create: { restaurantId: ctx.restaurant.id, orderId: share.orderId, mode: input.mode, payerKey: ctx.guestKey, participantId: participantId ?? null, ways: input.mode === "EQUAL" ? input.ways : null, itemAmounts: share.items as unknown as Prisma.InputJsonValue } },
        },
      });
    }
    return { status: "PENDING" as const, amount: fromCents(total), repeated: false };
  }, { timeout: 20_000, maxWait: 15_000 });
}
