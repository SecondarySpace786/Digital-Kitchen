import "./env";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Sheet } from "@/lib/analytics/sheet";
import { ACCOUNT } from "@/lib/finance/accounts";
import { roundMoney } from "@/lib/finance/money";
import { orgTabs, ORG_PAGES, type OrgPageKey } from "@/lib/organization/pages";
import { prisma } from "@/lib/prisma";
import { ensureChart } from "@/services/finance/ledger.service";
import type { OrgActor } from "@/services/organization/context";
import { act, addBranch, addPerson, clearOrgs, createOrg, read, sell, signIn } from "./organization-world";

type View = { sheet: Sheet; filters: { branches: { id: string }[] }; tabs: { key: string }[] };
let owner: OrgActor, other: Awaited<ReturnType<typeof createOrg>>, main: string, lahore: string, islamabad: string, warehouse: string;
const open = (page: string, tab: string, query = "period=today", actor = owner) => read<View>(actor, "sheet", `page=${page}&tab=${tab}&${query}`);
const card = (view: View, key: string) => view.sheet.cards.find((c) => c.key === key)!.value;
const table = (view: View, id: string) => view.sheet.tables.find((t) => t.id === id)!;
const row = (view: View, id: string, of: string) => table(view, id).rows.find((r) => r.id === of)!;

before(async () => {
  const made = await createOrg("figures");
  other = await createOrg("figures-other");
  main = made.restaurant.id;
  await prisma.restaurant.update({ where: { id: main }, data: { timezone: "Asia/Karachi" } });
  owner = await signIn(made.owner.id);
  lahore = await addBranch(owner, "Lahore DHA", "LHR");
  islamabad = await addBranch(owner, "Islamabad", "ISB");
  warehouse = await addBranch(owner, "Warehouse", "WH", { kind: "WAREHOUSE" });
  owner = await signIn(made.owner.id);

  // One branch with a single large order, one with many small ones: their averages must not simply be averaged.
  await sell(main, { total: 9_000, kitchenMinutes: 30 });
  for (let i = 0; i < 9; i += 1) await sell(lahore, { total: 100, kitchenMinutes: 10 });
  await sell(lahore, { total: 500, status: "CANCELLED" });
  await sell(islamabad, { total: 700, status: "PREPARING" });
  await sell(other.restaurant.id, { total: 77_777 });
  for (const restaurantId of [main, lahore, warehouse, islamabad]) {
    await ensureChart(prisma, restaurantId);
    await prisma.financeSettings.upsert({ where: { restaurantId }, create: { restaurantId, activatedAt: new Date(), startDate: new Date(Date.now() - 40 * 86_400_000) }, update: {} });
  }
  await prisma.expense.create({ data: { restaurantId: lahore, title: "Rent", amount: 300, status: "APPROVED", date: new Date(), categoryCode: "6100" } });
});
after(clearOrgs);

describe("figures of all branches", () => {
  test("add up once, and averages are weighted", async () => {
    const view = await open("overview", "summary");
    assert.equal(card(view, "net"), 9_900);
    assert.equal(card(view, "orders"), 10);
    assert.equal(card(view, "average"), 990, "9,900 over 10 orders, not the middle of 9,000 and 100");
    assert.equal(card(view, "pending"), 1);
    assert.equal(card(view, "branches"), 4);
    assert.equal(table(view, "branches").rows.length, 3, "nothing is sold in a warehouse");
    assert.equal(row(view, "branches", lahore).net, 900);
    assert.equal(roundMoney(table(view, "branches").rows.reduce((s, r) => s + Number(r.net), 0)), card(view, "net"));
  });

  test("percentages and minutes use their own denominators", async () => {
    const all = table(await open("comparison", "ranking"), "all");
    assert.equal(all.total!.prepTime, 12, "(30 + 9 × 10) / 10");
    assert.equal(all.total!.cancelled, roundMoney((1 / 12) * 100));
    assert.equal(all.rows.find((r) => r.id === islamabad)!.average, null, "no orders is no average, not zero");
  });

  test("profit, balance sheet and cash agree with each other", async () => {
    const profit = await open("overview", "profit");
    assert.equal(card(profit, "sales"), 9_900);
    assert.equal(card(profit, "expenses"), 300);
    assert.equal(row(profit, "statement", "netProfit")[lahore], 600);
    const balance = await open("overview", "balance");
    const line = (id: string) => Number(row(balance, "sheet", id).total);
    assert.equal(line("totalAssets"), roundMoney(line("totalLiabilities") + line("totalEquity")));
    assert.equal(line("totalEquity"), card(profit, "net"));
    assert.equal(card(await open("overview", "cash"), "closing"), 9_900);
  });

  test("money between branches changes no total", async () => {
    const before = [await open("overview", "profit"), await open("overview", "balance"), await open("overview", "cash")];
    const { id } = await act<{ id: string }>(owner, "funds", "request", { fromId: main, toId: lahore, amount: 2_000, fromAccount: ACCOUNT.bank, toAccount: ACCOUNT.drawer, purpose: "Opening float" });
    await act(owner, "funds", "approve", { id });
    const moving = await open("overview", "balance");
    assert.equal(card(moving, "moving"), 2_000, "it has left one branch and still belongs to the organization");
    assert.equal(card(moving, "assets"), card(before[1], "assets"));
    await act(owner, "funds", "receive", { id, amount: 2_000 });
    const after = [await open("overview", "profit"), await open("overview", "balance"), await open("overview", "cash")];
    assert.deepEqual(["sales", "expenses", "net"].map((k) => card(after[0], k)), ["sales", "expenses", "net"].map((k) => card(before[0], k)));
    assert.deepEqual(["assets", "liabilities", "equity"].map((k) => card(after[1], k)), ["assets", "liabilities", "equity"].map((k) => card(before[1], k)));
    assert.equal(card(after[1], "eliminated"), 2_000);
    assert.equal(card(after[1], "moving"), 0);
    assert.equal(card(after[2], "closing"), card(before[2], "closing"));
  });

  test("filters narrow every figure to the chosen branches", async () => {
    assert.equal(card(await open("overview", "summary", `period=today&branches=${lahore}`), "net"), 900);
    assert.equal(card(await open("overview", "summary", "period=today&city=Islamabad"), "net"), 0);
    assert.equal(card(await open("overview", "summary", "period=yesterday"), "net"), 0);
    assert.equal(card(await open("overview", "summary", `period=today&branches=${other.restaurant.id}`), "net"), 0, "a branch of somebody else shows nothing");
  });

  test("a day is the calendar day of each branch", async () => {
    await prisma.restaurant.update({ where: { id: islamabad }, data: { timezone: "Pacific/Kiritimati" } });
    owner = await signIn(owner.userId);
    // 11:30 UTC on 1 March is still 1 March in Karachi and already 2 March in Kiritimati.
    await sell(islamabad, { total: 40, at: new Date("2026-03-01T11:30:00Z") });
    await sell(main, { total: 60, at: new Date("2026-03-01T11:30:00Z") });
    const day = async (d: string) => card(await open("overview", "summary", `period=custom&from=${d}&to=${d}`), "net");
    assert.equal(await day("2026-03-01"), 60);
    assert.equal(await day("2026-03-02"), 40);
    await prisma.restaurant.update({ where: { id: islamabad }, data: { timezone: "Asia/Karachi" } });
    owner = await signIn(owner.userId);
  });

  test("a salary is shared by the days worked and never paid twice", async () => {
    const cook = await addPerson(main, "Shared Cook", "KITCHEN");
    await prisma.user.update({ where: { id: cook.id }, data: { joinedAt: new Date("2025-01-01") } });
    for (let day = 1; day <= 25; day += 1) {
      const clockInAt = new Date(`2026-06-${String(day).padStart(2, "0")}T06:00:00Z`);
      await prisma.staffShift.create({ data: { restaurantId: day <= 15 ? main : lahore, userId: cook.id, clockInAt, clockOutAt: new Date(clockInAt.getTime() + 8 * 3_600_000), totalMinutes: 480 } });
    }
    const view = await open("overview", "payroll", "period=custom&from=2026-06-01&to=2026-06-30");
    const own = table(view, "people").rows.filter((r) => r.name === "Shared Cook");
    assert.deepEqual(own.map((r) => [r.branch, r.days]).sort(), [["Lahore DHA", 10], [own.find((r) => r.branch !== "Lahore DHA")!.branch, 15]].sort());
    assert.equal(roundMoney(own.reduce((s, r) => s + Number(r.amount), 0)), own[0].full, "both parts are exactly one salary");
    assert.equal(Number(own.find((r) => r.days === 15)!.amount) / Number(own[0].full), 0.6);
  });

  test("every tab opens, for one branch and for all, and downloads in every format", async () => {
    for (const page of Object.keys(ORG_PAGES) as OrgPageKey[]) for (const [tab] of orgTabs(page)) {
      for (const query of ["period=this_month", `period=last_30_days&branches=${lahore}`, "branches=none"]) assert.ok((await open(page, tab, query)).sheet, `${page}/${tab}`);
    }
    for (const format of ["pdf", "csv", "xlsx"]) {
      const file = await read<Response>(owner, "sheet", `page=comparison&tab=ranking&period=today&format=${format}`);
      assert.equal(file.status, 200);
      assert.ok((await file.arrayBuffer()).byteLength > 200, format);
    }
  });

  test("people see only what their role allows", async () => {
    const manager = await addPerson(lahore, "Branch Manager", "MANAGER");
    await assert.rejects(open("overview", "profit", "period=today", await signIn(manager.id)), { statusCode: 403 });
    await act(owner, "staff", "assign", { userId: manager.id, role: "REGIONAL_MANAGER", scope: "BRANCHES", branchIds: [lahore] });
    const regional = await signIn(manager.id);
    const view = await open("overview", "summary", "period=today", regional);
    assert.deepEqual(view.filters.branches.map((b) => b.id), [lahore]);
    assert.equal(card(view, "net"), 900);
    await assert.rejects(open("overview", "payroll", "period=today", regional), { statusCode: 403 }, "salaries stay private");
    assert.equal(card(await open("overview", "summary", "period=today", other.actor), "net"), 77_777);
  });
});
