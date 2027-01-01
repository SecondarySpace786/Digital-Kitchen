import "server-only";
import type { Prisma } from "@prisma/client";
import { complaintRate, isOpenComplaint } from "@/lib/cx/complaints";
import { isOverdue } from "@/lib/cx/complaint-settings";
import { sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { getZonedParts } from "@/lib/timezone";
import { attentionForCustomers } from "./recognition.service";
import { readExperience } from "./settings.service";
import { needsAttention } from "@/lib/cx/attention";

const average = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const minutesBetween = (from: Date, to: Date) => Math.max(0, (to.getTime() - from.getTime()) / 60_000);

/** The headline numbers. Anything that cannot be worked out yet is null, never zero. */
export async function complaintStats(restaurantId: string, now = new Date()) {
  const [{ complaints: settings }, rows, recoveries] = await Promise.all([
    readExperience(restaurantId),
    prisma.complaint.findMany({
      where: { restaurantId, onHold: false },
      select: { status: true, priority: true, createdAt: true, reopenedAt: true, dueAt: true, firstResponseAt: true, resolvedAt: true, satisfaction: true, customerId: true },
    }),
    prisma.serviceRecovery.findMany({ where: { restaurantId, status: { in: ["APPROVED", "COMPLETED"] } }, select: { value: true } }),
  ]);
  const open = rows.filter((r) => isOpenComplaint(r.status));
  const answered = rows.filter((r) => r.satisfaction);
  const states = await attentionForCustomers(restaurantId, [...new Set(rows.flatMap((r) => r.customerId ?? []))], settings, now);
  return {
    total: rows.length,
    open: open.length,
    pending: open.filter((r) => ["NEW", "ACKNOWLEDGED", "REOPENED", "AWAITING_CUSTOMER", "AWAITING_MANAGER_APPROVAL"].includes(r.status)).length,
    investigating: open.filter((r) => ["ASSIGNED", "UNDER_INVESTIGATION", "IN_PROGRESS"].includes(r.status)).length,
    resolved: rows.length - open.length,
    overdue: open.filter((r) => isOverdue(r, now)).length,
    critical: open.filter((r) => r.priority === "CRITICAL").length,
    customersNeedingAttention: [...states.values()].filter((a) => needsAttention(a.state)).length,
    averageResponseMinutes: average(rows.flatMap((r) => (r.firstResponseAt ? [minutesBetween(r.reopenedAt && r.reopenedAt <= r.firstResponseAt ? r.reopenedAt : r.createdAt, r.firstResponseAt)] : []))),
    averageResolutionMinutes: average(rows.flatMap((r) => (r.resolvedAt ? [minutesBetween(r.createdAt, r.resolvedAt)] : []))),
    recoveryRate: share(answered.filter((r) => r.satisfaction === "SATISFIED").length, answered.length),
    compensationCost: sumMoney(recoveries.map((r) => r.value)),
  };
}

interface Tally { name: string; complaints: number; orders: number | null; rate: number | null }

function tally(names: (string | null)[], orders?: Map<string, number>): Tally[] {
  const counts = new Map<string, number>();
  for (const name of names) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts]
    .map(([name, complaints]) => {
      const eligible = orders ? (orders.get(name) ?? 0) : null;
      return { name, complaints, orders: eligible, rate: eligible === null ? null : complaintRate(complaints, eligible) };
    })
    .sort((a, b) => b.complaints - a.complaints || a.name.localeCompare(b.name));
}

const PERIODS: [string, number, number][] = [["Morning (6–12)", 6, 12], ["Afternoon (12–17)", 12, 17], ["Evening (17–22)", 17, 22], ["Night (22–6)", 22, 30]];
const periodOf = (hour: number) => PERIODS.find(([, from, to]) => (hour >= from && hour < to) || (hour + 24 >= from && hour + 24 < to))![0];

const CHANNEL: Record<string, string> = { DINE_IN: "Dine-in", TAKEAWAY: "Takeaway", DELIVERY: "Delivery" };

/** Compares complaints with the orders that could have led to them, so a busy dish is not blamed for being popular. */
export async function complaintAnalytics(restaurantId: string, range: { from: Date; to: Date }) {
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  const { complaints: settings } = await readExperience(restaurantId);
  const between = { gte: range.from, lt: range.to };
  // Free replacement dishes are part of a recovery, not new business.
  const eligible: Prisma.OrderWhereInput = { restaurantId, createdAt: between, status: { not: "CANCELLED" }, NOT: { OR: [{ id: { startsWith: "free_" } }, { orderNumber: { startsWith: "FREE-" } }] } };
  const [rows, orders, items, stations] = await Promise.all([
    prisma.complaint.findMany({
      where: { restaurantId, createdAt: between, onHold: false },
      select: { category: true, categoryGroup: true, status: true, createdAt: true, resolvedAt: true, satisfaction: true, customerId: true, orderId: true, deliveryId: true, zone: true, menuItemId: true, dishName: true, stationId: true },
    }),
    prisma.order.findMany({ where: eligible, select: { id: true, createdAt: true, orderType: true, customerId: true, table: { select: { zone: true } } } }),
    prisma.orderItem.findMany({ where: { order: eligible }, select: { orderId: true, menuItemId: true, nameSnapshot: true, kitchenStation: { select: { name: true } } } }),
    prisma.kitchenStation.findMany({ where: { restaurantId }, select: { id: true, name: true } }),
  ]);

  const countBy = (entries: [string | null | undefined, string][]) => {
    const sets = new Map<string, Set<string>>();
    for (const [name, orderId] of entries) if (name) sets.set(name, (sets.get(name) ?? new Set()).add(orderId));
    return new Map([...sets].map(([name, set]) => [name, set.size]));
  };
  const hourOf = (date: Date) => Number(getZonedParts(date, timezone).hour);
  const orderTypes = new Map(orders.map((o) => [o.id, o.orderType as string]));
  const channelOf = (r: (typeof rows)[number]) => (r.deliveryId ? "Delivery" : r.orderId ? (CHANNEL[orderTypes.get(r.orderId) ?? ""] ?? "Other") : r.zone ? "Dine-in" : "Not linked to an order");

  const dishes = tally(rows.map((r) => r.dishName), countBy(items.map((i) => [i.nameSnapshot, i.orderId])));
  const byCustomer = new Map<string, Date[]>();
  for (const r of rows) if (r.customerId) byCustomer.set(r.customerId, [...(byCustomer.get(r.customerId) ?? []), r.createdAt]);
  const returned = byCustomer.size
    ? await prisma.order.findMany({ where: { restaurantId, customerId: { in: [...byCustomer.keys()] }, status: { not: "CANCELLED" }, NOT: { OR: [{ id: { startsWith: "free_" } }, { orderNumber: { startsWith: "FREE-" } }] } }, select: { id: true, customerId: true, createdAt: true } })
    : [];
  const complainedOrders = new Set(rows.map((r) => r.orderId));
  const cameBack = [...byCustomer].filter(([id, dates]) => returned.some((o) => o.customerId === id && !complainedOrders.has(o.id) && o.createdAt > dates.reduce((a, b) => (a < b ? a : b))));
  const answered = rows.filter((r) => r.satisfaction);

  const days = new Map<string, number>();
  for (const r of rows) {
    const p = getZonedParts(r.createdAt, timezone);
    const key = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    days.set(key, (days.get(key) ?? 0) + 1);
  }
  const deliveries = orders.filter((o) => o.orderType === "DELIVERY").length;

  return {
    totals: {
      complaints: rows.length, orders: orders.length, rate: complaintRate(rows.length, orders.length),
      deliveryRate: complaintRate(rows.filter((r) => r.deliveryId).length, deliveries),
      repeatRate: share([...byCustomer.values()].filter((d) => d.length > 1).length, byCustomer.size),
      returnRate: share(cameBack.length, byCustomer.size),
      resolutionRate: share(rows.filter((r) => !isOpenComplaint(r.status)).length, rows.length),
      recoveryRate: share(answered.filter((r) => r.satisfaction === "SATISFIED").length, answered.length),
    },
    dishes,
    recurring: dishes.filter((d) => d.complaints >= settings.recurringThreshold),
    categories: tally(rows.map((r) => r.category)),
    groups: tally(rows.map((r) => r.categoryGroup)),
    stations: tally(rows.map((r) => stations.find((s) => s.id === r.stationId)?.name ?? null), countBy(items.map((i) => [i.kitchenStation?.name, i.orderId]))),
    zones: tally(rows.map((r) => r.zone), countBy(orders.map((o) => [o.table?.zone, o.id]))),
    channels: tally(rows.map(channelOf), countBy(orders.map((o) => [CHANNEL[o.orderType], o.id]))),
    periods: tally(rows.map((r) => periodOf(hourOf(r.createdAt))), countBy(orders.map((o) => [periodOf(hourOf(o.createdAt)), o.id]))),
    satisfaction: tally(answered.map((r) => r.satisfaction)),
    days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, complaints]) => ({ day, complaints })),
  };
}
