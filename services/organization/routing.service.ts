import "server-only";
import type { OrderStatus } from "@prisma/client";
import { z } from "zod";
import { straightKm, pointOf } from "@/lib/delivery/geo";
import { describeHours, isOpenAt } from "@/lib/delivery/settings";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { holidayOn } from "@/lib/organization/branch";
import { branchHours, recommend, waitMinutes } from "@/lib/organization/routing";
import { parseOrganizationSettings } from "@/lib/organization/settings";
import { prisma } from "@/lib/prisma";
import { parseSeoSettings } from "@/lib/seo/settings";
import { createDeliveryOrder, createDeliveryOrderSchema } from "@/services/delivery.service";
import { readRules } from "@/services/delivery/config.service";
import { staffAction } from "@/services/delivery/lifecycle.service";
import type { Address } from "@/services/delivery/job.service";
import { estimateTrip } from "@/services/delivery/maps.service";
import { placeInput } from "@/services/delivery/order.service";
import { localTime, quoteFor } from "@/services/delivery/quote.service";
import { deliveryReady } from "@/services/delivery/ready";
import { updateOrderStatus } from "@/services/operations.service";
import { branchStaff, id, logOrganization, orgAction, text, type OrgActor, type OrgResource } from "./context";
import { publicOrganization } from "./public.service";

export const findInput = z.object({ mode: z.enum(["DELIVERY", "TAKEAWAY", "VISIT"]).default("DELIVERY"), area: placeInput.shape.area, point: placeInput.shape.point });
export type FindInput = z.infer<typeof findInput>;

/** Every branch priced for one address reads its zones. With a location on the map the nearest ones are enough. */
const MOST_PRICED = 12;
/** So many branches are looked at together, to leave database connections for everybody else. */
const TOGETHER = 8;
const WAITING: OrderStatus[] = ["APPROVED", "PREPARING"];

/** Where somebody can order, collect or book. Figures such as waiting orders only shape the time; they are never sent. */
export async function findBranches(slug: string, input: FindInput, now = new Date()) {
  const organization = await publicOrganization(slug);
  if (!organization) throw new NotFoundError("Restaurant not found.");
  const { routing } = parseOrganizationSettings(organization.settings);
  const ids = organization.branches.map((b) => b.restaurantId);
  const delivers = input.mode === "DELIVERY" && (await deliveryReady());
  const [waiting, riders] = await Promise.all([
    prisma.order.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: ids }, status: { in: WAITING } }, _count: true }),
    delivers ? prisma.deliveryRider.groupBy({ by: ["restaurantId", "availability"], where: { restaurantId: { in: ids }, isActive: true }, _count: true }) : [],
  ]);
  const placed = organization.branches.map((branch) => {
    const at = pointOf(branch.latitude, branch.longitude) ?? pointOf(branch.restaurant.deliveryConfig?.pickupLat, branch.restaurant.deliveryConfig?.pickupLng);
    return { branch, at, km: at && input.point ? Math.round(straightKm(at, input.point) * 10) / 10 : null };
  }).sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || 0);

  const look = async ({ branch, at, km }: (typeof placed)[number], index: number) => {
    const r = branch.restaurant;
    const local = localTime(now, r.timezone);
    const hours = branchHours(r);
    const holiday = holidayOn(branch.holidays, now, r.timezone);
    const open = branch.status === "ACTIVE" && !holiday && isOpenAt(hours, local);
    const own = riders.filter((x) => x.restaurantId === r.id);
    const load = { waiting: waiting.find((w) => w.restaurantId === r.id)?._count ?? 0, riders: own.reduce((n, x) => n + x._count, 0), freeRiders: own.find((x) => x.availability === "AVAILABLE")?._count ?? 0 };
    let problem = branch.status !== "ACTIVE" ? branch.statusNote || "Closed for now." : holiday ? `Closed today: ${holiday}.` : !open ? `Closed now. Open ${describeHours(hours)}.` : null;
    let fee = 0, minOrder = 0, minutes = 20;
    if (input.mode !== "VISIT" && !r._count.menuItems) problem ??= "Nothing on the menu is available right now.";
    if (input.mode !== "VISIT" && routing.maxWaiting > 0 && load.waiting >= routing.maxWaiting) problem ??= "The kitchen is full at the moment.";
    if (input.mode === "DELIVERY") {
      if (!delivers) problem ??= r.deliverySettings?.isEnabled === false ? "Delivery is paused at the moment." : null;
      else if (km === null || index < MOST_PRICED) {
        const rules = await readRules(r.id);
        const pickup = rules.pickup ?? at;
        // An estimate is enough to compare branches. The order page measures the road again.
        const trip = pickup && input.point ? estimateTrip(pickup, input.point, rules.settings) : null;
        const { quote } = await quoteFor(r.id, { point: input.point, area: input.area, subtotal: Number.MAX_SAFE_INTEGER / 1e4 }, { rules: { ...rules, pickup }, trip });
        const regular = (await quoteFor(r.id, { point: input.point, area: input.area, subtotal: 0 }, { rules: { ...rules, pickup }, trip })).quote;
        problem ??= quote.problems[0]?.message ?? null;
        fee = regular.fee; minOrder = regular.minOrder;
        minutes = quote.minutes?.max ?? (trip ? rules.settings.prepMinutes + trip.minutes : rules.fallbackMinutes);
      } else problem ??= "Other branches are closer to this address.";
    }
    const seo = parseSeoSettings(r.alertThresholds);
    return {
      id: r.id, name: r.name, slug: r.slug, logoUrl: r.logoUrl, city: branch.city, address: r.address, phone: r.phone, whatsapp: branch.whatsapp, mapUrl: branch.mapUrl ?? (at && `https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}`),
      hours: describeHours(hours), open, ok: !problem, problem, km, fee, minOrder, minutes: waitMinutes(minutes, load, input.mode === "DELIVERY"),
      booking: branch.status === "ACTIVE" && r.onlineBookingEnabled, reviews: r.publicReviewsEnabled, profile: seo.publicProfileEnabled, listed: seo.publicProfileEnabled && seo.allowIndexing && !r.demoWorkspace,
    };
  };
  const rows: Awaited<ReturnType<typeof look>>[] = [];
  for (let i = 0; i < placed.length; i += TOGETHER) rows.push(...(await Promise.all(placed.slice(i, i + TOGETHER).map((p, n) => look(p, i + n)))));
  const recommended = input.mode === "VISIT" ? null : input.point || input.area || input.mode === "TAKEAWAY" ? recommend(rows, routing.by) : null;
  return {
    organization: { name: organization.name, slug: organization.slug, logoUrl: organization.logoUrl, currency: organization.currency },
    recommended, rows: [...rows].sort((a, b) => Number(b.id === recommended) - Number(a.id === recommended) || Number(b.ok) - Number(a.ok)),
  };
}
export type FoundBranches = Awaited<ReturnType<typeof findBranches>>;

/** A delivery nobody started on yet. Paid, accepted and cooked orders stay where they are. */
async function movable(actor: OrgActor, deliveryId: string) {
  const delivery = await prisma.delivery.findFirst({
    where: { id: deliveryId, restaurantId: { in: actor.branches.map((b) => b.id) } },
    include: { order: { include: { items: true, payments: { where: { status: { in: ["SUCCEEDED", "REFUNDED"] } }, select: { id: true } } } }, job: true },
  });
  if (!delivery) throw new NotFoundError("Delivery not found.");
  if (delivery.order.payments.length) throw new ConflictError("This order is paid. Refund it in its own branch before another branch takes it.");
  if (delivery.order.status !== "PENDING_APPROVAL") throw new ConflictError("The branch already accepted this order, so it cannot move.");
  return delivery;
}

interface Chosen { id?: string; name?: string }

/** The same dishes in another branch, by their published link first and by exact name otherwise. */
async function sameDishes(items: { menuItemId: string | null; comboDealId: string | null; nameSnapshot: string; quantity: number; notes: string | null; selectedVariant: unknown; selectedModifiers: unknown }[], toId: string) {
  const ids = items.flatMap((i) => i.menuItemId ?? []);
  const roots = await prisma.sharedRecord.findMany({ where: { kind: "DISH", OR: [{ sourceId: { in: ids } }, { targetId: { in: ids } }] }, select: { sourceId: true, targetId: true, restaurantId: true } });
  const sourceOf = (dishId: string) => roots.find((r) => r.targetId === dishId)?.sourceId ?? dishId;
  const targets = await prisma.sharedRecord.findMany({ where: { kind: "DISH", restaurantId: toId, sourceId: { in: ids.map(sourceOf) } }, select: { sourceId: true, targetId: true } });
  const menu = await prisma.menuItem.findMany({ where: { restaurantId: toId, isAvailable: true, category: { isActive: true } }, select: { id: true, name: true, variants: { select: { id: true, name: true } }, modifiers: { select: { id: true, name: true } } } });
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const missing: string[] = [];
  const lines = items.map((item) => {
    const source = item.menuItemId && sourceOf(item.menuItemId);
    const linked = source && (source !== item.menuItemId || targets.some((t) => t.sourceId === source) ? (targets.find((t) => t.sourceId === source)?.targetId ?? source) : null);
    const dish = item.comboDealId ? undefined : (menu.find((m) => m.id === linked) ?? menu.find((m) => same(m.name, item.nameSnapshot)));
    const variant = item.selectedVariant as Chosen | null;
    const modifiers = (item.selectedModifiers as Chosen[] | null) ?? [];
    const variantId = variant?.name ? dish?.variants.find((v) => same(v.name, variant.name!))?.id : undefined;
    const modifierIds = modifiers.map((m) => dish?.modifiers.find((x) => same(x.name, m.name ?? ""))?.id);
    if (!dish || (variant?.name && !variantId) || modifierIds.includes(undefined)) missing.push(item.nameSnapshot);
    return { menuItemId: dish?.id ?? "", quantity: item.quantity, variantId, modifierIds: modifierIds as string[], notes: item.notes ?? undefined };
  });
  return { lines, missing };
}

async function destination(actor: OrgActor, deliveryId: string, toId: string) {
  const delivery = await movable(actor, deliveryId);
  if (delivery.restaurantId === toId) throw new ConflictError("Choose another branch.");
  const to = actor.at(toId);
  if (to.kind !== "BRANCH" || to.status !== "ACTIVE") throw new ConflictError(`${to.name} does not take orders now.`);
  const [from, there] = [await branchStaff(actor, delivery.restaurantId, "delivery.manage"), await branchStaff(actor, toId, "delivery.manage")];
  return { delivery, to, from, there, ...(await sameDishes(delivery.order.items, toId)) };
}

const moveSchema = z.object({ deliveryId: id, toId: id, reason: text.min(3, "Say why the order moves.").max(200), customerAgreed: z.literal(true, "Ask the customer first. The price and time can change.") });

export const routingResource: OrgResource = {
  any: [],
  read: async () => { throw new NotFoundError(); },
  actions: {
    preview: orgAction([], z.object({ deliveryId: id, toId: id }), async (actor, input) => {
      const { delivery, to, missing, lines } = await destination(actor, input.deliveryId, input.toId);
      const address = (delivery.job?.address ?? {}) as Address;
      const { quote } = await quoteFor(to.id, { point: pointOf(delivery.job?.lat, delivery.job?.lng), area: address.area ?? "", subtotal: Number(delivery.order.subtotal), payment: delivery.paymentMethod, scheduledFor: delivery.job?.scheduledFor ?? null });
      const dishes = missing.length ? [] : await prisma.menuItem.findMany({ where: { id: { in: lines.map((l) => l.menuItemId) } }, select: { id: true, name: true, basePrice: true } });
      return { branch: to.name, fee: quote.fee, km: quote.distanceKm, problems: quote.problems.map((p) => p.message), missing, before: Number(delivery.order.totalAmount), discount: Number(delivery.order.discountAmount), dishes: dishes.map((d) => ({ name: d.name, price: Number(d.basePrice) })) };
    }),
    /** Opens the same order in another branch and cancels it here, after the customer agreed. */
    move: orgAction([], moveSchema, async (actor, input) => {
      const { delivery, to, from, there, lines, missing } = await destination(actor, input.deliveryId, input.toId);
      if (missing.length) throw new ConflictError(`${to.name} does not offer: ${missing.join(", ")}.`);
      const { order, job } = delivery;
      const address = (job?.address ?? {}) as Address;
      const created = await createDeliveryOrder(to.id, actor.userId, {
        customerName: delivery.customerName, customerPhone: delivery.customerPhone, customerEmail: order.guestEmail ?? "", deliveryAddress: delivery.deliveryAddress, paymentMethod: createDeliveryOrderSchema.shape.paymentMethod.parse(delivery.paymentMethod), paymentStatus: "PENDING",
        area: address.area ?? "", landmark: address.landmark ?? "", point: pointOf(job?.lat, job?.lng), scheduledFor: job?.scheduledFor?.toISOString() ?? null, notes: order.notes?.slice(0, 300) ?? "", items: lines,
      }, actor.name);
      try {
        await updateOrderStatus(from, order.id, "CANCELLED", `Taken over by ${to.name}: ${input.reason}`, undefined, "PENDING_APPROVAL");
      } catch (error) {
        // The first branch accepted it in the meantime. Only one of the two orders may stay.
        await staffAction(there, created.id, { action: "cancel", reason: "The first branch already accepted this order." });
        throw error;
      }
      const moved = await prisma.order.findUniqueOrThrow({ where: { id: created.orderId }, select: { orderNumber: true, totalAmount: true } });
      await logOrganization(prisma, actor,
        { branchId: delivery.restaurantId, kind: "ORDERS", action: `Order ${order.orderNumber} moved to ${to.name} as ${moved.orderNumber}`, refId: order.id, details: { reason: input.reason, to: created.orderId, before: Number(order.totalAmount), after: Number(moved.totalAmount) } },
        { branchId: to.id, kind: "ORDERS", action: `Took order ${order.orderNumber} over from ${from.restaurantName}`, refId: created.orderId, details: { reason: input.reason, from: order.id } });
      return { id: created.id, number: moved.orderNumber, total: Number(moved.totalAmount) };
    }),
  },
};
