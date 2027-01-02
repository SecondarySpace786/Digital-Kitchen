import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { summary, type Facts } from "@/features/local-network/status";
import { localAddress, localViewOf, viewsFor } from "@/features/local-network/views";
import { applyEvent, newsBetween } from "@/lib/local-hub/board";
import { diagnose, judge, type Evidence } from "@/lib/local-hub/diagnosis";
import { pair, printable, receiptBytes, ticketBytes, wrap } from "@/lib/local-hub/escpos";
import { invitationLink, readInvitation } from "@/lib/local-hub/invitation";
import type { Board, BoardItem, BoardOrder, BoardTable, CloudLink, Person } from "@/lib/local-hub/model";
import { isOlder } from "@/lib/local-hub/release";
import { accessOf, balanceOf, laneOf, maySeeTable, moveOrder, stationProgress, tableProblem } from "@/lib/local-hub/rules";
import { ticketsOf } from "@/lib/local-hub/tickets";
import { isWithHub, type LocalSale } from "@/lib/offline/records";
import type { SlipData } from "@/lib/pos/receipt";
import { resolveEffectivePermissions } from "@/lib/rbac";

const AT = "2027-01-02T12:00:00.000Z";
const item = (id: string, stationId: string | null, rest: Partial<BoardItem> = {}): BoardItem => ({ id, name: id, options: "", notes: null, quantity: 1, stationId, status: "PENDING", startedAt: null, readyAt: null, ...rest });
const order = (rest: Partial<BoardOrder> = {}): BoardOrder => ({
  id: "o1", cloudId: null, orderNumber: null, localReference: "LOCAL-482731", orderType: "DINE_IN", tableId: "t8", tableNumber: "T-08", guestName: null, notes: null, status: "APPROVED", createdAt: AT, readyAt: null, servedAt: null,
  total: 700, cloudPaid: 0, localPaid: 0, awaitingReview: false, fromGuest: false, takenBy: "Cora", received: {}, sync: "PENDING", items: [item("Burger", "grill"), item("Juice", "bar")], version: 1, ...rest,
});
const table = (rest: Partial<BoardTable> = {}): BoardTable => ({ id: "t8", number: "T-08", name: null, zone: "Main", capacity: 4, posX: 0, posY: 0, rotation: 0, shape: "SQUARE", isPlaced: true, status: "OCCUPIED", waiterId: null, waiterName: null, guests: null, openedAt: null, reservation: null, version: 1, ...rest });
const board = (rest: Partial<Board> = {}) => ({ seq: 5, orders: [], tables: [], requests: [], ...rest }) as unknown as Board;
const person = (role: Person["role"], rest: Partial<Person> = {}): Person => ({ id: `${role}-1`, name: role, role, permissions: resolveEffectivePermissions(role), scope: "ALL_TABLES" as Person["scope"], assignedZone: null, zones: [], stationIds: [], ...rest });
const at = (role: "KITCHEN" | "WAITER" | "OWNER" | "CASHIER", stationIds: string[] = []) => accessOf({ role, stationIds }, null, resolveEffectivePermissions(role));
const moved = (result: ReturnType<typeof moveOrder>) => { assert.ok("order" in result, JSON.stringify(result)); return result; };

describe("kitchen stations", () => {
  test("an order is ready only when every station is", () => {
    const grill = moved(moveOrder(moved(moveOrder(order(), "PREPARING", at("KITCHEN", ["grill"]), AT)).order, "READY", at("KITCHEN", ["grill"]), AT));
    assert.equal(grill.partly, true);
    assert.equal(grill.order.status, "PREPARING");
    assert.deepEqual(stationProgress(grill.order).get("grill"), { total: 1, ready: 1 });
    assert.deepEqual([laneOf(grill.order, ["grill"]), laneOf(grill.order, ["bar"])], ["done", "new"]);
    const all = moved(moveOrder(moved(moveOrder(grill.order, "PREPARING", at("KITCHEN", ["bar"]), AT)).order, "READY", at("KITCHEN", ["bar"]), AT));
    assert.deepEqual([all.partly, all.order.status], [false, "READY"]);
  });
  test("a station cannot touch orders without its dishes", () => assert.equal((moveOrder(order(), "PREPARING", at("KITCHEN", ["sushi"]), AT) as { code: string }).code, "NOT_FOUND"));
  test("the same step twice changes nothing, and steps backwards are refused", () => {
    const ready = order({ status: "READY" });
    assert.equal(moved(moveOrder(ready, "READY", at("KITCHEN"), AT)).order, ready);
    assert.equal((moveOrder(ready, "PREPARING", at("KITCHEN"), AT) as { code: string }).code, "ALREADY_MOVED");
  });
  test("one ticket per station", () => assert.deepEqual(ticketsOf(order(), [{ id: "grill", name: "Grill", code: "G", color: "" }]).map((t) => [t.key, t.station?.name ?? null, t.order.items.length]), [["grill", "Grill", 1], ["bar", null, 1]]));
});

describe("rights on the local network", () => {
  test("a shared screen never handles money or gets the rights of an owner", () => {
    for (const role of ["OWNER", "CASHIER"] as const) {
      const access = at(role);
      assert.equal(access.role, "WAITER");
      assert.equal(access.permissions["payments.process"], false);
      assert.equal(access.permissions["orders.create"], false);
    }
  });
  test("an order with cash in it is not cancelled on the Hub", () => {
    const manager = accessOf({ role: "MANAGER", stationIds: [] }, person("MANAGER"), resolveEffectivePermissions("MANAGER"));
    assert.equal((moveOrder(order({ localPaid: 700 }), "CANCELLED", manager, AT) as { code: string }).code, "PAID");
  });
  test("a waiter sees the own tables and those without a waiter", () => {
    const waiter = person("WAITER", { scope: "ASSIGNED_TABLES", permissions: { ...resolveEffectivePermissions("WAITER"), "tables.assign": false, "tables.manage": false } });
    assert.deepEqual(["WAITER-1", null, "somebody"].map((waiterId) => maySeeTable(waiter, table({ waiterId }))), [true, true, false]);
  });
  test("a table with open orders is not freed", () => {
    assert.equal(tableProblem(table(), "AVAILABLE", 1)?.code, "ORDERS_OPEN");
    assert.equal(tableProblem(table(), "AVAILABLE", 0), null);
    assert.equal(tableProblem(table({ status: "AVAILABLE" }), "AVAILABLE", 0)?.code, "ALREADY_MOVED");
  });
  test("cash taken locally counts for the balance", () => assert.equal(balanceOf(order({ cloudPaid: 200.1, localPaid: 300.2 })), 199.7));
  test("every role gets a screen it can use", () => {
    const views = (role: Person["role"]) => viewsFor({ role, permissions: resolveEffectivePermissions(role) });
    assert.ok(views("KITCHEN").includes("kitchen") && !views("KITCHEN").includes("floor"));
    assert.equal(views("OWNER")[0], "manager");
    assert.ok(!views("WAITER").includes("kitchen"));
  });
});

describe("events", () => {
  test("old ones are ignored, and a gap asks for the whole board", () => {
    const now = board({ orders: [order()] });
    const event = (seq: number, orders: BoardOrder[] = []) => ({ seq, orders }) as Parameters<typeof applyEvent>[1];
    assert.equal(applyEvent(now, event(5)), now);
    assert.equal(applyEvent(now, event(7)), null);
    assert.equal(applyEvent(now, event(6, [order({ status: "READY", version: 2 })]))!.orders[0].status, "READY");
    assert.equal(applyEvent(now, event(6, [order({ status: "READY", version: 0 })]))!.orders[0].status, "APPROVED");
    assert.deepEqual(applyEvent(now, event(6, [order({ status: "COMPLETED", version: 2 })]))!.orders, []);
  });
  test("the news between two boards names the place and tells each thing once", () => {
    const before = board({ orders: [order()] });
    const after = board({ orders: [order({ status: "READY" }), order({ id: "o2", orderType: "TAKEAWAY", tableNumber: null, localReference: "LOCAL-111111" })] });
    assert.deepEqual(newsBetween(before, after).map((n) => [n.kind, n.title]), [["ready", "Table T-08 · LOCAL-482731"], ["ticket", "Takeaway · LOCAL-111111"]]);
    assert.deepEqual(newsBetween(after, after), []);
    assert.equal(newsBetween(before, board())[0].kind, "cancelled");
  });
});

describe("the connection light", () => {
  const cloud = (rest: Partial<CloudLink> = {}) => ({ state: "ONLINE", lastSyncAt: null, pending: 0, review: 0, cash: 0, ...rest }) as CloudLink;
  const light = (rest: Partial<Facts>) => summary({ reach: "ONLINE", mode: "CLOUD", link: { phase: "OFF", cloud: null }, waitingHere: 0, problems: 0, syncing: false, ...rest } as Facts).light;
  test("one colour for each situation", () => {
    assert.equal(light({}), "green");
    assert.equal(light({ mode: "LOCAL", link: { phase: "READY", cloud: cloud({ state: "OFFLINE", pending: 3 }) } }), "blue");
    assert.equal(light({ mode: "DEVICE", reach: "OFFLINE" as Facts["reach"] }), "orange");
    assert.equal(light({ waitingHere: 1 }), "purple");
    assert.equal(light({ link: { phase: "READY", cloud: cloud({ pending: 2 }) } }), "purple");
    assert.equal(light({ mode: "LOCAL", problems: 1 }), "red");
    assert.equal(light({ link: { phase: "READY", cloud: cloud({ state: "REPLACED" }) } }), "red");
  });
});

describe("finding out why the Hub does not answer", () => {
  const ask = (rest: Partial<Evidence>) => diagnose({ permission: "granted", hasNetwork: true, hubOnline: true, probes: [{ address: "192.168.1.9", result: "silent", ms: 5000 }], ...rest });
  test("each cause gets its own answer", () => {
    assert.equal(ask({ probes: [{ address: "192.168.1.9", result: "open", ms: 12 }] }).ok, true);
    assert.equal(ask({ hasNetwork: false }).code, "NO_NETWORK");
    assert.equal(ask({ permission: "denied" }).code, "PERMISSION");
    assert.equal(ask({ probes: [] }).code, "NO_ADDRESS");
    assert.equal(ask({ probes: [{ address: "a", result: judge(false, 40), ms: 40 }] }).code, "NOT_TRUSTED");
    assert.match(ask({ hubOnline: false }).title, /switched off/);
  });
  test("nobody is told to weaken a browser or the firewall", () => {
    const all = [ask({}), ask({ permission: "denied" }), ask({ hubOnline: false }), ask({ probes: [{ address: "a", result: "refused", ms: 1 }] })].flatMap((f) => f.advice).join(" ");
    assert.doesNotMatch(all, /ignore|insecure|chrome:\/\/flags|disable the firewall|(?<!not )switch the firewall off/i);
  });
});

describe("pairing invitation", () => {
  const invitation = { hubId: "2f0c1f0a-5a3e-4b57-9f0e-0c9a5f3f8c11", restaurantId: "r1", name: "Küche – Hub", addresses: ["192.168.1.9"], port: 7443, code: "ABCD-EFGH" };
  test("survives the trip through a QR code, behind the #", () => {
    const link = new URL(invitationLink("https://app.example.com", invitation));
    assert.equal(link.search, "");
    assert.deepEqual(readInvitation(link.hash), invitation);
  });
  test("anything else is ignored, above all addresses outside the restaurant", () => {
    assert.equal(readInvitation("#pair=abc"), null);
    assert.equal(readInvitation(""), null);
    const withAddresses = (...addresses: string[]) => readInvitation(new URL(invitationLink("https://app.example.com", { ...invitation, addresses })).hash);
    for (const address of ["8.8.8.8", "hub.example.com", "local.example.com", "172.32.0.1", "192.168.1.9.example.com"]) assert.equal(withAddresses(address), null, address);
    assert.deepEqual(withAddresses("8.8.8.8", "10.0.0.4", "172.31.0.1", "till.local")?.addresses, ["10.0.0.4", "172.31.0.1", "till.local"]);
  });
});

describe("paper", () => {
  const slip: SlipData = { restaurant: { name: "Café", address: null, phone: null, taxLabel: "GST", taxRegistrationNumber: null, footer: null }, provisional: "LOCAL-482731", receiptNumber: null, orderNumber: "LOCAL-482731", orderType: "DINE_IN", tableNumber: "T-08", date: "02/01/2027", cashier: "Cora", customer: null, currency: "PKR", items: [{ name: "An unusually long name of a dish for narrow paper", quantity: 2, options: "", notes: "", total: 1000 }], subtotal: 1000, tax: 0, serviceCharge: 0, deliveryFee: 0, total: 1000, tip: 0, payments: [{ method: "CASH", amount: 1000 }], cashReceived: 1000, change: 0, balance: 0 } as unknown as SlipData;
  const rows = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1").replace(/\x1b[@]|\x1b[aE][\x00\x01]|\x1d!.|\x1dVB\x00/g, "").split("\n");
  test("no row is wider than the paper", () => {
    for (const [mm, columns] of [[58, 32], [80, 48]] as const) assert.ok(rows(receiptBytes(slip, { width: mm, cut: true })).every((r) => r.length <= columns), `${mm} mm`);
  });
  test("the offline notice and the copy mark are printed in full", () => {
    const text = rows(receiptBytes(slip, { width: 58, cut: false }, true)).join(" ").replace(/\s+/g, " ");
    assert.match(text, /OFFLINE RECEIPT - PENDING CLOUD SYNCHRONIZATION/);
    assert.match(text, /DUPLICATE COPY/);
    assert.match(text, /Reference: LOCAL-482731/);
  });
  test("a kitchen ticket holds the place, the number and the other stations, but no prices", () => {
    const text = rows(ticketBytes(order(), null, { width: 80, cut: true }, { others: ["Bar"], time: "12:00" })).join(" ");
    for (const part of ["Table T-08", "LOCAL-482731", "1 x Burger", "Also cooking: Bar"]) assert.ok(text.includes(part), part);
    assert.ok(!text.includes("700"));
  });
  test("letters that the printer does not know leave no noise, and control codes cannot sneak in", () => {
    assert.equal(printable("Crème “brûlée” – 1"), 'Creme "brulee" - 1');
    assert.equal(printable("a\x1b@b"), "a@b");
    assert.deepEqual(wrap("abcdefghij", 4), ["abcd", "efgh", "ij"]);
    assert.deepEqual(pair("Total", "10", 10), ["Total   10"]);
  });
});

describe("other rules", () => {
  test("a sale has one sender at a time", () => {
    const sale = (hub?: Partial<NonNullable<LocalSale["hub"]>>) => ({ hub: hub && { hubId: "h", state: "ASKING", until: 100, acceptedAt: null, ...hub } }) as Pick<LocalSale, "hub">;
    assert.equal(isWithHub(sale(), 0), false);
    assert.deepEqual([isWithHub(sale({}), 50), isWithHub(sale({}), 150)], [true, false]);
    assert.deepEqual([isWithHub(sale({ state: "ACCEPTED" }), 150), isWithHub(sale({ state: "ACCEPTED" }), 150, true)], [true, false]);
  });
  test("online pages lead to their local counterpart, and pages with forms are left alone", () => {
    assert.deepEqual(["/dashboard/kitchen", "/dashboard/waiter", "/dashboard/floor-map", "/dashboard/pos", "/dashboard/menu"].map(localViewOf), ["kitchen", "waiter", "floor", null, null]);
    assert.equal(localAddress("floor", "/dashboard/floor-map?x=1"), "/offline/local?view=floor&from=%2Fdashboard%2Ffloor-map%3Fx%3D1");
  });
  test("versions are compared as numbers", () => assert.deepEqual([isOlder("1.9.0", "1.10.0"), isOlder("1.0.0", "1.0.0"), isOlder("2.0.0", "1.9.9")], [true, false, false]));
});
