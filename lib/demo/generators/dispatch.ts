import { deliverySettingsSchema } from "@/lib/delivery/settings";
import { cashAtDoor, earningFor, type PayRule } from "@/lib/delivery/money";
import { pathKm, roundKm } from "@/lib/delivery/geo";
import { legOfLegacy, STAGES, type Leg, type RiderStep, type Stage } from "@/lib/delivery/stages";
import { ACCOUNT } from "@/lib/finance/accounts";
import { sumMoney } from "@/lib/finance/money";
import { DEMO_EMAIL_DOMAIN, demoPhone } from "../config";
import type { GeneratorContext } from "../context";
import { DEMO_NEARBY, DEMO_PICKUP, DEMO_PLACES, endOf } from "../rides";
import { staffOf, type StaffRef } from "./setup";

const DAY = 86_400_000;
const MINUTE = 60_000;

const PAY: { employment: string; monthlySalary: number; rule: PayRule }[] = [
  { employment: "FULL_TIME", monthlySalary: 0, rule: { payModel: "PER_DELIVERY", perDelivery: 100, perKm: 0, includedKm: 0, feePercent: 0 } },
  { employment: "PER_DELIVERY", monthlySalary: 0, rule: { payModel: "DISTANCE", perDelivery: 60, perKm: 20, includedKm: 2, feePercent: 0 } },
  { employment: "PART_TIME", monthlySalary: 0, rule: { payModel: "HYBRID", perDelivery: 40, perKm: 10, includedKm: 1, feePercent: 20 } },
  { employment: "CONTRACT", monthlySalary: 0, rule: { payModel: "PERCENT", perDelivery: 0, perKm: 0, includedKm: 0, feePercent: 80 } },
  { employment: "FULL_TIME", monthlySalary: 30_000, rule: { payModel: "SALARY", perDelivery: 0, perKm: 0, includedKm: 0, feePercent: 0 } },
  { employment: "FULL_TIME", monthlySalary: 0, rule: { payModel: "PER_DELIVERY", perDelivery: 100, perKm: 0, includedKm: 0, feePercent: 0 } },
];

export const DEMO_DELIVERY_SETTINGS = deliverySettingsSchema.parse({
  pricing: { includedKm: 2, perKm: 30 },
  assignment: { mode: "SUGGESTED", acceptSeconds: 600 },
  money: { approval: true, cashLimit: 25_000 },
  confirm: { code: true },
  schedule: { enabled: true },
  gps: { freshSeconds: 180 },
});

function setup({ world, restaurantId, id }: GeneratorContext) {
  world.deliveryConfig.push({ id: id("deliveryconfig"), restaurantId, settings: DEMO_DELIVERY_SETTINGS, pickupLat: DEMO_PICKUP.lat, pickupLng: DEMO_PICKUP.lng });
  const zone = { restaurantId, minMinutes: 30, maxMinutes: 45 };
  const near = id("zone");
  world.deliveryZone.push(
    { ...zone, id: near, name: "City centre", kind: "RADIUS", color: "#059669", priority: 1, centerLat: DEMO_PICKUP.lat, centerLng: DEMO_PICKUP.lng, radiusKm: 2.6, baseFee: 100, includedKm: 2, perKm: 30, minOrder: 500, freeAbove: 2500, localities: [] },
    { ...zone, id: id("zone"), name: "Wider city", kind: "RADIUS", color: "#d97706", priority: 0, centerLat: DEMO_PICKUP.lat, centerLng: DEMO_PICKUP.lng, radiusKm: 6, baseFee: 100, includedKm: 2, perKm: 30, minOrder: 800, maxFee: 400, localities: [], minMinutes: 40, maxMinutes: 60 },
    { ...zone, id: id("zone"), name: "Partner areas", kind: "AREA", color: "#2563eb", priority: 5, baseFee: 120, minOrder: 500, freeAbove: 2500, localities: DEMO_NEARBY.map((p) => p.area) },
    { ...zone, id: id("zone"), name: "River side (closed)", kind: "POLYGON", color: "#e11d48", isActive: false, priority: 2, polygon: [[32.60, 74.10], [32.62, 74.10], [32.62, 74.13], [32.60, 74.13]], baseFee: 200, localities: [] },
  );
  return near;
}

/** Every rider is one staff member: missing accounts are added so nobody rides without one. */
function riderAccounts(ctx: GeneratorContext) {
  const { world, restaurantId } = ctx;
  const accounts = staffOf(ctx, "RIDER");
  return world.deliveryRider.map((rider, i) => {
    let user: StaffRef | undefined = accounts[i];
    if (!user) {
      user = { id: ctx.id("user"), role: "RIDER", name: rider.name };
      (ctx.shared.staff as StaffRef[]).push(user);
      world.user.push({
        id: user.id, restaurantId, name: rider.name, role: "RIDER", passwordHash: "disabled", phone: rider.phone, joinedAt: ctx.at(120, 10),
        email: `rider${i + 1}.${restaurantId}${DEMO_EMAIL_DOMAIN}`, employeeCode: `RDR-${String(i + 1).padStart(3, "0")}`,
      });
    }
    const row = world.user.find((u) => u.id === user.id);
    if (row) row.isActive = true;
    const off = i === 5;
    const open = world.staffShift.filter((s) => s.userId === user.id && !s.clockOutAt);
    if (!off && !open.length) world.staffShift.push({ id: ctx.id("shift"), restaurantId, userId: user.id, clockInAt: new Date(ctx.now.getTime() - 2 * 3_600_000) });
    if (off) world.staffShift = world.staffShift.filter((s) => !open.includes(s));
    return user.id;
  });
}

const FLOW: Stage[] = ["AWAITING_APPROVAL", "CONFIRMED", "PREPARING", "READY", "RIDER_ACCEPTED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED"];

/** Zones, rider profiles and pay, the trip of every delivery, the cash at the door and the settlements. */
export function dispatch(ctx: GeneratorContext) {
  const { world, rng, restaurantId, now } = ctx;
  const zoneId = setup(ctx);
  const users = riderAccounts(ctx);
  world.deliveryRider.forEach((rider, i) => {
    const pay = PAY[i % PAY.length];
    rider.availability = i === 5 ? "OFFLINE" : "AVAILABLE";
    world.riderProfile.push({
      id: ctx.id("riderprofile"), restaurantId, riderId: rider.id!, userId: users[i], status: i === 5 ? "OFFLINE" : "AVAILABLE", whatsapp: rider.phone, emergencyName: "Family contact (demo)", emergencyPhone: demoPhone(3100 + i),
      vehicleModel: "Honda CD 70", vehicleColor: ["Red", "Black", "Blue"][i % 3], licenceNumber: `DEMO-${1000 + i}`, licenceExpiry: new Date(now.getTime() + (i === 2 ? 12 : 400) * DAY), vehicleExpiry: new Date(now.getTime() + 300 * DAY),
      employment: pay.employment, monthlySalary: pay.monthlySalary, ...pay.rule,
    });
  });

  const riderNo = new Map(world.deliveryRider.map((r, i) => [r.id!, i]));
  const orders = new Map(world.order.map((o) => [o.id!, o]));
  const paid = new Map(world.payment.filter((p) => p.status === "SUCCEEDED").map((p) => [p.orderId, p]));
  const recent = world.delivery.length - 80;
  const carrying = new Set<string>();

  world.delivery.forEach((d, i) => {
    const place = DEMO_PLACES[i % DEMO_PLACES.length];
    const order = orders.get(d.orderId)!;
    const createdAt = new Date(d.createdAt!);
    const house = `House ${1 + (i % 60)}`;
    d.deliveryAddress = order.deliveryAddress = `${house}, ${place.street}, ${place.area}, Gujrat (demo)`;
    let { leg, riderStep }: { leg: Leg; riderStep: RiderStep } = legOfLegacy(d.status!);

    // Food on the road is cooked but not handed over, and each rider starts with one trip.
    if (leg === "ON_THE_WAY") {
      if (carrying.has(d.riderId!)) { leg = "WAITING"; riderStep = "NONE"; d.riderId = null; d.status = "READY_FOR_PICKUP"; }
      else { carrying.add(d.riderId!); riderStep = "AT_RESTAURANT"; }
      order.status = "READY";
      order.servedAt = null;
      for (const item of world.orderItem) if (item.orderId === order.id) item.status = "READY";
    }
    const over = leg === "DELIVERED" || leg === "FAILED" || leg === "CANCELLED";
    const deliveredAt = leg === "DELIVERED" ? new Date(d.actualDeliveryAt!) : null;
    const km = roundKm(pathKm([...place.path]));
    const home = endOf(place);
    const promisedTo = over ? new Date(d.estimatedDeliveryAt!) : new Date(now.getTime() + rng.int(15, 40) * MINUTE);
    const step = (minutes: number) => new Date(Math.min(createdAt.getTime() + minutes * MINUTE, (deliveredAt ?? now).getTime()));
    const moved = leg !== "WAITING" && leg !== "CANCELLED";
    if (!over) d.estimatedDeliveryAt = promisedTo;
    world.deliveryJob.push({
      id: ctx.id("job"), restaurantId, deliveryId: d.id!, leg, riderStep, lat: home.lat, lng: home.lng, address: { houseNumber: house, street: place.street, area: place.area, city: "Gujrat" },
      zoneId: km <= 2.6 ? zoneId : null, zoneName: km <= 2.6 ? "City centre" : "Wider city", distanceKm: km, distanceSource: "ESTIMATED", originalFee: 150, pricing: { standard: 150, beforeBenefits: 150, charged: Number(d.deliveryFee), free: null, adjusted: null },
      prepMinutes: 20, travelMinutes: Math.max(5, Math.round((km / 25) * 60)), promisedFrom: new Date(promisedTo.getTime() - 15 * MINUTE), promisedTo, etaFrom: new Date(promisedTo.getTime() - 15 * MINUTE), etaTo: promisedTo,
      assignedAt: riderStep === "NONE" ? null : step(8), acceptedAt: riderStep === "NONE" ? null : step(9), arrivedAt: moved ? step(14) : null, pickedUpAt: moved ? step(16) : null, departedAt: moved ? step(17) : null,
      deliveredAt, failedAt: leg === "FAILED" ? step(45) : null, closedAt: over ? (deliveredAt ?? step(50)) : null, createdAt,
      failureReason: leg === "FAILED" ? "CUSTOMER_UNAVAILABLE" : null, resolution: leg === "FAILED" ? "CLOSED" : null, confirmation: deliveredAt ? "CODE" : null,
      recipient: deliveredAt ? d.customerName : null, trackingEndsAt: over ? (deliveredAt ?? step(50)) : null,
    });
    if (riderStep !== "NONE" && d.riderId) {
      world.deliveryAssignment.push({ id: ctx.id("assignment"), restaurantId, deliveryId: d.id!, riderId: d.riderId, status: over ? "DONE" : "ACCEPTED", mode: "SUGGESTED", reason: "Closest rider with room", respondedAt: step(9), endedAt: over ? (deliveredAt ?? step(50)) : null, createdAt: step(8) });
    }
    if (i >= recent) {
      const reached = leg === "DELIVERED" ? 8 : moved ? 7 : riderStep !== "NONE" ? 5 : order.status === "PREPARING" ? 3 : order.status === "APPROVED" ? 2 : 1;
      FLOW.slice(0, reached).forEach((stage, n) => world.deliveryEvent.push({
        id: ctx.id("event"), restaurantId, deliveryId: d.id!, kind: n ? "STATUS" : "CREATED", fromStage: n ? FLOW[n - 1] : null, toStage: stage, message: n ? STAGES[stage] : "Order received",
        actorName: n > 3 ? "Demo rider" : "Demo Manager", riderId: n > 3 ? d.riderId : null, createdAt: step([0, 2, 5, 14, 15, 16, 17, 60][n]),
      }));
    }

    const payment = paid.get(d.orderId);
    if (!deliveredAt || !d.riderId) return;
    const { rule } = PAY[riderNo.get(d.riderId)! % PAY.length];
    const amount = earningFor(rule, { km, originalFee: 150 });
    if (amount) world.riderEarning.push({ id: ctx.id("earning"), restaurantId, riderId: d.riderId, kind: "DELIVERY", amount, status: "PENDING", rule: { ...rule, km, originalFee: 150 }, key: `EARN:${d.id}`, deliveryId: d.id, note: `Delivered ${d.deliveryCode}`, createdAt: deliveredAt });
    const tip = Number(payment?.tipAmount ?? 0);
    if (tip) world.riderEarning.push({ id: ctx.id("earning"), restaurantId, riderId: d.riderId, kind: "TIP", amount: tip, status: "PENDING", key: `TIP:${d.id}`, deliveryId: d.id, note: `Tip for ${d.deliveryCode}`, createdAt: deliveredAt });
    if (payment?.method !== "CASH") return;
    payment.provider = "RIDER_COD";
    const due = Number(payment.totalPaid);
    const received = Math.ceil(due / 500) * 500;
    world.riderCash.push({
      id: ctx.id("cash"), restaurantId, riderId: d.riderId, kind: "COLLECTED", amount: due, received, changeGiven: cashAtDoor(due, 0, received).change, key: `COD:${d.id}`,
      deliveryId: d.id, orderId: d.orderId, paymentId: payment.id, actorName: world.deliveryRider[riderNo.get(d.riderId)!].name, createdAt: deliveredAt,
    });
  });
  settlements(ctx);
}

/** One settlement a week for each rider; this week is still open. */
function settlements(ctx: GeneratorContext) {
  const { world, restaurantId, now } = ctx;
  const weeks = Math.min(52, Math.floor(ctx.days / 7));
  const manager = staffOf(ctx, "MANAGER")[0];
  const owner = staffOf(ctx, "OWNER")[0];
  let number = 0;
  let owed = new Map<string, number>();
  for (let week = weeks; week >= 1; week--) {
    const periodTo = new Date(now.getTime() - (week - 1) * 7 * DAY - 3 * DAY);
    const from = week === weeks ? new Date(0) : new Date(periodTo.getTime() - 7 * DAY);
    const left = new Map<string, number>();
    world.deliveryRider.forEach((rider, i) => {
      const within = (row: { riderId: string; createdAt?: Date | string }) => row.riderId === rider.id && new Date(row.createdAt!) > from && new Date(row.createdAt!) <= periodTo;
      const cash = world.riderCash.filter((c) => c.kind === "COLLECTED" && within(c));
      const pay = world.riderEarning.filter(within);
      const opening = owed.get(rider.id!) ?? 0;
      if (!cash.length && !pay.length && !opening) return;
      const total = (kind: string) => sumMoney(pay.filter((e) => e.kind === kind).map((e) => Number(e.amount)));
      const collected = sumMoney(cash.map((c) => Number(c.amount)));
      const cashDue = sumMoney([opening, collected]);
      const last = week === 1;
      const status = last && i === 0 ? "PENDING" : last && i === 1 && cashDue > 1000 ? "PARTIAL" : last && i === 2 ? "DISPUTED" : "COMPLETED";
      const cashReceived = status === "PARTIAL" ? Math.floor(cashDue / 2) : cashDue;
      const earningsDue = sumMoney(pay.map((e) => Number(e.amount)));
      const id = ctx.id("settlement");
      const code = `RS-${String(++number).padStart(5, "0")}`;
      const approved = status !== "PENDING";
      world.riderSettlement.push({
        id, restaurantId, riderId: rider.id!, number: code, requestKey: id, status, mode: "GROSS", periodFrom: week === weeks ? null : from, periodTo, deliveries: pay.filter((e) => e.kind === "DELIVERY").length,
        opening, collected, cashDue, cashReceived, earnings: total("DELIVERY"), tips: total("TIP"), earningsDue, earningsPaid: earningsDue, accountCode: ACCOUNT.bank,
        disputeNote: status === "DISPUTED" ? `${rider.name}: One delivery is missing from this settlement.` : null, createdById: manager?.id, createdBy: manager?.name ?? "Demo Manager",
        ...(approved ? { approvedById: owner?.id, approvedBy: owner?.name ?? "Demo Owner", approvedAt: periodTo } : {}), createdAt: periodTo,
      });
      for (const entry of pay) Object.assign(entry, { settlementId: id, status: approved ? "SETTLED" : "PENDING" });
      if (approved && cashReceived) {
        world.riderCash.push({ id: ctx.id("cash"), restaurantId, riderId: rider.id!, settlementId: id, kind: "SUBMITTED", amount: -cashReceived, key: `SUB:${id}`, accountCode: ACCOUNT.bank, note: `Settlement ${code}`, actorId: owner?.id, actorName: owner?.name ?? "Demo Owner", createdAt: periodTo });
      }
      left.set(rider.id!, approved ? sumMoney([cashDue, -cashReceived]) : cashDue);
    });
    owed = left;
  }
}
