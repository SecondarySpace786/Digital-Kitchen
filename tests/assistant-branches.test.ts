import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ask } from "../lib/ai/ask";
import type { Place } from "../lib/ai/branches";
import { understand } from "../lib/ai/understand";

const places: Place[] = [
  { id: "g", name: "Gujrat Main", city: "Gujrat" }, { id: "l", name: "Lahore DHA", city: "Lahore" },
  { id: "i", name: "Biryani House Islamabad", city: "Islamabad" }, { id: "w", name: "Central Warehouse", city: "Gujrat" },
];
const now = new Date("2026-03-15T10:00:00Z");
const ask = (question: string, previous?: Ask, known: Place[] = places) => understand(question, { previous, now, timeZone: "Asia/Karachi", places: known });
const short = (a: Ask | null) => a && [a.topic, a.focus, a.rank, a.period?.key, a.branchIds, a.subject];

const CASES: [string, unknown[]][] = [
  ["Which branch generated the highest profit today?", ["branches", "netProfit", "top", "today", undefined, undefined]],
  ["Compare Gujrat and Lahore sales this month", ["branches", "net", undefined, "this_month", ["g", "w", "l"], undefined]],
  ["Which branch has the highest food wastage?", ["branches", "wastage", "top", undefined, undefined, undefined]],
  ["Which branch has the most customer complaints?", ["branches", "complaints", "top", undefined, undefined, undefined]],
  ["Which dish performs best across all branches?", ["branches", "dishes", "top", undefined, undefined, undefined]],
  ["Which branch is running short of chicken?", ["branches", "stock", undefined, undefined, undefined, "chicken"]],
  ["Suggest stock transfers between branches.", ["branches", "transfers", undefined, undefined, undefined, undefined]],
  ["Show branches with increasing expenses.", ["branches", "costs", undefined, undefined, undefined, undefined]],
  ["Which branch has the slowest kitchen?", ["branches", "prepTime", "top", undefined, undefined, undefined]],
  ["How much revenue did all branches generate yesterday?", ["branches", "net", undefined, "yesterday", undefined, undefined]],
  ["Kis branch ka munafa sab se zyada hai?", ["branches", "netProfit", "top", undefined, undefined, undefined]],
  ["کس برانچ کی فروخت سب سے زیادہ ہے", ["branches", "net", "top", undefined, undefined, undefined]],
  ["Which branches are offline?", ["branches", "health", undefined, undefined, undefined, undefined]],
  ["Which branch has the best food cost?", ["branches", "foodCost", "bottom", undefined, undefined, undefined]],
  ["Lahore DHA sales today", ["branches", "net", undefined, "today", ["l"], undefined]],
  ["Islamabad branch table bookings", ["branches", undefined, undefined, undefined, ["i"], undefined]],
];
for (const [question, expected] of CASES) test(question, () => assert.deepEqual(short(ask(question)), expected));

test("somebody with one branch gets the answers of that branch as before", () => {
  for (const question of ["Lahore sales today", "sales today", "Compare today's sales with yesterday"]) assert.notEqual(ask(question, undefined, [places[1]])?.topic, "branches");
});

test("questions that name no branch stay with the open branch", () => {
  assert.equal(ask("sales today")?.topic, "sales");
  assert.equal(ask("biryani sales today")?.topic, "sales", "a dish that is also in a branch name");
  assert.equal(ask("pending orders")?.topic, "liveOrders");
});

test("a follow-up keeps the figure, and changes the branch or the days", () => {
  const first = ask("Compare Gujrat and Lahore profit this month")!;
  assert.deepEqual(short(ask("and Islamabad?", first)), ["branches", "netProfit", undefined, "this_month", ["i"], undefined]);
  assert.deepEqual(short(ask("what about yesterday?", first))!.slice(0, 5), ["branches", "netProfit", undefined, "yesterday", first.branchIds]);
  assert.equal(ask("show this in a chart", first)?.view, "chart");
});
