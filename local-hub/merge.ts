import { isDeepStrictEqual } from "node:util";
import type { OperationReply, SyncResult } from "@/lib/local-hub/cloud-protocol";
import type { BoardOrder, BoardRequest, BoardTable, HubEventType } from "@/lib/local-hub/model";
import type { SaleState } from "@/lib/local-hub/protocol";
import { isOpen } from "@/lib/local-hub/rules";
import { waitAfter } from "@/lib/offline/records";
import { orderIdFor } from "@/lib/order-id";
import type { Engine, OperationRow } from "./engine";
import { readEntry } from "./entries";

const ONLINE = { byName: "Online", deviceId: null };
const ASK_AGAIN_MS = 60_000;
const UNREADABLE = { code: "UNREADABLE", message: "This entry is damaged and was kept." };
const STATUS_EVENT: Partial<Record<BoardOrder["status"], HubEventType>> = { APPROVED: "order.approved", PREPARING: "order.started", READY: "order.ready", SERVED: "order.served", COMPLETED: "order.completed", CANCELLED: "order.cancelled" };

/** Notes what the cloud made of each operation. An answer that arrives twice changes nothing the second time. */
function settle(engine: Engine, row: OperationRow, reply: OperationReply, now: number) {
  const { store } = engine;
  const operation = readEntry(row);
  if (reply.kind === "later" || !operation) {
    const problem = reply.kind === "later" ? { code: reply.code, message: reply.message } : UNREADABLE;
    store.run("UPDATE operations SET attempts = attempts + 1, next_try = ?, result = ? WHERE seq = ?", now + waitAfter(Math.min(row.attempts + 1, 6)), JSON.stringify(problem), row.seq);
    return;
  }
  const answer = reply.kind === "sale" ? { status: reply.reply.status, code: reply.reply.status === "REVIEW" ? reply.reply.problem : undefined, message: reply.reply.status === "REVIEW" ? reply.reply.message : undefined } : { status: reply.status, code: reply.problem, message: reply.message };
  const waits = answer.status === "REVIEW";
  store.run("UPDATE operations SET status = ?, next_try = ?, result = ? WHERE seq = ?", waits ? "REVIEW" : "DONE", waits ? now + ASK_AGAIN_MS : 0, JSON.stringify(answer), row.seq);
  const own = engine.order(row.subject);

  if (reply.kind === "sale" && operation.kind === "sale") {
    const state = engine.saleStates([row.id])[0];
    if (!state) return;
    const result = reply.reply;
    const next: SaleState = result.status === "SYNCED" ? { ...state, status: "SYNCED", orderIds: result.orderIds, orderNumber: result.orderNumber, syncedAt: result.syncedAt, problem: null }
      : { ...state, status: result.status, problem: result.status === "REVIEW" ? { code: result.problem, message: result.message } : { code: "DISCARDED", message: result.reason ?? "Removed by a supervisor." } };
    if (isDeepStrictEqual(state, next)) return;
    store.run("UPDATE sales SET status = ?, state = ? WHERE id = ?", next.status, JSON.stringify(next), row.id);
    if (result.status === "SYNCED") {
      const made = operation.operation.sale.draft ? result.orderIds.find((id) => !operation.operation.sale.orderIds.includes(id)) : undefined;
      const orders = own && made && own.id === row.id ? [engine.saveOrder({ ...own, cloudId: made, orderNumber: result.orderNumber })] : [];
      engine.announce("order.synced", ONLINE, { orders, sale: { id: row.id, status: "SYNCED", orderIds: result.orderIds, orderNumber: result.orderNumber, syncedAt: result.syncedAt } });
    } else {
      // A removed sale takes its order off the screens; a doubtful one stays visible until somebody decides.
      const orders = own && own.id === row.id ? [engine.saveOrder(result.status === "DISCARDED" ? { ...own, status: "CANCELLED", sync: "SYNCED" } : { ...own, sync: "REVIEW" })] : [];
      engine.announce("order.review", ONLINE, { orders, sale: { id: row.id, status: next.status as "REVIEW" | "DISCARDED", code: next.problem!.code, message: next.problem!.message } });
    }
  } else if (waits && own && own.sync !== "REVIEW") {
    engine.announce("order.review", ONLINE, { orders: [engine.saveOrder({ ...own, sync: "REVIEW" })] });
  }
}

/** Orders and tables with work the cloud does not have yet. Its older picture must not replace them. */
function unsettled(engine: Engine) {
  const orders = new Map<string, "PENDING" | "REVIEW">();
  const tables = new Set<string>();
  const requests = new Set<string>();
  /** Orders that a device handed to the cloud itself, while the Hub still has to. */
  const arriving = new Set<string>();
  for (const row of engine.store.all<OperationRow>("SELECT * FROM operations WHERE status IN ('PENDING', 'REVIEW')")) {
    const operation = readEntry(row);
    if (!operation) continue;
    if (operation.kind === "table") tables.add(operation.tableId);
    else if (operation.kind === "request") requests.add(operation.id);
    else if (operation.kind === "request.move") requests.add(operation.requestId);
    else {
      if (operation.kind === "sale" && operation.operation.sale.draft) arriving.add(orderIdFor("pos", operation.operation.restaurantId, operation.id));
      const ids = operation.kind === "order" ? [row.subject] : [row.subject, ...operation.operation.sale.orderIds, ...(operation.dependsOn ? [operation.dependsOn] : [])];
      for (const id of ids) {
        const order = engine.order(id);
        if (!order) continue;
        if (orders.get(order.id) !== "REVIEW") orders.set(order.id, row.status as "PENDING" | "REVIEW");
        if (order.tableId) tables.add(order.tableId);
      }
    }
  }
  return { orders, tables, requests, arriving };
}

const same = (a: object, b: object) => isDeepStrictEqual({ ...a, version: 0 }, { ...b, version: 0 });

function takeOver(engine: Engine, { live, closed }: SyncResult) {
  const { store } = engine;
  const busy = unsettled(engine);
  const lastSync = Date.parse(store.meta("lastSyncAt") ?? "") || 0;
  const changedTables: BoardTable[] = [];
  const kept = new Set(live.tables.map((t) => t.id));

  for (const order of live.orders) {
    const known = engine.order(order.cloudId!);
    if (known ? busy.orders.has(known.id) : busy.arriving.has(order.id)) continue;
    const next: BoardOrder = { ...order, id: known?.id ?? order.id, localReference: known?.localReference ?? null, localPaid: 0, received: known?.received ?? {}, takenBy: known?.takenBy ?? order.takenBy, sync: "SYNCED", version: known?.version ?? 0 };
    if (known && same(known, next)) continue;
    const saved = engine.saveOrder(next);
    // The very first picture holds orders that were cooked long ago, and so may one after a long absence.
    if (saved.status === "APPROVED" && known?.status !== "APPROVED" && lastSync && (Date.now() - lastSync < 30 * 60_000 || Date.now() - Date.parse(saved.createdAt) < 15 * 60_000)) queueMicrotask(() => engine.emit("order", saved));
    engine.announce(!known ? "order.created" : known.status !== saved.status ? STATUS_EVENT[saved.status] ?? "order.updated" : "order.updated", ONLINE, { orders: [saved] });
  }
  for (const { id, status } of closed) {
    const known = engine.order(id);
    if (!known || !isOpen(known) || busy.orders.has(known.id)) continue;
    engine.announce(STATUS_EVENT[status]!, ONLINE, { orders: [engine.saveOrder({ ...known, status, localPaid: 0, sync: "SYNCED" })] });
  }
  // What was settled by this answer but is not open in the cloud any more, or differs in nothing but its mark.
  for (const order of engine.openOrders()) {
    const mark = busy.orders.get(order.id) ?? "SYNCED";
    if (order.sync !== mark) engine.announce("order.updated", ONLINE, { orders: [engine.saveOrder({ ...order, sync: mark })] });
  }

  for (const table of live.tables) {
    const known = engine.table(table.id);
    const next = busy.tables.has(table.id) && known ? { ...table, status: known.status, openedAt: known.openedAt, guests: known.guests } : table;
    if (known && same(known, next)) continue;
    changedTables.push(engine.saveTable({ ...next, version: known?.version ?? 0 }));
  }
  for (const table of store.list<BoardTable>("tables")) if (!kept.has(table.id) && !busy.tables.has(table.id)) { store.remove("tables", table.id); engine.announce("table.changed", ONLINE, { tables: [] }); }
  if (changedTables.length) engine.announce("table.changed", ONLINE, { tables: changedTables });

  const current = new Map(live.requests.map((r) => [r.id, r]));
  for (const request of store.list<BoardRequest>("requests")) {
    if (current.has(request.id) || busy.requests.has(request.id)) continue;
    store.remove("requests", request.id);
    engine.announce("request.moved", ONLINE, { request: { ...request, stage: "COMPLETED" } });
  }
  for (const request of live.requests) {
    const known = store.find<BoardRequest>("requests", request.id);
    if (busy.requests.has(request.id) || (known && isDeepStrictEqual(known, request))) continue;
    store.put("requests", request);
    engine.announce(known ? "request.moved" : "request.created", ONLINE, { request });
  }
  store.setMeta("stock", JSON.stringify(live.stock));
}

/** Takes in one answer of the cloud, all at once: what it did with our work first, then how things stand there. */
export function applySync(engine: Engine, result: SyncResult, sent: OperationRow[], now = Date.now()) {
  engine.change(() => {
    for (const reply of result.replies) {
      const row = sent.find((r) => r.id === reply.id);
      if (row) settle(engine, row, reply, now);
    }
    takeOver(engine, result);
  });
  if (result.setup) engine.saveSetup(result.setup.data, result.setup.hash);
}
