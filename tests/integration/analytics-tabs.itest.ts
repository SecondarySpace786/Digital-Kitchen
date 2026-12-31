import "./env";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { PAGE_KEYS, tabsFor } from "@/lib/analytics/pages";
import { localDay, addDays } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { exportTab } from "@/services/analytics/export.service";
import { records } from "@/services/analytics/records.service";
import { openTab } from "@/services/analytics/sheets.service";
import { analyticsWorld, at, removeAnalyticsWorlds, ZONE, type AnalyticsWorld } from "./analytics-world";

let w: AnalyticsWorld;
const today = localDay(new Date(), ZONE);
before(async () => {
  w = await analyticsWorld("tabs", { books: true });
  const [burger, karahi] = [await w.dish("Burger", 500), await w.dish("Karahi", 1500)];
  const guest = await w.customer("Guest");
  for (let i = 1; i <= 40; i++) {
    const day = addDays(today, -i);
    await w.sell({ lines: [{ dish: burger, quantity: 2 + (i % 3), price: 500, cost: 400 }, { dish: karahi, price: 1500, cost: 700 }], at: at(day, 13 + (i % 8)), discount: i % 4 ? 0 : 100, tax: 50, type: (["DINE_IN", "DELIVERY", "TAKEAWAY"] as const)[i % 3], method: i % 2 ? "CASH" : "CARD", customerId: i % 2 ? guest : undefined });
  }
  await w.expense("Rent", "6000", 5000, at(addDays(today, -3)));
  await w.move("WASTAGE", -50, 50, at(addDays(today, -2)));
});
after(async () => { await removeAnalyticsWorlds([w.restaurantId]); await prisma.$disconnect(); });

for (const page of PAGE_KEYS) for (const [tab, spec] of tabsFor(page)) {
  if (spec.tool) continue;
  test(`${page}.${tab} opens and downloads`, async () => {
    const query = new URLSearchParams({ period: "custom", from: addDays(today, -30), to: today });
    const view = await openTab(w.owner, page, tab, query);
    assert.ok(view.sheet.cards.length + view.sheet.tables.length + view.sheet.charts.length > 0);
    // Every link to records must name a list that opens.
    const links = [...view.sheet.cards.map((c) => c.drill)].filter((d): d is NonNullable<typeof d> => !!d);
    for (const d of links) await records(w.owner, new URLSearchParams({ ...Object.fromEntries(query), ...d.params, list: d.list }));
    const pdf = await exportTab(w.owner, page, tab, query, "pdf");
    assert.equal(pdf.headers.get("content-type"), "application/pdf");
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  });
}

test("the score history starts at the first sale, also for records from before the account", async () => {
  await w.sell({ lines: [{ dish: await w.dish("Old dish", 1000), price: 1000, cost: 400 }], at: at(addDays(today, -100)) });
  const view = await openTab(w.owner, "overview", "health", new URLSearchParams({ period: "custom", from: addDays(today, -30), to: today }));
  assert.equal(view.sheet.charts.find((c) => c.id === "history")?.rows.length, 4);
});

test("a dish that was added today but sold months ago is not new", async () => {
  const moved = await w.dish("Moved dish", 900, { createdAt: new Date() }), fresh = await w.dish("Fresh dish", 900, { createdAt: new Date() });
  await w.sell({ lines: [{ dish: moved, price: 900, cost: 300 }], at: at(addDays(today, -60)) });
  for (const dish of [moved, fresh]) await w.sell({ lines: [{ dish, quantity: 20, price: 900, cost: 300 }], at: at(addDays(today, -2)) });
  const view = await openTab(w.owner, "menu", "engineering", new URLSearchParams({ period: "custom", from: addDays(today, -30), to: today }));
  const group = (id: string) => view.sheet.tables[0].rows.find((r) => r.id === id)?.label;
  assert.notEqual(group(moved), "Not judged");
  assert.equal(group(fresh), "Not judged");
});
