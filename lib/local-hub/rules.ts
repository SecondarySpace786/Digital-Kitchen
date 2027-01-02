import type { OrderStatus, TableStatus } from "@prisma/client";
import { can, canSetOrderStatus } from "@/lib/access";
import { fromMinor, toMinor } from "@/lib/finance/money";
import { balanceDue, canMoveOrder, CLOSED_ORDER_STATUSES, isVisitFinished, statusAfterPayment } from "@/lib/settlement";
import type { BoardItem, BoardOrder, BoardTable, HubDevice, Person } from "./model";

/** The same rules as the cloud's, for a Hub that has to decide on its own. They hold no state and ask nobody. */

export const isOpen = (order: Pick<BoardOrder, "status">) => !CLOSED_ORDER_STATUSES.includes(order.status);
export const paidOf = (order: Pick<BoardOrder, "cloudPaid" | "localPaid">) => fromMinor(toMinor(order.cloudPaid) + toMinor(order.localPaid));
export const balanceOf = (order: Pick<BoardOrder, "total" | "cloudPaid" | "localPaid">) => balanceDue(order.total, paidOf(order));
export const labelOf = (order: Pick<BoardOrder, "orderNumber" | "localReference">) => order.orderNumber ?? order.localReference ?? "Order";

/** What a device may do: the person on it decides. A shared screen has the rights of its job in the kitchen or dining room, never money. */
export function accessOf(device: Pick<HubDevice, "role" | "stationIds">, person: Person | null, roleRights: Person["permissions"]): Pick<Person, "role" | "permissions" | "stationIds"> & { id: string | null } {
  if (person) return { id: person.id, role: person.role, permissions: person.permissions, stationIds: device.stationIds.length ? device.stationIds : person.stationIds };
  const permissions = { ...roleRights, "payments.process": false, "payments.discount": false, "payments.refund": false, "settings.manage": false, "orders.create": false, "orders.cancel": false };
  // Owner rights are not limited by permissions, so a screen without a person never gets that role.
  return { id: null, role: device.role === "OWNER" || device.role === "MANAGER" || device.role === "CASHIER" ? "WAITER" : device.role, permissions, stationIds: device.stationIds };
}
export type Access = ReturnType<typeof accessOf>;

/** Mirrors the cloud: a waiter sees their own tables and those without a waiter. */
export function maySeeTable(person: Pick<Person, "id" | "role" | "permissions" | "scope" | "assignedZone" | "zones"> | null, table: Pick<BoardTable, "zone" | "waiterId"> | undefined) {
  if (!person || !table) return true;
  if ((person.role === "CLEANING" || person.role === "RECEPTIONIST") && person.zones.length) return person.zones.includes(table.zone);
  if (can(person, "tables.assign", "tables.manage")) return true;
  if (person.scope === "NO_ACCESS") return false;
  if (person.scope === "ASSIGNED_TABLES") return table.waiterId === person.id || table.waiterId === null;
  if (person.scope === "ASSIGNED_ZONE" && person.assignedZone) return table.zone === person.assignedZone || table.waiterId === person.id;
  return true;
}

/** The stations a cook is limited to, or null for all of them. */
export const cookStations = (access: Access) => (access.role !== "KITCHEN" || can(access, "kitchen.all_stations") || !access.stationIds.length ? null : access.stationIds);
export const isForStation = (item: Pick<BoardItem, "stationId">, stations: string[] | null) => !stations || item.stationId === null || stations.includes(item.stationId);

export type Refusal = { code: string; message: string };
const refuse = (code: string, message: string): Refusal => ({ code, message });
const words = (status: string) => status.toLowerCase().replaceAll("_", " ");

/** Moves an order, or only the part of it that belongs to some stations. The whole order is ready only when every station is. */
export function moveOrder(order: BoardOrder, next: OrderStatus, access: Access, at: string): { order: BoardOrder; partly: boolean } | Refusal {
  if (!canSetOrderStatus(access, next)) return refuse("FORBIDDEN", `Your role cannot mark orders as ${words(next)}.`);
  const stations = cookStations(access);
  const mine = (item: BoardItem) => isForStation(item, stations);
  if (stations && !order.items.some(mine)) return refuse("NOT_FOUND", "This order has nothing for your station.");
  // A second station starts or finishes its own dishes while the order already counts as being prepared.
  const catchesUp = order.status === next && next === "PREPARING" && order.items.some((i) => mine(i) && i.status === "PENDING");
  if (order.status === next && !catchesUp) return { order, partly: false };
  if (!catchesUp && !canMoveOrder(order.status, next)) return refuse("ALREADY_MOVED", `An order that is ${words(order.status)} cannot be marked ${words(next)}.`);
  if (next === "CANCELLED" && paidOf(order) > 0) return refuse("PAID", "Cash was taken for this order. Return it and cancel the order online.");

  const items = order.items.map((item): BoardItem => {
    if (next === "PREPARING" && mine(item) && item.status === "PENDING") return { ...item, status: "PREPARING", startedAt: at };
    if (next === "READY" && mine(item) && (item.status === "PENDING" || item.status === "PREPARING")) return { ...item, status: "READY", startedAt: item.startedAt ?? at, readyAt: at };
    return next === "SERVED" ? { ...item, status: "SERVED" } : item;
  });
  const waiting = next === "READY" && stations && items.some((i) => i.stationId !== null && !stations.includes(i.stationId) && (i.status === "PENDING" || i.status === "PREPARING"));
  const status = waiting ? "PREPARING" : next;
  const moved = { ...order, items, status, readyAt: status === "READY" ? at : order.readyAt, servedAt: status === "SERVED" ? at : order.servedAt };
  return { order: { ...moved, status: statusAfterPayment(moved.status, moved.total, paidOf(moved)) }, partly: Boolean(waiting) };
}

/** What a payment or the last served order does to its table. Null leaves the table as it is. */
export function tableAfter(orders: Pick<BoardOrder, "status">[]): TableStatus | null {
  return isVisitFinished(orders.map((o) => o.status)) ? "NEEDS_CLEANING" : null;
}

const TABLE_MOVES: Record<TableStatus, TableStatus[]> = {
  AVAILABLE: ["OCCUPIED", "NEEDS_CLEANING"], RESERVED: ["OCCUPIED", "AVAILABLE"], OCCUPIED: ["NEEDS_CLEANING", "AVAILABLE"], NEEDS_CLEANING: ["AVAILABLE"],
};

export function tableProblem(table: BoardTable, next: TableStatus, openOrders: number): Refusal | null {
  if (!TABLE_MOVES[table.status].includes(next)) return refuse("ALREADY_MOVED", `Table ${table.number} is ${words(table.status)} now.`);
  return openOrders && next !== "OCCUPIED" ? refuse("ORDERS_OPEN", `Table ${table.number} still has ${openOrders} open ${openOrders === 1 ? "order" : "orders"}.`) : null;
}

/** Readiness per station, for tickets that several stations share. */
export function stationProgress(order: Pick<BoardOrder, "items">) {
  const done = (i: BoardItem) => i.status === "READY" || i.status === "SERVED";
  const byStation = new Map<string, { total: number; ready: number }>();
  for (const item of order.items) {
    const entry = byStation.get(item.stationId ?? "") ?? { total: 0, ready: 0 };
    byStation.set(item.stationId ?? "", { total: entry.total + 1, ready: entry.ready + (done(item) ? 1 : 0) });
  }
  return byStation;
}

export type Lane = "new" | "cooking" | "done";
/** Where a ticket stands for one screen. Another station being ready does not finish this one. */
export function laneOf(order: BoardOrder, stations: string[] | null): Lane | null {
  const mine = order.items.filter((i) => isForStation(i, stations));
  if (!mine.length || !["APPROVED", "PREPARING", "READY"].includes(order.status)) return null;
  if (order.status === "READY" || mine.every((i) => i.status === "READY" || i.status === "SERVED")) return "done";
  return mine.some((i) => i.status !== "PENDING") ? "cooking" : "new";
}
