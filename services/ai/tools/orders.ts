import "server-only";
import type { OrderStatus } from "@prisma/client";
import type { Item } from "@/lib/ai/answer";
import { label } from "@/lib/ai/phrases";
import { canVisit } from "@/lib/access";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import { prisma } from "@/lib/prisma";
import { cookStationIds, orderScope, stationItemScope, tableScope } from "@/lib/scope";
import { allowed, amount, basisOf, clock, dayAndTime, plainCard, tell, type Asking, type Tool } from "../context";

const LIVE: { status: OrderStatus[]; label: string }[] = [
  { status: ["PENDING_APPROVAL"], label: "Waiting for approval" },
  { status: ["APPROVED", "PREPARING"], label: "In the kitchen" },
  { status: ["READY"], label: "Ready to serve" },
];
const open = (asking: Asking) => (canVisit(asking.actor, "/dashboard/orders") ? { label: "Orders", href: "/dashboard/orders" } : canVisit(asking.actor, "/dashboard/kitchen") ? { label: "Kitchen", href: "/dashboard/kitchen" } : undefined);

/** Orders being worked on, limited to the tables and stations of the person asking. */
export const liveOrders: Tool = async (asking) => {
  const { actor, now, language } = asking;
  const say = tell(asking);
  const stations = cookStationIds(actor);
  const working = LIVE.flatMap((l) => l.status);
  const where = { restaurantId: actor.restaurantId, status: { in: working }, ...orderScope(actor), ...(stations && { items: { some: stationItemScope(stations) } }) };
  const [counts, rows] = await Promise.all([
    prisma.order.groupBy({ by: ["status"], where, _count: true }),
    prisma.order.findMany({ where, orderBy: { createdAt: "asc" }, take: 8, select: { id: true, orderNumber: true, orderType: true, status: true, createdAt: true, table: { select: { number: true } } } }),
  ]);
  const count = (status: OrderStatus[]) => counts.filter((c) => status.includes(c.status)).reduce((sum, c) => sum + c._count, 0);
  const total = count(working);
  const minutes = (at: Date) => Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));
  const items = rows.map((o): Item => ({ id: o.id, title: `${o.orderNumber}${o.table ? ` · ${o.table.number}` : ` · ${o.orderType.toLowerCase()}`}`, subtitle: say(`${minutes(o.createdAt)} min since it was placed`, `${minutes(o.createdAt)} minute pehle aaya`, `${minutes(o.createdAt)} منٹ پہلے آیا`), badge: label(LIVE.find((l) => l.status.includes(o.status))!.label, language) }));
  return {
    text: total ? say(`${total} order${total === 1 ? " is" : "s are"} being worked on right now.`, `Is waqt ${total} order chal rahe hain.`, `اس وقت ${total} آرڈر چل رہے ہیں۔`) : say("No order is waiting right now.", "Is waqt koi order pending nahi.", "اس وقت کوئی آرڈر زیر التوا نہیں۔"),
    cards: LIVE.map((l) => plainCard(l.status[0], label(l.label, language), count(l.status), "Counted from live orders just now.")),
    items, source: open(asking), basis: basisOf(asking),
  };
};

/** One order, or the delivery it belongs to. Names and phone numbers only for people who may see customers. */
export const oneOrder: Tool = async (asking, { subject = "" }) => {
  const { actor } = asking;
  const say = tell(asking);
  const code = subject.toUpperCase();
  const matches = (field: "equals" | "contains") => ({ OR: [{ orderNumber: { [field]: code, mode: "insensitive" as const } }, { delivery: { deliveryCode: { [field]: code, mode: "insensitive" as const } } }] });
  const find = (field: "equals" | "contains") => prisma.order.findFirst({
    where: { AND: [{ restaurantId: actor.restaurantId }, matches(field), orderScope(actor)] }, orderBy: { createdAt: "desc" },
    include: { table: { select: { number: true } }, customer: { select: { name: true, phone: true } }, items: { select: { id: true, nameSnapshot: true, quantity: true, unitPrice: true } }, payments: { where: { status: "SUCCEEDED" }, select: { totalPaid: true, tipAmount: true, method: true } }, delivery: { include: { rider: { select: { name: true } } } } },
  });
  const order = (await find("equals")) ?? (code.length >= 7 ? await find("contains") : null);
  if (!order) return { text: say(`I found no order "${code}" among the orders you can see.`, `"${code}" naam ka koi order nahi mila jo aap dekh sakte hain.`, `"${code}" نام کا کوئی آرڈر نہیں ملا جو آپ دیکھ سکتے ہیں۔`), source: open(asking) };
  const money = allowed(asking, "orders.view", "payments.view", "orders.create");
  const personal = allowed(asking, "customers.view", "delivery.manage");
  const paid = order.payments.reduce((sum, p) => sum + Number(p.totalPaid) - Number(p.tipAmount), 0);
  const state = (order.delivery && !["SERVED", "COMPLETED", "CANCELLED"].includes(order.status) ? order.delivery.status : order.status).replaceAll("_", " ").toLowerCase();
  const guest = order.customer?.name ?? order.guestName ?? order.delivery?.customerName;
  const phone = order.customer?.phone ?? order.delivery?.customerPhone;
  const due = Math.max(0, Number(order.totalAmount) - paid);
  return {
    text: say(`${order.orderNumber} is ${state}. It was placed on ${dayAndTime(asking, order.createdAt)}.`, `${order.orderNumber}: ${state}. ${dayAndTime(asking, order.createdAt)} ko aaya tha.`, `${order.orderNumber}: ${state}۔ ${dayAndTime(asking, order.createdAt)} کو آیا تھا۔`),
    cards: money ? [plainCard("total", say("Total", "Total", "کل"), Number(order.totalAmount), "The full bill.", { unit: "MONEY" }), plainCard("paid", say("Paid", "Ada shuda", "ادا شدہ"), paid, "Payments without tips.", { unit: "MONEY" }), plainCard("due", say("Still due", "Baqi", "باقی"), order.status === "CANCELLED" ? 0 : due, "Total minus payments.", { unit: "MONEY" })] : undefined,
    items: [
      ...(order.table ? [{ id: "table", title: say("Table", "Table", "ٹیبل"), badge: order.table.number }] : []),
      ...(personal && guest ? [{ id: "guest", title: guest, subtitle: phone ?? undefined }] : []),
      ...(order.delivery ? [{ id: "delivery", title: order.delivery.deliveryCode, subtitle: order.delivery.rider ? `Rider: ${order.delivery.rider.name}` : say("No rider yet", "Abhi rider nahi", "ابھی رائیڈر نہیں"), badge: order.delivery.status.replaceAll("_", " ").toLowerCase() }] : []),
      ...order.items.slice(0, 12).map((i): Item => ({ id: i.id, title: `${i.quantity} × ${i.nameSnapshot}`, badge: money ? amount(asking, i.quantity * Number(i.unitPrice)) : undefined })),
    ],
    source: open(asking), basis: basisOf(asking),
  };
};

/** How many tickets each kitchen station has now. */
export const kitchen: Tool = async (asking) => {
  const { actor } = asking;
  const say = tell(asking);
  const own = cookStationIds(actor);
  const [stations, work] = await Promise.all([
    prisma.kitchenStation.findMany({ where: { restaurantId: actor.restaurantId, isActive: true, ...(own && { id: { in: own } }) }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, _count: { select: { staff: true } } } }),
    prisma.orderItem.groupBy({ by: ["kitchenStationId"], where: { order: { restaurantId: actor.restaurantId, status: { in: ["APPROVED", "PREPARING"] } }, status: { in: ["PENDING", "PREPARING"] } }, _sum: { quantity: true } }),
  ]);
  const waiting = (id: string) => work.find((w) => w.kitchenStationId === id)?._sum?.quantity ?? 0;
  const total = stations.reduce((sum, s) => sum + waiting(s.id), 0);
  return {
    text: say(`${total} dishes are waiting or cooking at ${stations.length} stations.`, `${stations.length} stations par ${total} dishes ban rahi hain ya intezar mein hain.`, `${stations.length} اسٹیشنز پر ${total} ڈشز بن رہی ہیں یا انتظار میں ہیں۔`),
    items: stations.map((s) => ({ id: s.id, title: s.name, badge: String(waiting(s.id)) })),
    source: canVisit(actor, "/dashboard/kitchen") ? { label: "Kitchen", href: "/dashboard/kitchen" } : undefined, basis: basisOf(asking),
  };
};

/** Guests asking for a waiter, limited to the person's own tables. */
export const requests: Tool = async (asking) => {
  const { actor } = asking;
  const say = tell(asking);
  const rows = await prisma.serviceRequest.findMany({ where: { restaurantId: actor.restaurantId, status: { in: ["OPEN", "ACKNOWLEDGED"] }, table: tableScope(actor), ...REAL_REQUEST }, orderBy: { createdAt: "asc" }, take: 20, include: { table: { select: { number: true } } } });
  return {
    text: rows.length ? say(`${rows.length} guest request${rows.length === 1 ? " is" : "s are"} open.`, `${rows.length} guest requests khuli hain.`, `${rows.length} درخواستیں کھلی ہیں۔`) : say("No guest is waiting for help.", "Koi guest madad ka intezar nahi kar raha.", "کوئی مہمان مدد کا انتظار نہیں کر رہا۔"),
    items: rows.map((r) => ({ id: r.id, title: `${r.table.number} · ${r.type.replaceAll("_", " ").toLowerCase()}`, subtitle: clock(asking, r.createdAt), tone: r.status === "OPEN" ? "warning" : "plain" })),
    basis: basisOf(asking), source: open(asking),
  };
};
