import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import type { TableStatus } from "@prisma/client";
import { can, canSetTableStatus } from "@/lib/access";
import { canMoveRequest, REQUEST_KIND_META, type RequestKind, type RequestStage } from "@/lib/cx/service-requests";
import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";
import { requirementFor, servings } from "@/lib/inventory/rules";
import type { HubOperation } from "@/lib/local-hub/cloud-protocol";
import type { Board, BoardItem, BoardOrder, BoardRequest, BoardTable, CloudLink, HubDevice, HubEvent, HubEventType, Person, SetupSnapshot, StockLevel } from "@/lib/local-hub/model";
import type { RequestData, SaleState } from "@/lib/local-hub/protocol";
import { balanceOf, cookStations, isForStation, isOpen, labelOf, maySeeTable, moveOrder, tableAfter, tableProblem, type Access } from "@/lib/local-hub/rules";
import { syncBody, type LocalSale } from "@/lib/offline/records";
import { orderIdFor } from "@/lib/order-id";
import type { OfflineSaleInput } from "@/lib/validations/offline";
import { allowed, Problem } from "./problem";
import { readEntry } from "./entries";
import type { Store } from "./store";

/** Who asks, already checked. */
export interface Caller { device: HubDevice; person: Person | null; access: Access }

type SaleRow = { id: string; local_reference: string; order_id: string | null; cash: number; status: string; accepted_at: number; state: string };
type StoredOperation = Exclude<HubOperation, { kind: "sale" }> | (Omit<Extract<HubOperation, { kind: "sale" }>, "operation"> & { operation: OfflineSaleInput });
export interface OperationRow { seq: number; id: string; kind: string; subject: string; status: string; attempts: number; next_try: number; created_at: number; data: string; result: string | null }

const MOVE_EVENT: Record<string, HubEventType> = { APPROVED: "order.approved", PREPARING: "order.started", READY: "order.ready", SERVED: "order.served", COMPLETED: "order.completed", CANCELLED: "order.cancelled" };
/** Within this time, two people giving the same table to guests are more likely a mix-up than a second round. */
const SAME_MOMENT_MS = 3 * 60_000;

/**
 * Decides what happens in the restaurant while the cloud cannot. SQLite runs one change at a time and this
 * process is its only writer, so two devices can never both win the same table, bill or order.
 */
export class Engine extends EventEmitter<{ event: [HubEvent]; operation: []; order: [BoardOrder]; setup: [] }> {
  private setupCache: SetupSnapshot | null | undefined;

  constructor(readonly store: Store, private now: () => number = Date.now) { super(); }

  get setup() { return (this.setupCache === undefined ? (this.setupCache = this.store.json<SetupSnapshot>("setup")) : this.setupCache) ?? null; }
  saveSetup(setup: SetupSnapshot, hash: string) { this.store.tx(() => { this.store.setMeta("setup", JSON.stringify(setup)); this.store.setMeta("setupHash", hash); }); this.setupCache = setup; this.emit("setup"); }
  private iso = () => new Date(this.now()).toISOString();

  // Reading

  private readOrder = (row: { data: string } | undefined) => (row ? (JSON.parse(row.data) as BoardOrder) : null);
  private orderRow(id: string) { return this.readOrder(this.store.get("SELECT data FROM orders WHERE id = ?1 OR cloud_id = ?1", id)); }
  /** By its own id, the cloud's, or the sale that made it on a Hub before this one. */
  order(id: string) { return this.orderRow(id) ?? (this.setup ? this.orderRow(orderIdFor("pos", this.setup.till.restaurant.id, id)) : null); }
  openOrders() { return this.store.all<{ data: string }>("SELECT data FROM orders WHERE is_open = 1").map((r) => JSON.parse(r.data) as BoardOrder).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }
  table(id: string) { return this.store.find<BoardTable>("tables", id); }
  board(): Board {
    return { epoch: this.store.meta("epoch")!, seq: this.store.seq, orders: this.openOrders(), tables: this.store.list<BoardTable>("tables").sort((a, b) => a.zone.localeCompare(b.zone) || a.number.localeCompare(b.number, undefined, { numeric: true })), requests: this.store.list<BoardRequest>("requests") };
  }

  /** What one device may see: its own tables and stations, and money only for those who work with it. */
  view(caller: Caller, board: Board): Board {
    const tables = new Map(board.tables.map((t) => [t.id, t]));
    const sees = (tableId: string | null) => maySeeTable(caller.person, tableId ? tables.get(tableId) : undefined);
    return { ...board, orders: board.orders.flatMap((o) => this.orderFor(caller, o, sees) ?? []), tables: board.tables.filter((t) => sees(t.id)), requests: board.requests.filter((r) => sees(r.tableId)) };
  }
  orderFor(caller: Caller, order: BoardOrder, sees = (tableId: string | null) => maySeeTable(caller.person, tableId ? this.table(tableId) ?? undefined : undefined)): BoardOrder | null {
    if (!can(caller.access, "orders.view", "kitchen.view", "payments.process", "orders.create") || !sees(order.tableId)) return null;
    const stations = cookStations(caller.access);
    if (stations && !order.items.some((i) => isForStation(i, stations))) return null;
    const money = can(caller.access, "payments.process", "orders.create", "orders.approve", "orders.serve");
    return { ...order, items: stations ? order.items.filter((i) => isForStation(i, stations)) : order.items, ...(money ? {} : { total: 0, cloudPaid: 0, localPaid: 0, guestName: null }) };
  }

  saleStates(ids: string[]): SaleState[] { return ids.flatMap((id) => { const row = this.store.get<SaleRow>("SELECT * FROM sales WHERE id = ?", id); return row ? [JSON.parse(row.state) as SaleState] : []; }); }

  counts(): Pick<CloudLink, "pending" | "review" | "cash"> {
    const row = this.store.get<{ pending: number; review: number }>("SELECT COALESCE(SUM(status = 'PENDING'), 0) AS pending, COALESCE(SUM(status = 'REVIEW'), 0) AS review FROM operations")!;
    const cash = this.store.get<{ cash: number }>("SELECT COALESCE(SUM(cash), 0) AS cash FROM sales WHERE status NOT IN ('SYNCED', 'DISCARDED')")!;
    return { pending: row.pending, review: row.review, cash: fromMinor(cash.cash) };
  }

  /** What the cloud last counted, less what was sold here and is not in that count yet. Once it is, it is no longer subtracted. */
  stock(): StockLevel[] {
    const used = new Map<string, number>();
    for (const row of this.store.all<{ data: string }>("SELECT data FROM operations WHERE kind = 'sale' AND status IN ('PENDING', 'REVIEW')")) {
      const entry = readEntry(row);
      if (entry?.kind !== "sale") continue;
      const { sale } = entry.operation;
      if (sale.draft) for (const [id, quantity] of this.needOf(sale.draft.items)) used.set(id, (used.get(id) ?? 0) + quantity);
    }
    return (this.store.json<StockLevel[]>("stock") ?? []).map((s) => ({ ...s, available: Math.round((s.available - (used.get(s.id) ?? 0)) * 1000) / 1000 }));
  }
  private needOf(items: NonNullable<OfflineSaleInput["sale"]["draft"]>["items"]) {
    const { setup } = this;
    const need = new Map<string, number>();
    if (!setup) return need;
    for (const item of items) {
      const dish = setup.till.dishes.find((d) => d.id === item.menuItemId);
      const part = requirementFor({ ...item, variantName: dish?.variants.find((v) => v.id === item.variantId)?.name, modifierNames: dish?.modifiers.filter((m) => item.modifierIds.includes(m.id)).map((m) => m.name) ?? [] }, setup.recipes, setup.combos);
      for (const [id, quantity] of part) need.set(id, (need.get(id) ?? 0) + quantity);
    }
    return need;
  }
  /** The till's menu, with dishes switched off that the ingredients left here cannot make. */
  till() {
    const { setup } = this;
    if (!setup) return null;
    const left = new Map(this.stock().map((s) => [s.id, s.available]));
    return { ...setup.till, dishes: setup.till.dishes.map((d) => {
      const possible = servings(requirementFor({ menuItemId: d.id, quantity: 1, modifierNames: [] }, setup.recipes, setup.combos), left);
      return possible && possible.count < 1 ? { ...d, isAvailable: false } : d;
    }) };
  }

  // Writing. Events go out only after the transaction that holds them is on the disk.

  private outbox: HubEvent[] = [];
  change<T>(work: () => T): T {
    const started = this.outbox.length;
    try {
      const result = this.store.tx(work);
      const events = this.outbox.splice(started);
      for (const event of events) this.emit("event", event);
      return result;
    } catch (error) {
      this.outbox.length = started;
      throw error;
    }
  }
  /** Carries out an action once. Asked again with the same id, it gives the first answer. */
  private oncePer<T extends object>(op: string, work: () => T): T {
    const known = this.store.get<{ data: string }>("SELECT data FROM answers WHERE id = ?", op);
    if (known) return JSON.parse(known.data) as T;
    return this.change(() => { const result = work(); this.store.run("INSERT INTO answers VALUES (?, ?, ?)", op, this.now(), JSON.stringify(result)); return result; });
  }
  announce(type: HubEventType, by: { byName: string; deviceId: string | null }, rest: Partial<HubEvent> = {}) { this.outbox.push(this.store.event({ type, at: this.iso(), ...by, ...rest })); }

  saveOrder(order: BoardOrder): BoardOrder {
    const next = { ...order, version: order.version + 1 };
    this.store.run("INSERT INTO orders VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET cloud_id = ?2, is_open = ?3, updated_at = ?4, data = ?5", next.id, next.cloudId, isOpen(next) ? 1 : 0, this.now(), JSON.stringify(next));
    return next;
  }
  saveTable(table: BoardTable): BoardTable { const next = { ...table, version: table.version + 1 }; this.store.put("tables", next); return next; }

  private queue(subject: string, operation: StoredOperation) {
    this.store.run("INSERT INTO operations (id, kind, subject, status, created_at, data) VALUES (?, ?, ?, 'PENDING', ?, ?)", operation.id, operation.kind, subject, this.now(), JSON.stringify(operation));
    queueMicrotask(() => this.emit("operation"));
  }
  private signature(caller: Caller) {
    return { userId: caller.person?.id ?? null, name: caller.person?.name ?? caller.device.name, deviceId: caller.device.id, role: caller.device.role, stationIds: caller.access.stationIds };
  }
  private by = (caller: Caller) => ({ byName: caller.person?.name ?? caller.device.name, deviceId: caller.device.id });
  isWaiting(subject: string) { return !!this.store.get("SELECT 1 FROM operations WHERE subject = ? AND status IN ('PENDING', 'REVIEW') LIMIT 1", subject); }

  // Sales

  sell(caller: Caller, input: RequestData<"sell"> & { sale: LocalSale }): SaleState {
    const { sale } = input;
    const known = this.saleStates([sale.id])[0];
    if (known) return known;
    const online = this.order(orderIdFor("pos", sale.restaurantId, sale.id));
    if (online && this.orderFor(caller, online)) return { id: sale.id, status: "SYNCED", acceptedAt: this.iso(), orderIds: [online.cloudId!], orderNumber: online.orderNumber, syncedAt: this.iso(), problem: null, warnings: [] };
    const { person, access } = caller;
    const { setup } = this;
    if (!setup) throw new Problem("NOT_READY", "The Local Hub has no menu yet. It needs the internet once.");
    if (!person) throw new Problem("NO_PERSON", "Nobody is signed in on this device, so it cannot sell.");
    if (sale.restaurantId !== setup.till.restaurant.id) throw new Problem("OTHER_RESTAURANT", "This sale belongs to another restaurant.");
    if (sale.userId !== person.id) throw new Problem("OTHER_PERSON", "This sale was taken by someone else.");
    const { draft, tenders } = sale.sale;
    if (draft && !can(access, "orders.create")) throw new Problem("FORBIDDEN", "Your role cannot take orders.");
    if (tenders.length && !can(access, "payments.process")) throw new Problem("FORBIDDEN", "Your role cannot take payments.");
    if (!draft && !tenders.length) throw new Problem("EMPTY", "There is nothing to record.");

    const at = this.now();
    // A device with a wrong clock is corrected by the age it gives the sale itself.
    const takenAt = new Date(at - Math.min(Math.max(0, Date.parse(input.sentAt) - Date.parse(sale.takenAt)), 30 * 86_400_000));
    const operation = { ...syncBody(sale, sale.sale.orderIds, new Date(at)).operation, takenAt: takenAt.toISOString() };

    return this.change(() => {
      if (this.store.get("SELECT 1 FROM sales WHERE local_reference = ?", sale.localReference)) throw new Problem("REFERENCE_TAKEN", "Another device already uses this number.");
      const by = this.by(caller);
      const orders: BoardOrder[] = [];
      const tables: BoardTable[] = [];
      if (draft) orders.push(this.newOrder(caller, sale, takenAt, input, tables));
      const made = orders[0];
      const collected = sumMoney(tenders.map((t) => t.amount));
      const bills = [...(made ? [made] : []), ...[...new Set([...sale.sale.orderIds, ...(sale.dependsOn ? [sale.dependsOn] : [])])].map((id) => this.bill(caller, id))];
      if (bills.filter((b) => b.id !== made?.id && !b.cloudId).length > 1) throw new Problem("PAY_ONE_BY_ONE", "Several of these orders are not online yet. Take the cash for one order at a time.");
      if (collected) orders.splice(0, orders.length, ...this.collect(bills, collected, tables));
      const warnings = draft ? this.shortages(draft.items) : [];
      const state: SaleState = { id: sale.id, status: "ACCEPTED", acceptedAt: new Date(at).toISOString(), orderIds: made ? [made.id] : bills.map((b) => b.id), orderNumber: null, syncedAt: null, problem: null, warnings };
      this.store.run("INSERT INTO sales VALUES (?, ?, ?, ?, 'ACCEPTED', ?, ?)", sale.id, sale.localReference, made?.id ?? null, toMinor(sale.cash), at, JSON.stringify(state));
      // An order the cloud does not know yet is named by the sale that made it.
      const parent = bills.find((b) => b.id !== made?.id && !b.cloudId)?.id ?? null;
      const orderIds = bills.filter((b) => b.id !== made?.id).flatMap((b) => b.cloudId ?? []);
      this.queue(made?.id ?? bills[0].id, { id: sale.id, kind: "sale", at: takenAt.toISOString(), by: this.signature(caller), dependsOn: parent, operation: { ...operation, sale: { ...operation.sale, orderIds } } });
      this.announce(made ? "order.created" : "cash.recorded", by, { orders, tables });
      if (made && collected) this.announce("cash.recorded", by, { orders });
      if (made && made.status === "APPROVED") queueMicrotask(() => this.emit("order", made));
      return state;
    });
  }

  private newOrder(caller: Caller, sale: LocalSale, takenAt: Date, input: RequestData<"sell">, tables: BoardTable[]): BoardOrder {
    const draft = sale.sale.draft!;
    const setup = this.setup!;
    const seat = draft.orderType === "DINE_IN" ? this.table(draft.tableId ?? "") : null;
    if (draft.orderType === "DINE_IN") {
      if (!seat || !maySeeTable(caller.person, seat)) throw new Problem("TABLE_NOT_FOUND", "Table not found, or it is not one of yours.");
      const before = this.openOrders().filter((o) => o.tableId === seat.id);
      const last = before.at(-1);
      const changed = typeof input.tableVersion === "number" && input.tableVersion < seat.version;
      const justTaken = changed && seat.status === "OCCUPIED" && !input.sameParty && (!last || (last.takenBy !== caller.person!.name && this.now() - Date.parse(last.createdAt) < SAME_MOMENT_MS));
      if (justTaken) throw new Problem("TABLE_TAKEN", `Table ${seat.number} was just given to other guests${last?.takenBy ? ` by ${last.takenBy}` : ""}. Add this order to the same bill only if it is the same party.`, { table: seat.number });
      tables.push(this.saveTable({ ...seat, status: "OCCUPIED", openedAt: seat.openedAt ?? takenAt.toISOString() }));
    }
    const handedOver = sale.sale.handOver && draft.orderType === "TAKEAWAY";
    return this.saveOrder({
      id: sale.id, cloudId: null, orderNumber: null, localReference: sale.localReference, orderType: draft.orderType, tableId: seat?.id ?? null, tableNumber: seat?.number ?? null, guestName: draft.guestName || sale.slip.customer, notes: draft.notes || null,
      status: handedOver ? "SERVED" : "APPROVED", createdAt: takenAt.toISOString(), readyAt: null, servedAt: handedOver ? takenAt.toISOString() : null, total: sale.total, cloudPaid: 0, localPaid: 0, awaitingReview: false, fromGuest: false, takenBy: caller.person!.name, received: {}, sync: "PENDING", version: 0,
      items: draft.items.map((item, index): BoardItem => ({
        id: `${sale.id}:${index}`, name: sale.slip.items[index]?.name ?? sale.sold.lines[index].name, options: sale.slip.items[index]?.options ?? "", notes: item.notes?.trim() || null, quantity: item.quantity,
        stationId: item.menuItemId ? setup.stationOf[item.menuItemId] ?? null : null, status: handedOver ? "SERVED" : "PENDING", startedAt: null, readyAt: null,
      })),
    });
  }

  private bill(caller: Caller, id: string) {
    const order = this.order(id);
    if (!order || !this.orderFor(caller, order)) throw new Problem("ORDER_NOT_FOUND", "The Local Hub does not know this order.");
    if (order.status === "CANCELLED") throw new Problem("CANCELLED", `${labelOf(order)} was cancelled.`);
    if (order.status === "PENDING_APPROVAL") throw new Problem("NOT_APPROVED", `${labelOf(order)} must be approved before it can be paid.`);
    if (order.awaitingReview) throw new Problem("AWAITING_REVIEW", `A guest payment for ${labelOf(order)} waits for review online.`);
    return order;
  }

  /** Sets cash against bills, oldest first. Never more than is owed, so a second cashier cannot collect the same money. */
  private collect(bills: BoardOrder[], amount: number, tables: BoardTable[]) {
    const owed = sumMoney(bills.map(balanceOf));
    if (!owed) throw new Problem("ALREADY_PAID", "This bill is already paid.", { due: 0 });
    if (toMinor(amount) > toMinor(owed)) throw new Problem("BILL_CHANGED", `Only ${owed} is still owed. Somebody else may have taken a payment.`, { due: owed });
    let left = toMinor(amount);
    return [...bills].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((bill) => {
      const used = Math.min(left, toMinor(balanceOf(bill)));
      left -= used;
      const paid = { ...bill, localPaid: fromMinor(toMinor(bill.localPaid) + used), sync: "PENDING" as const };
      const order = this.saveOrder({ ...paid, status: paid.status === "SERVED" && balanceOf(paid) === 0 ? "COMPLETED" : paid.status });
      if (order.status === "COMPLETED") this.release(order, tables);
      return order;
    });
  }

  private release(order: BoardOrder, tables: BoardTable[]) {
    const table = order.tableId ? this.table(order.tableId) : null;
    if (!table || table.status !== "OCCUPIED") return;
    const rest = this.openOrders().filter((o) => o.tableId === table.id);
    const next = tableAfter([...rest, order]);
    if (next) tables.push(this.saveTable({ ...table, status: next, openedAt: null, guests: null }));
  }

  private shortages(items: NonNullable<OfflineSaleInput["sale"]["draft"]>["items"]) {
    const stock = new Map(this.stock().map((s) => [s.id, s]));
    return [...this.needOf(items)].flatMap(([id, quantity]) => {
      const level = stock.get(id);
      if (!level) return [];
      const left = level.available - quantity;
      return left < 0 ? [`${level.name} may have run out. Check before you promise this dish.`] : left < level.minimum ? [`${level.name} is running low.`] : [];
    });
  }

  // Kitchen and dining room

  /** What devices may forget: a step is safe once the cloud has it, or when it changed nothing. */
  stepStates(ids: string[]) {
    return ids.flatMap((id) => {
      const row = this.store.get<{ status: string }>("SELECT status FROM operations WHERE id = ?", id);
      if (row) return [{ id, isOnline: row.status !== "PENDING" }];
      return this.store.get("SELECT 1 FROM answers WHERE id = ?", id) ? [{ id, isOnline: true }] : [];
    });
  }

  move(caller: Caller, { op, orderId, status, reason, at: given }: RequestData<"order.move">): { order: BoardOrder } {
    return this.oncePer(op, () => {
      const order = this.order(orderId);
      if (!order || !this.orderFor(caller, order)) throw new Problem("ORDER_NOT_FOUND", "The Local Hub does not know this order.");
      if (order.orderType === "DELIVERY" && ["SERVED", "COMPLETED"].includes(status)) throw new Problem("DELIVERY", "A rider finishes deliveries in the delivery screen, which needs the internet.");
      const at = given ? new Date(Math.min(this.now(), Math.max(Date.parse(given), Date.parse(order.createdAt)))).toISOString() : this.iso();
      const { order: moved, partly } = allowed(moveOrder(order, status, caller.access, at));
      if (moved === order) return { order };
      const tables: BoardTable[] = [];
      const saved = this.saveOrder({ ...moved, sync: moved.sync === "REVIEW" ? "REVIEW" : "PENDING" });
      if (!isOpen(saved)) this.release(saved, tables);
      this.queue(order.id, { id: op, kind: "order", at, by: this.signature(caller), order: order.cloudId ? { orderId: order.cloudId } : { saleId: order.id }, status, reason });
      this.announce(partly ? "order.part_ready" : order.status === "PENDING_APPROVAL" && status === "CANCELLED" ? "order.rejected" : MOVE_EVENT[status], this.by(caller), { orders: [saved], tables });
      if (saved.status === "COMPLETED" && status === "SERVED") this.announce("order.completed", this.by(caller), { orders: [saved] });
      if (status === "APPROVED") queueMicrotask(() => this.emit("order", saved));
      return { order: saved };
    });
  }

  /** The kitchen's screen says that the tickets are on it. Only then may anybody claim that the kitchen has them. */
  received(caller: Caller, orderIds: string[]) {
    if (!can(caller.access, "kitchen.view") || caller.device.type !== "KITCHEN") return { ok: true as const };
    const keys = cookStations(caller.access) ?? ["ALL"];
    this.change(() => {
      const changed = orderIds.flatMap((id) => {
        const order = this.order(id);
        if (!order || !isOpen(order) || keys.every((k) => order.received[k])) return [];
        return [this.saveOrder({ ...order, received: { ...order.received, ...Object.fromEntries(keys.filter((k) => !order.received[k]).map((k) => [k, this.iso()])) } })];
      });
      if (changed.length) this.announce("order.received", this.by(caller), { orders: changed });
    });
    return { ok: true as const };
  }

  setTable(caller: Caller, { op, tableId, status, version }: RequestData<"table.set">) {
    return this.oncePer(op, () => {
      const table = this.table(tableId);
      if (!table || !maySeeTable(caller.person, table)) throw new Problem("TABLE_NOT_FOUND", "Table not found, or it is not one of yours.");
      if (!canSetTableStatus(caller.access, table.status, status as TableStatus)) throw new Problem("FORBIDDEN", "Your role cannot make this change.");
      if (table.status === status) {
        // Two people seating different guests at the same table must not both be told that it worked.
        if (status === "OCCUPIED" && typeof version === "number" && version < table.version) throw new Problem("TABLE_TAKEN", `Table ${table.number} was just taken by someone else.`, { table: table.number });
        return { ok: true as const };
      }
      const problem = tableProblem(table, status as TableStatus, this.openOrders().filter((o) => o.tableId === tableId).length);
      if (problem) throw new Problem(problem.code, problem.message);
      const saved = this.saveTable({ ...table, status: status as TableStatus, openedAt: status === "OCCUPIED" ? this.iso() : null, guests: status === "OCCUPIED" ? table.guests : null });
      this.queue(`table:${tableId}`, { id: op, kind: "table", at: this.iso(), by: this.signature(caller), tableId, status });
      this.announce("table.changed", this.by(caller), { tables: [saved] });
      return { ok: true as const };
    });
  }

  createRequest(caller: Caller, { op, tableId, kind, message }: RequestData<"request.create">) {
    return this.oncePer(op, () => {
      const table = this.table(tableId);
      if (!table || !maySeeTable(caller.person, table)) throw new Problem("TABLE_NOT_FOUND", "Table not found, or it is not one of yours.");
      const same = this.store.list<BoardRequest>("requests").find((r) => r.tableId === tableId && r.kind === kind && kind !== "OTHER");
      if (same) return { requestId: same.id };
      const request: BoardRequest = { id: op, tableId, kind: kind as RequestKind, stage: "REQUESTED", message: message || (REQUEST_KIND_META[kind as RequestKind].type === "OTHER" ? REQUEST_KIND_META[kind as RequestKind].label : null), createdAt: this.iso(), byName: this.by(caller).byName };
      this.store.put("requests", request);
      this.queue(`request:${op}`, { id: op, kind: "request", at: this.iso(), by: this.signature(caller), tableId, requestKind: kind, message: request.message ?? "" });
      this.announce("request.created", this.by(caller), { request });
      return { requestId: op };
    });
  }

  moveRequest(caller: Caller, { op, requestId, stage }: RequestData<"request.move">) {
    return this.oncePer(op, () => {
      const request = this.store.find<BoardRequest>("requests", requestId);
      if (!request) return { ok: true as const };
      if (!can(caller.access, "orders.serve", "reservations.view", "tables.view")) throw new Problem("FORBIDDEN", "Your role cannot answer requests.");
      if (!canMoveRequest(request.stage, stage as RequestStage)) throw new Problem("ALREADY_MOVED", "Someone else already answered this.");
      const moved = { ...request, stage: stage as RequestStage };
      if (stage === "COMPLETED" || stage === "CANCELLED") this.store.remove("requests", requestId);
      else this.store.put("requests", moved);
      this.queue(`request:${requestId}`, { id: op, kind: "request.move", at: this.iso(), by: this.signature(caller), requestId, stage });
      this.announce("request.moved", this.by(caller), { request: moved });
      return { ok: true as const };
    });
  }

  newId = () => randomUUID();
}
