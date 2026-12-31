import "server-only";
import { Prisma, type RiderProfile } from "@prisma/client";
import type { DeliverySettingsData } from "@/lib/delivery/settings";
import { cashAtDoor, earningFor, type PayModel, type PayRule } from "@/lib/delivery/money";
import { AppError, ConflictError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import type { Actor, LockedDelivery, Tx } from "./job.service";

/** Marks money a rider holds. It is not in the drawer until the rider hands it in. */
export const RIDER_CASH = "RIDER_COD";

export const paidSoFar = async (tx: Tx, orderId: string) =>
  sumMoney((await tx.payment.findMany({ where: { orderId, status: "SUCCEEDED" }, select: { amount: true } })).map((p) => p.amount));

export async function amountDue(tx: Tx, delivery: { orderId: string; order: { totalAmount: Prisma.Decimal } }) {
  return cashAtDoor(Number(delivery.order.totalAmount), await paidSoFar(tx, delivery.orderId), 0).due;
}

export interface Collection { due: number; received: number; change: number; tip: number }

/** Records cash taken at the door, once. The change goes back to the customer and is never counted. */
export async function collectCash(tx: Tx, delivery: LockedDelivery, received: number, tip: number, actor: Actor): Promise<Collection> {
  const riderId = delivery.riderId;
  if (!riderId) throw new ConflictError("No rider is assigned, so the cash belongs on the Payments page.");
  const key = `COD:${delivery.id}`;
  if (await tx.riderCash.findUnique({ where: { restaurantId_key: { restaurantId: delivery.restaurantId, key } } })) throw new ConflictError("The cash for this delivery is already recorded.");
  const { due, short, change } = cashAtDoor(Number(delivery.order.totalAmount), await paidSoFar(tx, delivery.orderId), received);
  if (!due) throw new ConflictError("This order is already paid. Do not collect cash.");
  if (short) throw new AppError(`The customer still owes ${short}. Collect the full amount or report a payment problem.`, 400, "CASH_SHORT");
  if (tip > change) throw new AppError("The tip cannot be more than the change.", 400, "TIP_TOO_HIGH");

  const payment = await tx.payment.create({
    data: {
      restaurantId: delivery.restaurantId, orderId: delivery.orderId, amount: due, tipAmount: tip, totalPaid: sumMoney([due, tip]),
      method: "CASH", provider: RIDER_CASH, status: "SUCCEEDED",
    },
  });
  const back = sumMoney([change, -tip]);
  await tx.riderCash.create({
    data: {
      restaurantId: delivery.restaurantId, riderId, kind: "COLLECTED", amount: sumMoney([due, tip]), received, changeGiven: back, key,
      deliveryId: delivery.id, orderId: delivery.orderId, paymentId: payment.id, actorId: actor.id, actorName: actor.name,
    },
  });
  if (tip) await tx.order.update({ where: { id: delivery.orderId }, data: { tipAmount: { increment: tip } } });
  return { due, received, change: back, tip };
}

export const payRuleOf = (p: Pick<RiderProfile, "payModel" | "perDelivery" | "perKm" | "includedKm" | "feePercent">): PayRule => ({
  payModel: p.payModel as PayModel, perDelivery: Number(p.perDelivery), perKm: Number(p.perKm), includedKm: Number(p.includedKm), feePercent: Number(p.feePercent),
});

const statusFor = (settings: DeliverySettingsData) => (settings.money.earningsPaidBy === "PAYROLL" ? "PAYROLL" : "PENDING");

/** Stores the pay rule with the earning, so changing a rider's pay later never changes past work. */
async function addEarning(tx: Tx, delivery: LockedDelivery, settings: DeliverySettingsData, key: string, note: string) {
  const profile = await tx.riderProfile.findUnique({ where: { riderId: delivery.riderId! } });
  if (!profile) return 0;
  const rule = payRuleOf(profile);
  const trip = { km: delivery.job.distanceKm === null ? null : Number(delivery.job.distanceKm), originalFee: Number(delivery.job.originalFee) };
  const amount = earningFor(rule, trip);
  if (!amount) return 0;
  await tx.riderEarning.createMany({
    skipDuplicates: true,
    data: [{ restaurantId: delivery.restaurantId, riderId: delivery.riderId!, kind: "DELIVERY", amount, status: statusFor(settings), rule: { ...rule, ...trip }, key, deliveryId: delivery.id, note }],
  });
  return amount;
}

export async function creditDelivery(tx: Tx, delivery: LockedDelivery, settings: DeliverySettingsData) {
  if (!delivery.riderId) return;
  await addEarning(tx, delivery, settings, `EARN:${delivery.id}`, `Delivered ${delivery.deliveryCode}`);
  const tips = sumMoney((await tx.payment.findMany({ where: { orderId: delivery.orderId, status: "SUCCEEDED", tipAmount: { gt: 0 } }, select: { tipAmount: true } })).map((p) => p.tipAmount));
  if (!tips) return;
  await tx.riderEarning.createMany({
    skipDuplicates: true,
    // Tips are money held for the rider, so they are always paid out in a settlement.
    data: [{ restaurantId: delivery.restaurantId, riderId: delivery.riderId, kind: "TIP", amount: tips, status: "PENDING", key: `TIP:${delivery.id}`, deliveryId: delivery.id, note: `Tip for ${delivery.deliveryCode}` }],
  });
}

export async function creditFailedTrip(tx: Tx, delivery: LockedDelivery, settings: DeliverySettingsData) {
  if (settings.money.payFailedTrips && delivery.riderId) {
    await addEarning(tx, delivery, settings, `TRIP:${delivery.id}:${delivery.job.redeliveries}`, `Failed trip ${delivery.deliveryCode}`);
  }
}

/** Cash each rider still owes the restaurant. */
export async function cashBalances(db: Tx, restaurantId: string, riderId?: string) {
  const rows = await db.riderCash.groupBy({ by: ["riderId"], where: { restaurantId, ...(riderId ? { riderId } : {}) }, _sum: { amount: true } });
  return new Map(rows.map((r) => [r.riderId, Number(r._sum.amount ?? 0)]));
}
