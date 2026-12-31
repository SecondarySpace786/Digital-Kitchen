import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { pointOf } from "@/lib/delivery/geo";
import { DEMO_NEARBY, advance, endOf, newRide, pathTo, pointAlong, type Ride } from "@/lib/demo/rides";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { amountDue } from "@/services/delivery/cash.service";
import { codeForCustomer, issueCode } from "@/services/delivery/confirm.service";
import { readRules } from "@/services/delivery/config.service";
import { suggestRiders } from "@/services/delivery/dispatch.service";
import { isHeld } from "@/services/delivery/job.service";
import { riderAction, riderActionInput, staffAction, staffActionInput } from "@/services/delivery/lifecycle.service";
import { recordPosition } from "@/services/delivery/location.service";
import type { RiderSelf } from "@/services/delivery/rider-identity.service";
import { createPublicDeliveryOrder, createPublicDeliveryOrderSchema } from "@/services/public-delivery.service";
import type { DemoEnv, DemoEvent } from "./events";

const TRIP = { job: true, order: true, rider: { include: { profile: { select: { userId: true } } } } } satisfies Prisma.DeliveryInclude;
export type Trip = Prisma.DeliveryGetPayload<{ include: typeof TRIP }> & { job: NonNullable<unknown> };
const pageOf = (id: string) => `/dashboard/delivery?tab=orders&open=${id}`;
const eventOf = (trip: { id: string; order: { orderNumber: string } }, text: string): DemoEvent => ({ text: `Order ${trip.order.orderNumber}: ${text}`, href: pageOf(trip.id) });

export const findTrip = (env: DemoEnv, where: Prisma.DeliveryWhereInput, latest = false) =>
  prisma.delivery.findFirst({ where: { ...where, restaurantId: env.restaurantId, job: { closedAt: null, ...(where.job as object) } }, include: TRIP, orderBy: latest ? { createdAt: "desc" } : { updatedAt: "asc" } });
type Found = NonNullable<Awaited<ReturnType<typeof findTrip>>>;

export const staffDoes = (env: DemoEnv, id: string, action: object) => staffAction(env.viewer, id, staffActionInput.parse(action));

function selfOf(env: DemoEnv, trip: Found): RiderSelf {
  const { rider } = trip;
  if (!rider) throw new AppError("This delivery has no rider yet.", 409);
  const userId = rider.profile?.userId ?? env.viewer.userId;
  return { id: rider.id, name: rider.name, restaurantId: env.restaurantId, userId, actor: { id: userId, name: rider.name, riderId: rider.id } };
}

export const riderDoes = (env: DemoEnv, trip: Found, action: object) => riderAction(selfOf(env, trip).actor, env.restaurantId, trip.id, riderActionInput.parse(action));

export async function placeDelivery(env: DemoEnv, customerName: string, items: { menuItemId: string; quantity: number }[]) {
  const n = Math.floor(Math.random() * 9000);
  const place = DEMO_NEARBY[n % DEMO_NEARBY.length];
  const house = `House ${1 + (n % 60)}`;
  // The order form checks the number, so a well-formed one that cannot exist is used.
  await createPublicDeliveryOrder(env.slug, createPublicDeliveryOrderSchema.parse({
    customerName, customerPhone: `+92300000${1000 + n}`, houseNumber: house, street: place.street, area: place.area, city: "Gujrat (demo)", point: endOf(place), requestId: randomUUID(), items,
  }), () => undefined);
}

/** Gives a waiting delivery to the best free rider, or null when nobody is free. */
export async function giveToRider(env: DemoEnv, trip: Found) {
  const { best } = await suggestRiders(env.restaurantId, trip.id);
  if (!best) return null;
  await staffDoes(env, trip.id, { action: "assign", riderId: best.id, why: best.why, mode: "SUGGESTED" });
  return best.name;
}

/** The demo's customer reads out the code from their own tracking page. */
/** The code on the customer's page. Generated deliveries, and old ones, get a fresh one. */
export async function customerCode(delivery: { id: string; restaurantId: string }) {
  const read = async () => codeForCustomer(delivery.id, await prisma.deliveryCode.findUnique({ where: { deliveryId: delivery.id } }))?.code ?? undefined;
  const code = await read();
  if (code) return code;
  await issueCode(prisma, delivery, (await readRules(delivery.restaurantId)).settings);
  return read();
}

export async function handOver(env: DemoEnv, trip: Found, round = 1) {
  const due = trip.paymentMethod === "CASH" ? await amountDue(prisma, trip) : 0;
  await riderDoes(env, trip, { action: "deliver", code: await customerCode(trip), recipient: trip.customerName, ...(due ? { cashReceived: Math.ceil(due / round) * round } : {}) });
  return due;
}

/** The next real step of one delivery. Null when it has to wait, for example while the rider is on the road. */
export async function nextStep(env: DemoEnv, trip: Found): Promise<DemoEvent | null> {
  const { order, job } = trip;
  if (!job || isHeld(job)) return null;
  const staff = async (action: string, text: string) => { await staffDoes(env, trip.id, { action }); return eventOf(trip, text); };
  const rider = async (action: string, text: string) => { await riderDoes(env, trip, { action }); return eventOf(trip, `${trip.rider!.name} ${text}`); };
  switch (job.leg) {
    case "WAITING":
      if (order.status === "PENDING_APPROVAL") return staff("approve", "approved");
      if (job.riderStep === "OFFERED") return rider("accept", "accepted");
      if (job.riderStep === "NONE" && order.status !== "APPROVED") {
        const name = await giveToRider(env, trip);
        if (name) return eventOf(trip, `offered to ${name}`);
      }
      if (order.status === "APPROVED") return staff("preparing", "in the kitchen");
      if (order.status === "PREPARING") return staff("ready", "ready for pickup");
      if (job.riderStep === "ACCEPTED") return rider("atRestaurant", "is at the restaurant");
      return job.riderStep === "AT_RESTAURANT" ? rider("pickup", "picked up the food") : null;
    case "PICKED_UP": return rider("depart", "is on the way");
    case "ARRIVING": await handOver(env, trip, 500); return eventOf(trip, "delivered");
    case "FAILED": return rider("return", "is bringing the food back");
    case "RETURNING": return rider("returned", "is back at the restaurant");
    default: return null;
  }
}

const STEPS = ["NONE", "OFFERED", "ACCEPTED", "AT_RESTAURANT"];
const COOKED = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY"];
const progress = ({ job, order }: Found) => (!job || job.leg !== "WAITING" ? 100 : STEPS.indexOf(job.riderStep) * 10 + COOKED.indexOf(order.status));

/** Moves the delivery that has waited longest or, while the map stands still, the one closest to leaving. */
export async function moveTrips(env: DemoEnv): Promise<DemoEvent | null> {
  const driving = await prisma.deliveryJob.count({ where: { restaurantId: env.restaurantId, closedAt: null, leg: "ON_THE_WAY" } });
  const open = await prisma.delivery.findMany({
    where: { restaurantId: env.restaurantId, order: { status: { not: "CANCELLED" } }, job: { closedAt: null, leg: { in: ["WAITING", "PICKED_UP", "ARRIVING", "FAILED", "RETURNING"] } } },
    include: TRIP, orderBy: { updatedAt: "asc" }, take: 30,
  });
  if (!driving) open.sort((a, b) => progress(b) - progress(a));
  for (const trip of open) {
    const event = await nextStep(env, trip);
    if (event) return event;
  }
  return null;
}

type Rides = Record<string, Ride>;
export const readRides = async (restaurantId: string) => ((await prisma.demoRides.findUnique({ where: { restaurantId } }))?.rides ?? {}) as unknown as Rides;
export async function saveRides(restaurantId: string, rides: Rides) {
  const data = { rides: rides as unknown as Prisma.InputJsonValue };
  await prisma.demoRides.upsert({ where: { restaurantId }, create: { restaurantId, ...data }, update: data });
}

/** Changes the ride of the newest trip on the road. */
export async function changeRide(env: DemoEnv, change: (ride: Ride) => Ride) {
  const trip = await findTrip(env, { job: { leg: { in: ["ON_THE_WAY", "ARRIVING"] } } }, true);
  if (!trip) throw new AppError('No rider is on the road. Run "Rider pickup" first.', 409);
  const rides = await readRides(env.restaurantId);
  await saveRides(env.restaurantId, { ...rides, [trip.id]: change(rides[trip.id] ?? newRide()) });
  return trip;
}

/** One step along the made-up route for every rider on the road. Riders with several stops do the first one. */
export async function moveRiders(env: DemoEnv): Promise<number> {
  const trips = await prisma.delivery.findMany({
    where: { restaurantId: env.restaurantId, riderId: { not: null }, job: { closedAt: null, leg: { in: ["ON_THE_WAY", "ARRIVING"] }, lat: { not: null } } },
    include: TRIP, orderBy: [{ job: { stopOrder: "asc" } }, { createdAt: "asc" }],
  });
  const saved = await readRides(env.restaurantId);
  const rides: Rides = {};
  const seen = new Set<string>();
  for (const trip of trips) {
    const home = pointOf(trip.job!.lat, trip.job!.lng);
    rides[trip.id] = saved[trip.id] ?? newRide();
    if (!home || seen.has(trip.riderId!)) continue;
    seen.add(trip.riderId!);
    const ride = (rides[trip.id] = advance(rides[trip.id]));
    if (!ride.silent) await recordPosition(selfOf(env, trip), { ...pointAlong(pathTo(home), ride.part), accuracy: 12, heading: null, speed: ride.waiting ? 0 : 7, at: new Date() }, "DEMO");
    if (ride.part >= 1 && trip.job!.leg === "ON_THE_WAY") await riderDoes(env, trip, { action: "arriving" });
  }
  await saveRides(env.restaurantId, rides);
  return seen.size;
}
