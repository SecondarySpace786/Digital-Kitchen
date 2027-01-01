import test from "node:test";
import assert from "node:assert/strict";
import { commandIn } from "../lib/ai/commands";
import { detectLanguage, normalise } from "../lib/ai/language";
import type { Ask } from "../lib/ai/ask";
import { askSchema } from "../lib/ai/ask";
import { understand } from "../lib/ai/understand";

const now = new Date("2027-01-06T09:00:00Z");
const ask = (question: string, previous?: Ask | null) => understand(question, { previous, now, timeZone: "Asia/Karachi" });
const topic = (question: string) => ask(question)?.topic ?? null;

const EXPECTED: [question: string, topic: string | null, more?: Partial<Ask>][] = [
  ["Aaj kitni sale hui hai?", "sales", { period: { key: "today" }, language: "roman" }], ["Aj ka total profit kitna bana?", "profit", { period: { key: "today" } }], ["Kal kitny orders aye thy?", "orders", { period: { key: "yesterday" } }],
  ["Is month mera kitna kharcha hua?", "expenses", { period: { key: "this_month" } }], ["Sab sy ziada konsi dish sale ho rahi hai?", "dishes", { rank: "top" }], ["Konsa saman khatam hony wala hai?", "lowStock"], ["Aaj kitny waiter duty par hain?", "onDuty", { role: "WAITER" }],
  ["Kal ky muqably mein aj sales kesi hain?", "sales", { period: { key: "today" }, versus: { key: "yesterday" } }], ["Mujhy pichly 7 din ki report dikhao.", "overview", { period: { key: "custom", from: "2026-12-31", to: "2027-01-06" } }], ["Is waqt kitni tables available hain?", "tables", { focus: "AVAILABLE" }],
  ["Kis customer ki complaint pending hai?", "complaints"], ["Kon sa rider delivery par hai?", "riders"], ["Cash aur online payment alag alag batao.", "payments", { methods: ["CASH", "ONLINE"] }], ["Mujhy sirf JazzCash ki payments dikhao.", "payments", { methods: ["JAZZCASH"] }],
  ["آج میری کتنی سیل ہوئی ہے؟", "sales", { period: { key: "today" }, language: "ur" }], ["Which dishes generated the highest profit?", "dishProfit", { rank: "top" }],
  ["کون سا سامان ختم ہونے والا ہے؟", "lowStock"], ["اس مہینے کا منافع کتنا ہے؟", "profit", { period: { key: "this_month" } }], ["کل کی سیل بتاؤ", "sales", { period: { key: "yesterday" } }],
  ["saels todya", "sales", { period: { key: "today" } }], ["proft this munth", "profit", { period: { key: "this_month" } }], ["Sales from 1 December to 15 December", "sales", { period: { key: "custom", from: "2026-12-01", to: "2026-12-15" } }], ["sales by order type last month", "channels"],
  ["kal ki bookings", "bookings", { tomorrow: true }], ["food cost percentage", "costs", { focus: "food" }], ["supplier balances", "supplierBalances"], ["kitchen queue", "kitchen"], ["mera kaam kya hai", "myWork"], ["menu engineering", "engineering"], ["ORD-ACQ7WK", "order", { subject: "ORD-ACQ7WK" }], ["T-01 QR", "links"],
  ["how much chicken is left", "ingredient", { subject: "chicken" }], ["delayed deliveries", "deliveries", { late: true }], ["rider cash", "riders", { focus: "cash" }], ["unpaid bills", "payments", { focus: "unpaid" }], ["morning briefing", "briefing", { focus: "morning" }],
  ["who is 0300 1234567", "lookup", { subject: "0300 1234567" }], ["is all well, our account is PK36SCBL0000001123456702", null],
  ["what is the capital of France", null], ["write a poem", null],
];

for (const [question, wanted, more] of EXPECTED) {
  test(`understands: ${question}`, () => {
    const found = ask(question);
    assert.equal(found?.topic ?? null, wanted);
    if (found && more) for (const [key, value] of Object.entries(more)) assert.deepEqual(found[key as keyof Ask], value, key);
    if (found) assert.ok(askSchema.safeParse(found).success, "the browser must be able to send it back");
  });
}

test("a conversation keeps its topic and its days", () => {
  const today = ask("Show me today's sales");
  const yesterday = ask("What about yesterday?", today);
  assert.deepEqual([yesterday?.topic, yesterday?.period, yesterday?.prior], ["sales", { key: "yesterday" }, { key: "today" }]);
  const both = ask("Compare both", yesterday);
  assert.deepEqual([both?.period, both?.versus], [{ key: "today" }, { key: "yesterday" }]);
  const chart = ask("Show this in a chart", both);
  assert.deepEqual([chart?.view, chart?.versus], ["chart", { key: "yesterday" }]);
  const expenses = ask("and expenses?", ask("sales last month"));
  assert.deepEqual([expenses?.topic, expenses?.period], ["expenses", { key: "last_month" }]);
});

test("a new subject does not silently keep an old period", () => {
  assert.deepEqual(ask("best sellers", ask("sales last month"))?.period, { key: "this_month" });
});

test("follow-ups in Urdu and Roman Urdu keep the topic", () => {
  const first = ask("Aaj ki sales");
  assert.deepEqual(ask("Aur kal?", first)?.period, { key: "yesterday" });
  assert.deepEqual(ask("اور کل؟", first)?.period, { key: "yesterday" });
});

test("the restaurant's own clock decides which day it is", () => {
  const late = new Date("2027-01-06T20:30:00Z");
  const days = understand("sales last 2 days", { now: late, timeZone: "Asia/Karachi" })?.period;
  assert.deepEqual(days, { key: "custom", from: "2027-01-06", to: "2027-01-07" });
});

test("commands are told apart from questions", () => {
  assert.deepEqual(commandIn("Add expense 5,000 for electricity"), { kind: "expense", amount: 5000, about: "electricity" });
  assert.deepEqual(commandIn("mark biryani sold out"), { kind: "availability", about: "biryani", available: false });
  assert.equal(commandIn("5000 ka bijli ka kharcha add karo")?.amount, 5000);
  assert.equal(commandIn("2k gas expense add karo")?.amount, 2000);
  for (const question of ["Is month mera kitna kharcha hua?", "show expenses", "how many bookings tomorrow", "supplier balances"]) assert.equal(commandIn(question), null, question);
});

test("language and digits are read in every script", () => {
  assert.deepEqual(["What are today's sales?", "Aaj kitni sale hui?", "آج کتنی سیل ہوئی؟"].map(detectLanguage), ["en", "roman", "ur"]);
  assert.match(normalise("۵۰۰۰ روپے"), /5000/);
  assert.equal(topic("order"), "liveOrders");
});
