import type { Board } from "@/lib/local-hub/model";
import { balanceOf, labelOf } from "@/lib/local-hub/rules";
import type { TillTable } from "./local-sale";

/** The tables as the Local Hub knows them, which includes what every other device did since the internet went away. */
export function hubTables(board: Board): TillTable[] {
  return board.tables.map((table) => ({
    id: table.id, number: table.number, zone: table.zone, capacity: table.capacity, status: table.status, waiter: table.waiterName, guests: table.guests, openedAt: table.openedAt,
    orders: board.orders.filter((o) => o.tableId === table.id).map((o) => ({ id: o.id, localId: o.cloudId ? undefined : o.id, orderNumber: labelOf(o), status: o.status, total: o.total, balance: balanceOf(o), awaitingReview: o.awaitingReview, fromGuest: o.fromGuest })),
  }));
}
