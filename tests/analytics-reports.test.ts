import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { canVisit, type AccessSubject } from "@/lib/access";
import { buildReport, DATA_SET_KEYS, DATA_SETS, definitionSchema, type Definition, type FactRow } from "@/lib/analytics/builder";
import { fileName, fileOf, type Cover } from "@/lib/analytics/files";
import { ANALYTICS, hrefOf, PAGE_KEYS, tabsFor } from "@/lib/analytics/pages";
import { SCENARIO_KINDS, scenarioSheet } from "@/lib/analytics/scenarios";
import { canRetry, coveredPeriod, nextRun, retryAfter } from "@/lib/analytics/schedule";
import { col, kpi, money, sheet } from "@/lib/analytics/sheet";
import { PRICE_DEFAULTS } from "@/lib/analytics/simulator";
import { resolveEffectivePermissions } from "@/lib/rbac";
import type { UserRole } from "@prisma/client";

const cover: Cover = { restaurant: "Café Zaika", currency: "PKR", timezone: "Asia/Karachi", from: "2026-05-01", to: "2026-05-31", generated: "2026-06-01 09:00", demo: false, by: "Owner" };
const rows = Array.from({ length: 120 }, (_, i) => ({ id: String(i), name: i === 3 ? "=HYPERLINK(\"http://x\")" : i === 4 ? "بریانی" : `A very long dish name that goes on, number ${i}, "with quotes"`, net: i === 5 ? -1250.5 : i * 10.25 }));
const report = { title: "Dishes", about: ["Order type: Dine-in"], sheet: sheet({ cards: [kpi("net", "Net sales", "MONEY", -1250.5, "Help")], tables: [{ id: "t", title: "Dishes", columns: [col("name", "Dish"), money("net", "Net sales")], rows, total: { net: 73_000 } }] }) };
const text = (body: Uint8Array | string) => (typeof body === "string" ? body : Buffer.from(body).toString("latin1"));

describe("files", () => {
  it("writes CSV that spreadsheets cannot run as a formula", () => {
    const csv = text(fileOf("csv", cover, [report]).body);
    assert.ok(!/(^|,|")=HYPERLINK/m.test(csv));
    for (const part of ["Café Zaika", "بریانی", "2026-05-01", "-1250.5"]) assert.ok(csv.includes(part), part);
  });
  it("keeps numbers as numbers in Excel", () => {
    const files = unzipSync(fileOf("xlsx", cover, [report]).body as Uint8Array);
    const cells = Object.entries(files).filter(([name]) => name.includes("worksheets/")).map(([, b]) => strFromU8(b)).join("");
    assert.match(cells, /<v>-1250\.5<\/v>/);
    assert.doesNotMatch(cells, /<f>/);
  });
  it("makes a PDF of several numbered pages, also for an empty report", () => {
    const pdf = text(fileOf("pdf", cover, [report]).body);
    assert.ok(pdf.startsWith("%PDF-"));
    assert.ok((pdf.match(/\/Type ?\/Page\b/g) ?? []).length > 2);
    const empty = fileOf("pdf", cover, [{ ...report, sheet: sheet({ tables: [{ ...report.sheet.tables[0], rows: [], total: undefined }] }) }]);
    assert.ok(text(empty.body).startsWith("%PDF-"));
    assert.equal(empty.rows, 0);
  });
  it("names files by title and dates", () => assert.equal(fileName("Menu & Combos / May", cover, "csv"), "menu-combos-may-2026-05-01-to-2026-05-31.csv"));
});

describe("report builder", () => {
  const definition = (change: Partial<Definition> = {}): Definition => ({ dataset: "sales", metrics: ["net", "orders"], dimension: "channel", filters: {}, period: { key: "this_month" }, chart: "bars", ...change });
  const row = (channel: string, net: number, orders: number): FactRow => ({ day: "2026-05-02", hour: 12, is: { channel, source: "Till" }, n: { net, orders } });
  it("covers the twelve data sets, and every figure works with some grouping", () => {
    assert.equal(DATA_SET_KEYS.length, 12);
    for (const key of DATA_SET_KEYS) for (const metric of Object.keys(DATA_SETS[key].metrics)) {
      const fits = ["none", ...DATA_SETS[key].dimensions].some((dimension) => definitionSchema.safeParse(definition({ dataset: key, metrics: [metric], dimension })).success);
      assert.ok(fits, `${key}.${metric}`);
    }
  });
  it("refuses names from another data set", () => {
    for (const bad of [{ metrics: ["cogs"] }, { dimension: "rider" }, { filters: { rider: ["x"] } }, { metrics: [] }, { dataset: "Order; DROP TABLE" as never }]) assert.equal(definitionSchema.safeParse(definition(bad)).success, false, JSON.stringify(bad));
  });
  it("adds up, filters and totals", () => {
    const all = [row("Dine-in", 100, 1), row("Dine-in", 50, 1), row("Takeaway", 30, 1)];
    const table = buildReport(definition(), all).tables[0];
    assert.deepEqual(table.rows.map((r) => [r.name, r.net, r.orders]), [["Dine-in", 150, 2], ["Takeaway", 30, 1]]);
    assert.equal(table.total?.net, 180);
    assert.equal(buildReport(definition({ filters: { channel: ["Takeaway"] } }), all).tables[0].total?.net, 30);
  });
});

describe("schedules", () => {
  const PKT = "Asia/Karachi";
  const next = (timing: Partial<Parameters<typeof nextRun>[0]>, after: string, zone = PKT) => nextRun({ frequency: "DAILY", hour: 8, weekday: 1, monthDay: 31, ...timing }, new Date(after), zone).toISOString();
  it("uses the restaurant's clock", () => {
    assert.equal(next({}, "2026-05-04T02:00:00Z"), "2026-05-04T03:00:00.000Z");
    assert.equal(next({}, "2026-05-04T03:00:00Z"), "2026-05-05T03:00:00.000Z");
    assert.equal(next({ frequency: "WEEKLY" }, "2026-05-04T04:00:00Z"), "2026-05-11T03:00:00.000Z");
  });
  it("sends a monthly report on the last day of a shorter month", () => {
    assert.equal(next({ frequency: "MONTHLY" }, "2028-02-01T00:00:00Z"), "2028-02-29T03:00:00.000Z");
    assert.equal(next({ frequency: "MONTHLY" }, "2026-12-31T04:00:00Z"), "2027-01-31T03:00:00.000Z");
  });
  it("reports on finished periods only", () => {
    assert.deepEqual(coveredPeriod("DAILY", "2027-01-01"), { from: "2026-12-31", to: "2026-12-31" });
    assert.deepEqual(coveredPeriod("WEEKLY", "2026-05-04"), { from: "2026-04-27", to: "2026-05-03" });
    assert.deepEqual(coveredPeriod("MONTHLY", "2028-03-15"), { from: "2028-02-01", to: "2028-02-29" });
  });
  it("waits longer each time and gives up on addresses that cannot work", () => {
    const now = new Date(0);
    assert.deepEqual([1, 2, 3].map((n) => retryAfter(n, now).getTime() / 60_000), [10, 40, 160]);
    assert.deepEqual([canRetry("PROVIDER_ERROR"), canRetry("INVALID_RECIPIENT")], [true, false]);
  });
});

describe("scenarios", () => {
  const input = {
    PRICE: { ...PRICE_DEFAULTS, dish: "Karahi", price: 1200, newPrice: 1350, ingredientCost: 550 }, BREAK_EVEN: { fixedCosts: 300_000, targetProfit: 0, days: 30, lines: [{ name: "Dish", price: 1000, variableCost: 600, mix: 1 }] },
    COST: { ingredientId: "c", ingredient: "Chicken", unit: "kg", before: 700, after: 850, lines: [{ dish: "Karahi", amount: 0.15, portions: 1000 }] },
  };
  it("prints every kind", () => { for (const kind of SCENARIO_KINDS) assert.ok(text(fileOf("pdf", cover, [{ title: kind, about: [], sheet: scenarioSheet(kind, input[kind]) }]).body).startsWith("%PDF-")); });
  it("refuses negative prices", () => assert.throws(() => scenarioSheet("PRICE", { ...input.PRICE, newPrice: -1 })));
});

describe("who may open analytics", () => {
  const as = (role: UserRole): AccessSubject => ({ role, permissions: resolveEffectivePermissions(role) });
  const opens = (role: UserRole) => PAGE_KEYS.filter((page) => canVisit(as(role), ANALYTICS[page].path));
  it("follows each role", () => {
    assert.deepEqual(opens("OWNER"), PAGE_KEYS);
    for (const role of ["WAITER", "KITCHEN", "RIDER", "CASHIER", "CLEANING"] as UserRole[]) assert.deepEqual(opens(role).filter((p) => ["overview", "sales", "profit", "menu"].includes(p)), [], role);
    assert.ok(opens("ACCOUNTANT").includes("profit"));
  });
  it("gives every tab its own address", () => {
    const hrefs = PAGE_KEYS.flatMap((page) => tabsFor(page).map(([key]) => hrefOf(page, key)));
    assert.equal(new Set(hrefs).size, hrefs.length);
  });
});
