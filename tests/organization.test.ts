import assert from "node:assert/strict";
import { test } from "node:test";
import { covers, holidayOn, readChoice, suggestCode, writeChoice } from "../lib/organization/branch";
import { consolidate } from "../lib/organization/consolidate";
import { papersOf, transferPaper, type PaperTransfer } from "../lib/organization/documents";
import { fundsSteps } from "../lib/organization/funds";
import { healthOf, type Signals } from "../lib/organization/health";
import { contribution, EMPTY_PARTS, addParts, MEASURES, rank } from "../lib/organization/measures";
import { mergeDish, newPrice, type DishValues } from "../lib/organization/menu";
import { daysPerBranch, homeDays, payrollShares, splitAmount } from "../lib/organization/payroll";
import { branchPermissions, orgPermissions, orgRole, ORG_ROLE_KEYS } from "../lib/organization/roles";
import { branchHours, daysOpen, recommend, waitMinutes } from "../lib/organization/routing";
import { parseOrganizationSettings, stateOf, touchedSettings } from "../lib/organization/settings";
import { groupStock, stockState, suggestTransfers, type StockLine } from "../lib/organization/stock";
import { lotsBetween, mayStep, statusAfterReceipt, valueOfPart } from "../lib/organization/transfers";

test("a grant reaches only its own organization, region and branches", () => {
  const branch = { restaurantId: "a", organizationId: "o", region: "Punjab" };
  const grant = { organizationId: "o", scope: "ALL", branchIds: [], region: null };
  assert.ok(covers(grant, branch));
  assert.ok(!covers({ ...grant, organizationId: "other" }, branch), "another organization, whatever the scope");
  assert.ok(covers({ ...grant, scope: "REGION", region: " punjab " }, branch));
  assert.ok(!covers({ ...grant, scope: "REGION", region: null }, { ...branch, region: null }), "no region matches no region");
  assert.ok(!covers({ ...grant, scope: "BRANCHES", branchIds: ["b"] }, branch));
});

test("the chosen branch belongs to one person, and codes stay unique", () => {
  assert.equal(readChoice(writeChoice("u1", "b1"), "u1"), "b1");
  assert.equal(readChoice(writeChoice("u1", "b1"), "u2"), null);
  assert.equal(suggestCode("Lahore", []), "LHR-01");
  assert.equal(suggestCode("Lahore", ["LHR-01"]), "LHR-02");
  assert.equal(holidayOn([{ date: "2027-03-20", name: "Eid" }], new Date("2027-03-19T20:00:00Z"), "Asia/Karachi"), "Eid", "the day is the branch's own day");
});

test("fifteen roles exist, an auditor only reads and only owners restore backups", () => {
  assert.equal(ORG_ROLE_KEYS.length, 15);
  const auditor = orgRole("AUDITOR")!;
  assert.ok(auditor.readOnly);
  assert.ok(!Object.keys(branchPermissions(auditor)).some((key) => /manage|approve|refund|pay$|post/.test(key)));
  assert.ok(!orgPermissions(orgRole("HEAD_OFFICE_ADMIN")!, {}).includes("org.backup"));
  assert.ok(orgPermissions(orgRole("CASHIER")!, { "org.view": true }).includes("org.view"));
  assert.ok(!orgPermissions(orgRole("ACCOUNTANT")!, { "funds.approve": false }).includes("funds.approve"));
});

const dish = (values: Partial<DishValues> = {}) => ({ name: "Karahi", basePrice: 1000, description: "Hot", station: "GRILL", ...values }) as DishValues;
test("publishing keeps what a branch changed itself, unless head office replaces it", () => {
  const published = dish(), own = dish({ basePrice: 1200 }), next = dish({ basePrice: 1100, description: "Very hot", station: "OVEN" });
  const keep = mergeDish(next, own, published, { mode: "KEEP", stations: new Set(["GRILL"]) });
  assert.deepEqual(keep.next, { description: "Very hot" }, "own price stays and a station the branch lacks is not forced");
  assert.deepEqual(keep.kept, ["basePrice"]);
  assert.equal(mergeDish(next, own, published, { mode: "REPLACE", stations: new Set(["GRILL"]) }).next.basePrice, 1100);
  assert.equal(newPrice(995, { mode: "PERCENT", value: 10, rounding: 10 }), 1090);
  assert.equal(newPrice(50, { mode: "AMOUNT", value: -50, rounding: 1 }), null, "never free by accident");
});

test("transfer steps need the right state, side and permission", () => {
  const all = ["transfers.request", "transfers.approve", "transfers.dispatch", "transfers.receive"] as const;
  assert.ok(mayStep("approve", "REQUESTED", { from: all, to: [] }));
  assert.ok(!mayStep("approve", "REQUESTED", { from: [], to: all }), "the receiving branch cannot give itself stock");
  assert.ok(!mayStep("receive", "REQUESTED", { from: all, to: all }));
  const line = { dispatched: 10, received: 10, damaged: 0, missing: 0, returned: 0, unitCost: 3.333 };
  assert.equal(statusAfterReceipt([line]), "RECEIVED");
  assert.equal(statusAfterReceipt([{ ...line, received: 6 }]), "PARTIALLY_RECEIVED");
  assert.equal(statusAfterReceipt([{ ...line, received: 6, missing: 4 }]), "DISPUTED");
  const parts = [3, 3, 4].reduce((state, q) => ({ at: state.at + q, sum: state.sum + valueOfPart(3.333, state.at, q) }), { at: 0, sum: 0 });
  assert.equal(Math.round(parts.sum * 100) / 100, 33.33, "parts are worth exactly what was sent");
  const lots = [{ batchNumber: "A", expiresAt: null, manufacturedAt: null, quantity: 4 }, { batchNumber: "B", expiresAt: null, manufacturedAt: null, quantity: 6 }];
  assert.deepEqual(lotsBetween(lots, 3, 4).map((l) => [l.batchNumber, l.quantity]), [["A", 1], ["B", 3]]);
});

const paper: PaperTransfer = {
  number: "TRF-1", status: "DISPUTED", from: { name: "Store", code: "WH-01" }, to: { name: "Lahore", code: "LHR-01" }, reason: "<script>alert(1)</script>", notes: null, driver: null, vehicle: null, neededBy: null, expectedAt: null,
  items: [{ name: "Rice", sku: null, unit: "g", requested: 10, approved: 10, dispatched: 10, received: 7, damaged: 3, missing: 0, returned: 0, unitCost: 1, note: null }, { name: "Salt", sku: null, unit: "g", requested: 5, approved: 0, dispatched: 0, received: 0, damaged: 0, missing: 0, returned: 0, unitCost: 1, note: null }],
  events: [{ action: "dispatch", by: "Ali", at: "2027-01-02T10:00:00Z", note: null }], createdAt: "2027-01-02T09:00:00Z",
} as unknown as PaperTransfer;
test("transfer papers show only what is known and never run text as code", () => {
  const about = { organization: "Demo", currency: "PKR", timezone: "Asia/Karachi" };
  assert.deepEqual(papersOf(paper), ["request", "dispatch", "receipt", "difference"]);
  const html = transferPaper("difference", paper, about);
  assert.ok(!html.includes("<script>") && html.includes("Rice") && !html.includes("Salt"));
  assert.ok(transferPaper("dispatch", paper, about).includes("2 Jan 2027, 15:00"), "times are the organization's own");
  assert.deepEqual(papersOf({ ...paper, items: [paper.items[1]] }), ["request"]);
});

const stock = (branchId: string, onHand: number, extra: Partial<StockLine> = {}): StockLine => ({ id: `${branchId}-${extra.name ?? "Rice"}`, branchId, name: "Rice", sku: null, unit: "g", onHand, expired: 0, nearExpiry: 0, reserved: 0, value: 0, unitCost: 1, minimum: 10, reorder: 20, maximum: 0, dailyUsage: 0, lastUsed: null, ...extra });
test("stock is suggested from a place that keeps enough, and expired or reserved goods do not count", () => {
  assert.equal(stockState(stock("a", 30, { expired: 30 })), "OUT");
  assert.equal(stockState(stock("a", 30, { reserved: 15 })), "LOW");
  const groups = groupStock([stock("a", 0), stock("b", 200), stock("w", 100), stock("c", 50, { unit: "pc" })], []);
  assert.equal(groups.length, 2, "another unit is another article");
  const [help] = suggestTransfers(groups, (id) => id === "w");
  assert.deepEqual([help.fromId, help.toId, help.quantity], ["w", "a", 40]);
  assert.deepEqual(suggestTransfers(groupStock([stock("a", 0), stock("b", 15)], []), () => false), [], "nobody is emptied to help another");
});

test("the suggested branch is open, and the same question gives the same answer", () => {
  const options = [{ id: "near", ok: false, km: 1, minutes: 10, fee: 0 }, { id: "b", ok: true, km: 4, minutes: 30, fee: 50 }, { id: "a", ok: true, km: 9, minutes: 25, fee: 90 }];
  assert.deepEqual([recommend(options, "TIME"), recommend(options, "DISTANCE"), recommend(options, "FEE"), recommend([options[0]], "TIME")], ["a", "b", "b", null]);
  assert.equal(waitMinutes(30, { waiting: 5, riders: 2, freeRiders: 0 }, true), 55);
  assert.deepEqual(daysOpen("Fri - Mon"), [5, 6, 0, 1]);
  assert.equal(branchHours({ openingTime: null, closingTime: null, openingDays: null }), null);
});

test("wages split by days worked add up to the last paisa", () => {
  assert.deepEqual(splitAmount(100, [{ branchId: "a", weight: 1 }, { branchId: "b", weight: 1 }, { branchId: "c", weight: 1 }]).map((s) => s.amount), [33.34, 33.33, 33.33]);
  assert.deepEqual(daysPerBranch([{ day: "1", branchId: "a", minutes: 120 }, { day: "1", branchId: "b", minutes: 360 }, { day: "2", branchId: "b", minutes: 60 }]), [{ branchId: "a", weight: 0.25 }, { branchId: "b", weight: 1.75 }]);
  assert.deepEqual(homeDays(["01", "02", "03"], "b", [{ at: "03", fromId: "a", toId: "b" }]), [{ branchId: "a", weight: 2 }, { branchId: "b", weight: 1 }]);
  assert.deepEqual(payrollShares(900, [], ["01", "02", "03"], "b", []), [{ branchId: "b", amount: 900 }]);
});

test("averages weigh every order the same, and a branch without figures has no place", () => {
  const big = { ...EMPTY_PARTS, orders: 1000, net: 1_000_000, reviews: 10, stars: 40 }, small = { ...EMPTY_PARTS, orders: 10, net: 50_000 };
  assert.equal(MEASURES.average.of(addParts([big, small])), 1039.6, "not the average of 1,000 and 5,000");
  assert.deepEqual(rank([{ id: "s", parts: small }, { id: "b", parts: big }], "rating").map((r) => [r.id, r.place]), [["b", 1], ["s", null]]);
  assert.equal(contribution(50, [100, -20]), null);
});

test("what branches owe each other cancels out, and the rest is on the way", () => {
  const book = (debit: number, credit: number) => [{ code: "1250", name: "Between", type: "ASSET" as const, isCash: false, debit, credit }];
  const { between, remaining, eliminated } = consolidate([{ branchId: "w", balances: book(100, 0) }, { branchId: "a", balances: book(0, 70) }]);
  assert.deepEqual([between.map((b) => b.amount), remaining, eliminated], [[100, -70], 30, 70]);
});

test("money between branches is approved by head office and confirmed by the receiver", () => {
  assert.deepEqual(fundsSteps({ status: "REQUESTED", from: ["funds.request"], to: [] }), ["cancel"]);
  assert.deepEqual(fundsSteps({ status: "REQUESTED", from: ["funds.approve"], to: [] }), ["approve", "reject"]);
  assert.deepEqual(fundsSteps({ status: "SENT", from: ["funds.approve"], to: [] }), []);
});

test("a silent branch is unknown, never online and never called closed", () => {
  const now = new Date("2027-01-02T12:00:00Z"), limits = { quietMinutes: 30, waitingOperations: 20 };
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const hub = { lastSeenAt: ago(1), resting: false, pending: 0, review: 0, devicesOnline: 2, kitchensOnline: 1, databaseOk: true };
  const state = (change: Partial<Signals>) => healthOf({ operating: "ACTIVE", lastContactAt: null, hub: null, conflicts: 0, ...change }, limits, now);
  assert.equal(state({ lastContactAt: ago(5) }).state, "ONLINE");
  assert.deepEqual([state({ lastContactAt: ago(90) }).state, state({ lastContactAt: ago(90) }).stale], ["UNKNOWN", true]);
  assert.equal(state({ hub }).state, "LOCAL");
  assert.equal(state({ hub: { ...hub, pending: 3 } }).state, "PENDING");
  assert.equal(state({ hub: { ...hub, databaseOk: false } }).state, "ACTION");
  assert.equal(state({ conflicts: 2, lastContactAt: ago(1) }).state, "ACTION");
  assert.equal(state({ hub: { ...hub, lastSeenAt: ago(60) } }).state, "UNKNOWN");
});

test("shared settings say where a value comes from, and damaged settings fall back to safe ones", () => {
  const settings = parseOrganizationSettings({ modes: { tax: "nonsense" }, customers: { shared: "yes" }, loyalty: 4 });
  assert.equal(settings.customers.shared, false);
  assert.equal(settings.loyalty.scope, "BRANCH");
  const rules = parseOrganizationSettings({ modes: { tax: "LOCKED", hours: "SHARED" } });
  assert.deepEqual([stateOf("tax", rules, ["tax"]), stateOf("hours", rules, []), stateOf("hours", rules, ["hours"]), stateOf("guests", rules, [])], ["LOCKED", "INHERITED", "OVERRIDDEN", "FREE"]);
  assert.deepEqual(touchedSettings({ taxRate: 5 }, { taxRate: 6 }), ["tax"]);
  assert.deepEqual(touchedSettings({ taxRate: 5 }, { taxRate: "5" }), [], "the same value is no change");
});
