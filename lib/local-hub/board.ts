import type { Board, BoardOrder, BoardRequest, BoardTable, HubEvent } from "./model";
import { placeLabel } from "@/lib/order-place";
import { isOpen, labelOf } from "./rules";

const merge = <T extends { id: string; version: number }>(list: T[], changed: T[] = []) => {
  const next = new Map(list.map((x) => [x.id, x]));
  for (const item of changed) if ((next.get(item.id)?.version ?? -1) <= item.version) next.set(item.id, item);
  return [...next.values()];
};

/** The board after one event. Null means that something was missed and the whole board has to be read again. */
export function applyEvent(board: Board, event: HubEvent): Board | null {
  if (event.seq <= board.seq) return board;
  if (event.seq !== board.seq + 1) return null;
  const { request } = event;
  const requests = !request ? board.requests : [...board.requests.filter((r) => r.id !== request.id), ...(request.stage === "COMPLETED" || request.stage === "CANCELLED" ? [] : [request])];
  return { ...board, seq: event.seq, orders: merge(board.orders, event.orders).filter(isOpen), tables: merge(board.tables, event.tables), requests };
}

export interface News { key: string; kind: "ticket" | "part" | "ready" | "cancelled" | "request" | "synced"; title: string; text: string; orderId?: string }

export const placeOf = (order: Pick<BoardOrder, "orderType" | "tableNumber">) => placeLabel(order.orderType, order.tableNumber);

const isReady = (i: BoardOrder["items"][number]) => i.status === "READY" || i.status === "SERVED";

/** What is worth telling a person, found by comparing two boards. It therefore also covers what happened while the device was away. */
export function newsBetween(before: Board, after: Board, tableName: (id: string) => string | undefined = (id) => after.tables.find((t: BoardTable) => t.id === id)?.number): News[] {
  const old = new Map(before.orders.map((o) => [o.id, o]));
  const now = new Map(after.orders.map((o) => [o.id, o]));
  const orders = after.orders.flatMap((order): News[] => {
    const was = old.get(order.id);
    const about = { orderId: order.id, title: `${placeOf(order)} · ${labelOf(order)}` };
    if (order.status === "READY" && was?.status !== "READY") return [{ ...about, key: `ready:${order.id}`, kind: "ready", text: "The food is ready." }];
    if (order.status === "APPROVED" && was?.status !== "APPROVED") return [{ ...about, key: `ticket:${order.id}`, kind: "ticket", text: "New order for the kitchen." }];
    const done = order.items.filter(isReady).length;
    if (was && order.status === "PREPARING" && done > was.items.filter(isReady).length) return [{ ...about, key: `part:${order.id}:${done}`, kind: "part", text: `${done} of ${order.items.length} dishes are ready.` }];
    return [];
  });
  const gone = before.orders.filter((o) => !now.has(o.id) && (o.status === "APPROVED" || o.status === "PREPARING")).map((o): News => ({ key: `gone:${o.id}`, kind: "cancelled", orderId: o.id, title: `${placeOf(o)} · ${labelOf(o)}`, text: "Cancelled or closed. Stop cooking it." }));
  const asked = new Set(before.requests.map((r) => r.id));
  const requests = after.requests.filter((r: BoardRequest) => !asked.has(r.id)).map((r): News => ({ key: `request:${r.id}`, kind: "request", title: `Table ${tableName(r.tableId) ?? ""}`.trim(), text: r.kind === "BILL" ? "Asks for the bill." : r.message ?? "Asks for a waiter." }));
  return [...orders, ...gone, ...requests];
}
