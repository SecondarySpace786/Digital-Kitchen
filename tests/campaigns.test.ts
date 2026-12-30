import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { automationSchema, campaignMove, campaignSchema, conditionsSchema, isWebLink, movesFor, nextRun, permissionsFor, personalize, unmetCondition, type EventFacts } from "@/lib/loyalty/campaigns";
import { daysUntil, PRESETS, segmentRulesSchema, selectCustomers, type CustomerFacts, type Preset } from "@/lib/loyalty/segments";
import { STARTER_TEMPLATES } from "@/lib/loyalty/templates";

const now = new Date("2026-06-15T10:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const person = (id: string, data: Partial<CustomerFacts> = {}): CustomerFacts => ({ id, name: id, email: null, phone: null, orders: 0, spend: 0, average: 0, firstOrderAt: null, lastOrderAt: null, joinedAt: ago(200), delivery: 0, dineIn: 0, takeaway: 0, levelId: null, levelRank: 0, topLevel: false, points: 0, expiringPoints: 0, nextLevelPercent: null, vouchers: 0, daysToBirthday: null, language: null, suspended: false, consents: [], ...data });

describe("segments", () => {
  const everyone = [
    person("new", { joinedAt: ago(3) }),
    person("first", { orders: 1, spend: 100, lastOrderAt: ago(5), dineIn: 1 }),
    person("regular", { orders: 6, spend: 600, lastOrderAt: ago(10), delivery: 6, nextLevelPercent: 80 }),
    person("rich", { orders: 9, spend: 9000, lastOrderAt: ago(45), takeaway: 9, topLevel: true, points: 500, expiringPoints: 20, vouchers: 1, daysToBirthday: 30, consents: ["EMAIL"], language: "ur" }),
  ];
  const pick = (rules: object) => selectCustomers(everyone, segmentRulesSchema.parse(rules), now).map((c) => c.id);

  it("each ready-made group holds exactly the right people", () => {
    const expected: Record<Preset, string[]> = {
      NEW: ["new"], FIRST_TIME: ["first"], RETURNING: ["regular", "rich"], REGULAR: ["regular", "rich"], HIGH_SPENDING: ["rich"], VIP: ["rich"], INACTIVE: ["rich"], EXPIRING_POINTS: ["rich"],
      NEAR_UPGRADE: ["regular"], BIRTHDAY: ["rich"], HAS_REWARDS: ["rich"], DELIVERY: ["regular"], DINE_IN: ["first"], TAKEAWAY: ["rich"],
    };
    for (const preset of Object.keys(PRESETS) as Preset[]) assert.deepEqual(pick({ preset }), expected[preset], preset);
  });
  it("combines rules with all or any", () => {
    const rules = { orders: { min: 5 }, daysSinceOrder: { min: 30 } };
    assert.deepEqual(pick(rules), ["rich"]);
    assert.deepEqual(pick({ ...rules, match: "ANY" }), ["regular", "rich"]);
    assert.deepEqual(pick({ languages: ["ur"], consent: "EMAIL" }), ["rich"]);
  });
  it("cannot be built on complaints, allergies or staff notes", () => {
    for (const key of ["complaints", "allergies", "notes", "flags"]) assert.equal(segmentRulesSchema.safeParse({ [key]: true }).success, false, key);
  });
  it("counts days to a birthday over the new year and on 29 February", () => {
    assert.equal(daysUntil(1, 2, { year: 2026, month: 12, day: 30 }), 3);
    assert.equal(daysUntil(2, 29, { year: 2026, month: 2, day: 28 }), 0);
    assert.equal(daysUntil(null, 5, { year: 2026, month: 1, day: 1 }), null);
  });
});

describe("campaigns", () => {
  it("goes out only after approval", () => {
    assert.deepEqual(movesFor("DRAFT"), ["submit", "cancel"]);
    assert.deepEqual(campaignMove("approve"), { from: ["PENDING_APPROVAL"], to: "SCHEDULED" });
    assert.deepEqual([movesFor("COMPLETED"), movesFor("CANCELLED")], [[], []]);
  });
  it("never shows a customer an empty placeholder, and accepts only web links", () => {
    assert.equal(personalize("Hi {{name}}, {{ secret }}you have {{points}}", { name: "Sara", points: "5" }), "Hi Sara, you have 5");
    assert.equal(personalize("Hi {{name}}, welcome", {}), "Hi, welcome");
    assert.deepEqual(["https://a.b", "/menu", "//evil.test", "javascript:alert(1)"].map(isWebLink), [true, true, false, false]);
  });
  it("needs a subject, a message, a channel and an audience", () => {
    const good = { name: "Eid", audience: { mode: "ALL" }, channels: ["EMAIL"], content: { subject: "Hi", body: "Hello" } };
    assert.equal(campaignSchema.safeParse(good).success, true);
    for (const bad of [{ channels: [] }, { content: { subject: "", body: "x" } }, { audience: { mode: "SELECTED" } }]) assert.equal(campaignSchema.safeParse({ ...good, ...bad }).success, false);
  });
  it("repeats on the same clock time, using the last day of a short month", () => {
    const from = { year: 2026, month: 1, day: 31, hour: 19, minute: 5 };
    assert.equal(nextRun(from, "MONTHLY"), "2026-02-28T19:05");
    assert.equal(nextRun(from, "MONTHLY", 2), "2026-03-31T19:05");
    assert.equal(nextRun(from, "WEEKLY"), "2026-02-07T19:05");
  });
  it("asks for the permission of the channel and of the topic", () => {
    assert.deepEqual(permissionsFor("EMAIL", "MARKETING"), ["EMAIL"]);
    assert.deepEqual(permissionsFor("WHATSAPP", "BIRTHDAY"), ["WHATSAPP", "BIRTHDAY"]);
  });
  it("has a starter text of every kind in all three languages", () => {
    const kinds = new Set(STARTER_TEMPLATES.map((t) => t.kind));
    assert.equal(STARTER_TEMPLATES.length, kinds.size * 3);
    for (const t of STARTER_TEMPLATES) assert.ok(t.subject.trim() && t.body.trim(), `${t.kind} ${t.language}`);
  });
});

describe("automation rules", () => {
  const facts = (data: Partial<EventFacts> = {}): EventFacts => ({ orders: 5, spend: 1000, levelId: null, language: null, channel: "DINE_IN", consents: [], inSegment: false, daysSinceRun: null, ...data });
  const runs = (conditions: object, data: Partial<EventFacts> = {}, repeat = "ONCE") => unmetCondition({ conditions: conditionsSchema.parse(conditions), repeat }, facts(data)) === null;

  it("the fifth order, once or every time", () => {
    assert.deepEqual([4, 5, 6, 10].map((orders) => runs({ orderCount: 5 }, { orders })), [false, true, false, false]);
    assert.deepEqual([4, 5, 6, 10].map((orders) => runs({ orderCount: 5 }, { orders }, "EVERY")), [false, true, false, true]);
    assert.equal(runs({}, { daysSinceRun: 3 }), false);
  });
  it("respects level, spending, permission, segment and waiting time", () => {
    assert.equal(runs({ levelIds: ["gold"] }), false);
    assert.equal(runs({ minSpend: 1001 }), false);
    assert.equal(runs({ consent: "EMAIL" }), false);
    assert.equal(runs({ segmentId: "s" }), false);
    assert.equal(runs({ everyDays: 30 }, { daysSinceRun: 10 }, "EVERY"), false);
    assert.equal(runs({ everyDays: 30 }, { daysSinceRun: 31 }, "EVERY"), true);
  });
  it("needs a number where the trigger asks for one", () => {
    const rule = { name: "Win back", trigger: "INACTIVE", conditions: {}, actions: [{ type: "AWARD_POINTS", points: 5 }] };
    assert.equal(automationSchema.safeParse(rule).success, false);
    assert.equal(automationSchema.safeParse({ ...rule, value: 30 }).success, true);
  });
});
