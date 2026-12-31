import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { newRide } from "@/lib/demo/rides";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { roleAccess } from "@/lib/viewer";
import { requireDelivery } from "@/services/delivery/ready";
import { chooseStatus } from "@/services/delivery/rider-status.service";
import { previewSettlement, settlementAction, settlementInput } from "@/services/delivery/settlement.service";
import { changeRide, customerCode, findTrip, giveToRider, handOver, moveRiders, nextStep, riderDoes, staffDoes } from "./deliveries";
import { newDelivery, type DemoEnv } from "./events";
import type { Scenario } from "./scenarios";
import { accountId } from "./workspace.service";

const ORDERS = "/dashboard/delivery?tab=orders";
const MAP = "/dashboard/delivery?tab=map";
const MONEY = "/dashboard/delivery?tab=settlements";
const ROAD = { leg: { in: ["ON_THE_WAY", "ARRIVING"] } };

const missing = (what: string, before: string) => new AppError(`${what} Run "${before}" first.`, 409);

async function trip(env: DemoEnv, where: Prisma.DeliveryWhereInput, message: AppError) {
  const found = await findTrip(env, { order: { status: { not: "CANCELLED" } }, ...where }, true);
  if (!found) throw message;
  return found;
}

type Status = "PENDING_APPROVAL" | "APPROVED" | "PREPARING" | "READY";
const COOKING: Status[] = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY"];

/** Plays the normal steps of the newest delivery still before this point, so each control works on its own. */
async function bring(env: DemoEnv, fits: Prisma.DeliveryWhereInput, earlier: Status[] = COOKING) {
  for (let step = 0; step < 12; step++) {
    const found = await findTrip(env, { order: { status: { not: "CANCELLED" } }, ...fits }, true);
    if (found) return found;
    const newest = await findTrip(env, { order: { status: { in: earlier } }, job: { leg: { in: ["WAITING", "PICKED_UP"] } } }, true);
    if (!newest) await newDelivery(env);
    else if (!(await nextStep(env, newest))) throw new AppError("Every rider is busy. Complete a delivery first.", 409);
  }
  throw new AppError("No delivery could be brought to this step. Generate the demo data again.", 409);
}

const waiting = (riderStep: string, status?: Prisma.OrderWhereInput["status"]): Prisma.DeliveryWhereInput => ({ job: { leg: "WAITING", riderStep }, ...(status ? { order: { status } } : {}) });

async function richestRider(env: DemoEnv) {
  const [row] = await prisma.riderCash.groupBy({ by: ["riderId"], where: { restaurantId: env.restaurantId, rider: { settlements: { none: { status: "PENDING" } } } }, _sum: { amount: true }, orderBy: { _sum: { amount: "desc" } }, take: 1 });
  if (!row || Number(row._sum.amount) <= 0) throw new AppError('No rider holds cash without a waiting settlement. Run "Confirm cash submission" or "Simulate COD collection" first.', 409);
  return row.riderId;
}

const controls: Omit<Scenario, "group">[] = [
  { id: "dl-create", label: "Create delivery order", expect: "A new order waits for approval.", href: ORDERS, run: async (env) => { if (!(await newDelivery(env))) throw new AppError("Nothing on the menu is in stock.", 409); } },
  { id: "dl-approve", label: "Approve", expect: "The newest order is confirmed.", href: ORDERS, run: async (env) => staffDoes(env, (await bring(env, { order: { status: "PENDING_APPROVAL" } }, [])).id, { action: "approve" }) },
  { id: "dl-prepare", label: "Start preparation", expect: "The kitchen starts cooking.", href: ORDERS, run: async (env) => staffDoes(env, (await bring(env, { order: { status: "APPROVED" }, job: { leg: "WAITING" } }, COOKING.slice(0, 1))).id, { action: "preparing" }) },
  { id: "dl-ready", label: "Ready for pickup", expect: "The food is ready.", href: ORDERS, run: async (env) => staffDoes(env, (await bring(env, { order: { status: "PREPARING" }, job: { leg: "WAITING" } }, COOKING.slice(0, 2))).id, { action: "ready" }) },
  { id: "dl-assign", label: "Assign rider", expect: "The best free rider gets an offer.", href: ORDERS, run: async (env) => {
    if (!(await giveToRider(env, await bring(env, waiting("NONE", { in: ["APPROVED", "PREPARING", "READY"] }), COOKING.slice(0, 1))))) throw new AppError("Every rider is busy. Complete a delivery first.", 409);
  } },
  { id: "dl-accept", label: "Rider accept", expect: "The rider takes the order.", href: ORDERS, run: async (env) => riderDoes(env, await bring(env, waiting("OFFERED")), { action: "accept" }) },
  { id: "dl-reject", label: "Rider reject", expect: "The order needs another rider.", href: ORDERS, run: async (env) => riderDoes(env, await bring(env, waiting("OFFERED")), { action: "reject", reason: "Flat tyre (demo)" }) },
  { id: "dl-pickup", label: "Rider pickup", expect: "The rider collects the food and leaves.", href: MAP, run: async (env) => {
    const found = await bring(env, waiting("AT_RESTAURANT", "READY"));
    await riderDoes(env, found, { action: "pickup" });
    await riderDoes(env, found, { action: "depart" });
    await moveRiders(env);
  } },
  { id: "dl-move", label: "Simulate movement", expect: "Every rider on the road moves one step.", href: MAP, run: async (env) => { await bring(env, { job: ROAD }); await moveRiders(env); } },
  { id: "dl-gps-lost", label: "Simulate GPS disconnection", expect: "The newest rider's position goes stale.", href: MAP, run: async (env) => {
    const found = await changeRide(env, (ride) => ({ ...ride, silent: 20 }));
    await prisma.riderLocation.updateMany({ where: { riderId: found.riderId!, source: "DEMO" }, data: { recordedAt: new Date(Date.now() - 6 * 60_000) } });
  } },
  { id: "dl-delay", label: "Simulate delay", expect: "The rider stands still and the customer sees a later time.", href: ORDERS, run: async (env) => {
    const found = await changeRide(env, (ride) => ({ ...ride, waiting: 10 }));
    await staffDoes(env, found.id, { action: "delay", minutes: 15, reason: "Road closed (demo)" });
  } },
  { id: "dl-arrive", label: "Simulate arrival", expect: "The rider is at the customer's door.", href: MAP, run: async (env) => { await bring(env, { job: { leg: "ON_THE_WAY" } }); await changeRide(env, () => ({ ...newRide(), part: 0.95 })); await moveRiders(env); } },
  { id: "dl-otp", label: "Simulate OTP", expect: "A wrong code is refused and counted.", href: ORDERS, run: async (env) => {
    const found = await trip(env, { job: ROAD }, missing("No rider is on the road.", "Rider pickup"));
    const code = await customerCode(found);
    if (!code) throw new AppError("Delivery codes are switched off in Settings.", 409);
    const wrong = code === "111111" ? "222222" : "111111";
    await riderDoes(env, found, { action: "deliver", code: wrong, cashReceived: 0 }).then(() => { throw new Error("A wrong code was accepted."); }, (error) => { if (!(error instanceof AppError)) throw error; });
  } },
  { id: "dl-cod", label: "Simulate COD collection", expect: "Delivered with cash and change; the rider now owes the cash.", href: MONEY, run: async (env) => { await handOver(env, await trip(env, { job: ROAD, paymentMethod: "CASH" }, missing("No cash delivery is on the road.", "Rider pickup")), 1000); } },
  { id: "dl-complete", label: "Complete delivery", expect: "Delivered with the customer's code.", href: `${ORDERS}`, run: async (env) => { await handOver(env, await trip(env, { job: ROAD }, missing("No rider is on the road.", "Rider pickup"))); } },
  { id: "dl-fail", label: "Fail delivery", expect: "Managers are asked what to do.", href: ORDERS, run: async (env) => riderDoes(env, await trip(env, { job: ROAD }, missing("No rider is on the road.", "Rider pickup")), { action: "fail", why: "CUSTOMER_UNAVAILABLE", note: "Nobody opened (demo)" }) },
  { id: "dl-return", label: "Return order", expect: "The food is back at the restaurant.", href: ORDERS, run: async (env) => {
    const found = await trip(env, { job: { leg: "FAILED" } }, missing("No delivery has failed.", "Fail delivery"));
    await riderDoes(env, found, { action: "return" });
    await riderDoes(env, found, { action: "returned" });
  } },
  { id: "dl-settle", label: "Create settlement", expect: "A settlement waits for approval.", href: MONEY, run: async (env) => {
    const riderId = await richestRider(env);
    const { cashToHandIn } = await previewSettlement(env.restaurantId, riderId);
    // Made by the cashier, because the person who makes a settlement cannot approve it.
    const cashier = { ...env.viewer, ...roleAccess("CASHIER"), userId: accountId(env.restaurantId, "CASHIER"), name: "Demo Cashier" };
    await settlementAction(cashier, settlementInput.parse({ action: "create", riderId, cashReceived: cashToHandIn, requestKey: randomUUID() }));
  } },
  { id: "dl-cash", label: "Confirm cash submission", expect: "The oldest waiting settlement is approved and the cash is booked.", href: MONEY, run: async (env) => {
    const open = await prisma.riderSettlement.findFirst({ where: { restaurantId: env.restaurantId, status: "PENDING" }, orderBy: { createdAt: "asc" } });
    if (!open) throw missing("No settlement is waiting.", "Create settlement");
    await settlementAction(env.viewer, settlementInput.parse({ action: "approve", id: open.id }));
  } },
];

export async function everyRiderOffline(env: DemoEnv) {
  const free = await prisma.riderProfile.findMany({ where: { restaurantId: env.restaurantId, status: { in: ["AVAILABLE", "ONLINE"] } }, select: { riderId: true } });
  for (const { riderId } of free) await chooseStatus(env.restaurantId, riderId, "OFFLINE");
}

export const DELIVERY_SCENARIOS: Scenario[] = controls.map((c) => ({ ...c, group: "Delivery", run: async (env) => { await requireDelivery(); return c.run(env); } }));
