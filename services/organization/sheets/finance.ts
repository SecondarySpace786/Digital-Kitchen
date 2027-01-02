import "server-only";
import { Prisma, type AccountType } from "@prisma/client";
import { daysBetween } from "@/lib/analytics/buckets";
import { col, count, kpi, money, share, sheet, type Column, type Row, type Sheet } from "@/lib/analytics/sheet";
import { ACCOUNT, CHART_OF_ACCOUNTS } from "@/lib/finance/accounts";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { localDay, startOfDay } from "@/lib/finance/period";
import { cashFlow, type Balance, type CashMove } from "@/lib/finance/statements";
import { consolidate } from "@/lib/organization/consolidate";
import { payrollShares, type WorkDay } from "@/lib/organization/payroll";
import { contribution } from "@/lib/organization/measures";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS } from "@/lib/rbac";
import { DEFAULT_ROLE_BASE_SALARY_PKR } from "@/lib/workforce-calc";
import type { Pnl } from "@/services/analytics/books.service";
import { deliveryReady } from "@/services/delivery/ready";
import { budgetRows } from "@/services/finance/analysis.service";
import type { OrgBranch } from "../context";
import { clocksOf, inTurns, profitFigures, syncBooks } from "../figures.service";
import { linkTo, type OrgScope } from "./shared";

/** Side by side stays readable up to here. More branches are added together in the last column. */
const SIDE_BY_SIDE = 12;

interface SideBySide { columns: Column[]; values: (of: (branchId: string) => number, whole: number) => Record<string, number> }
function sideBySide(branches: OrgBranch[], weight: (id: string) => number): SideBySide {
  const sorted = branches.length > SIDE_BY_SIDE ? [...branches].sort((a, b) => weight(b.id) - weight(a.id)) : branches;
  const shown = sorted.slice(0, SIDE_BY_SIDE), rest = sorted.slice(SIDE_BY_SIDE);
  return {
    columns: [...shown.map((b) => money(b.id, b.name)), ...(rest.length ? [money("rest", `${rest.length} more`)] : []), money("total", "All branches")],
    values: (of, whole) => ({ ...Object.fromEntries(shown.map((b) => [b.id, of(b.id)])), ...(rest.length ? { rest: sumMoney(rest.map((b) => of(b.id))) } : {}), total: whole }),
  };
}

async function openBooks(branches: OrgBranch[]) {
  const settings = await prisma.financeSettings.findMany({ where: { restaurantId: { in: branches.map((b) => b.id) }, activatedAt: { not: null } }, select: { restaurantId: true } });
  const open = new Set(settings.map((s) => s.restaurantId));
  return { open: branches.filter((b) => open.has(b.id)), closed: branches.filter((b) => !open.has(b.id)) };
}
const closedNotice = (closed: OrgBranch[]) => (closed.length ? [{ tone: "warning" as const, text: `Finance is not started in ${closed.map((b) => b.name).join(", ")}, so there are no accounts to show for ${closed.length === 1 ? "it" : "them"}.` }] : []);

export async function profitSheet(scope: OrgScope): Promise<Sheet> {
  const { branches, asked } = scope;
  await syncBooks(branches.map((b) => b.id));
  const [now, before] = await Promise.all([profitFigures(branches, asked), profitFigures(branches, asked, "previous")]);
  const of = new Map(branches.map((b) => [b.id, now.of(b.id)]));
  const { columns, values } = sideBySide(branches, (id) => of.get(id)!.netSales);
  const line = (id: string, name: string, pick: (p: Pnl) => number): Row => ({ id, name, ...values((b) => pick(of.get(b)!), pick(now.total)) });
  const accounts = (kind: "sales" | "costRows" | "expenseRows", prefix = "") => now.total[kind].map((r) => line(`${kind}:${r.code}`, `${prefix}${r.name}`, (p) => p[kind].find((x) => x.code === r.code)?.amount ?? 0));
  const t = now.total, b = before.total;
  const sales = branches.map((x) => of.get(x.id)!.netSales);
  const profits = branches.map((x) => of.get(x.id)!.netProfit);
  return sheet({
    notices: [{ tone: "info", text: "Stock and money sent from one branch to another is neither a sale nor a cost. Only goods that were lost on the way are." }],
    cards: [
      kpi("sales", "Revenue", "MONEY", t.netSales, "Sales of all branches, minus discounts and refunds.", { previous: b.netSales }), kpi("gross", "Gross profit", "MONEY", t.grossProfit, "Revenue minus ingredients and packaging.", { previous: b.grossProfit }),
      kpi("expenses", "Expenses", "MONEY", t.operatingExpenses, "Running costs of all branches, paid or not.", { previous: b.operatingExpenses, lowerIsBetter: true }), kpi("net", "Net profit", "MONEY", t.netProfit, "After all costs, other income and income tax that was entered.", { previous: b.netProfit }),
      kpi("margin", "Net margin", "PERCENT", t.netMargin, "Net profit of all branches as a share of their revenue together.", { previous: b.netMargin }), kpi("food", "Food cost", "PERCENT", t.foodCostPercent, "Ingredients as a share of revenue.", { previous: b.foodCostPercent, lowerIsBetter: true }),
    ],
    charts: [
      { id: "net", title: "Net profit by branch", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Net profit" }], drill: { list: "branch", param: "id" }, rows: branches.map((x) => ({ at: x.id, label: x.name, value: of.get(x.id)!.netProfit })).sort((x, y) => y.value - x.value).slice(0, 20) },
      { id: "costs", title: "Expenses by branch", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Expenses" }], drill: { list: "branch", param: "id" }, rows: branches.map((x) => ({ at: x.id, label: x.name, value: of.get(x.id)!.operatingExpenses })).sort((x, y) => y.value - x.value).slice(0, 20) },
    ],
    tables: [
      { id: "statement", title: "Profit and loss", columns: [col("name", ""), ...columns], rows: [
        ...accounts("sales"), line("discounts", "Discounts", (p) => -p.discounts), line("returns", "Refunds", (p) => -p.salesReturns), line("netSales", "Net sales", (p) => p.netSales),
        ...accounts("costRows"), line("grossProfit", "Gross profit", (p) => p.grossProfit), ...accounts("expenseRows"), line("operating", "Operating profit", (p) => p.operatingProfit),
        line("other", "Other income", (p) => p.otherIncome), line("tax", "Income tax", (p) => -p.incomeTax), line("netProfit", "Net profit", (p) => p.netProfit),
      ] },
      { id: "ranking", title: "Share of each branch", note: "No share of profit is shown while a branch makes a loss.", drill: { list: "branch", param: "id" }, columns: [col("name", "Branch"), money("sales", "Revenue"), share("salesShare", "Share of revenue"), money("profit", "Net profit"), share("profitShare", "Share of profit"), share("margin", "Margin")],
        rows: branches.map((x): Row => { const p = of.get(x.id)!; return { id: x.id, name: x.name, sales: p.netSales, salesShare: contribution(p.netSales, sales), profit: p.netProfit, profitShare: contribution(p.netProfit, profits), margin: p.netMargin }; }).sort((x, y) => Number(y.profit) - Number(x.profit)),
        total: { sales: t.netSales, profit: t.netProfit, margin: t.netMargin } },
    ],
  });
}

/** Branches number their own bank accounts alike, so those are told apart by their name as well. */
const STANDARD = new Set(CHART_OF_ACCOUNTS.map((a) => a.code));

type Totals = { id: string; code: string; name: string; type: AccountType; isCash: boolean; debit: number; credit: number };
const balancesOf = (ids: string[], before: Date) => prisma.$queryRaw<Totals[]>`
  SELECT e."restaurantId" AS id, a.code, a.name, a.type::text AS type, a."isCash", SUM(l.debit)::float8 AS debit, SUM(l.credit)::float8 AS credit
  FROM "JournalEntry" e JOIN "JournalLine" l ON l."entryId" = e.id JOIN "FinanceAccount" a ON a.id = l."accountId"
  WHERE e."restaurantId" = ANY(${ids}::text[]) AND e.date < ${before} GROUP BY 1, 2, 3, 4, 5 ORDER BY 2`;

export async function balancesSheet(scope: OrgScope): Promise<Sheet> {
  const { actor, now } = scope;
  const { open, closed } = await openBooks(scope.branches);
  if (!open.length) return sheet({ notices: closedNotice(closed) });
  await syncBooks(open.map((b) => b.id), { exact: true });
  const asked = scope.query.get("to");
  const rows = (await Promise.all([...Map.groupBy(open, (b) => b.timezone)].map(([timezone, own]) =>
    balancesOf(own.map((b) => b.id), asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? new Date(startOfDay(asked, timezone).getTime() + 86_400_000) : new Date(now.getTime() + 1))))).flat();
  const per = Map.groupBy(rows, (r) => r.id);
  const lists = open.map((b) => ({ branchId: b.id, balances: (per.get(b.id) ?? []).map(({ id, ...x }): Balance => { void id; return { ...x, code: STANDARD.has(x.code) ? x.code : `${x.code} ${x.name}` }; }) }));
  const whole = consolidate(lists);
  const each = new Map(lists.map((l) => [l.branchId, consolidate([l]).sheet]));
  const { columns, values } = sideBySide(open, (id) => each.get(id)!.totalAssets);
  type Side = "assets" | "liabilities" | "equity";
  const complete = open.length === actor.branches.length;
  const rest = complete ? "On the way between branches" : "Owed by branches that are not shown";
  const lines = (side: Side) => {
    const codes = [...new Map([...whole.sheet[side], ...[...each.values()].flatMap((s) => s[side])].map((r) => [r.code, r.name]))];
    return codes.sort(([a], [b]) => a.localeCompare(b)).map(([code, name]): Row => ({ id: `${side}:${code}`, name: code === ACCOUNT.interbranch ? rest : name, ...values((id) => each.get(id)![side].find((r) => r.code === code)?.amount ?? 0, whole.sheet[side].find((r) => r.code === code)?.amount ?? 0) }));
  };
  const s = whole.sheet;
  const nameOf = new Map(open.map((b) => [b.id, b.name]));
  return sheet({
    notices: [...closedNotice(closed), ...(s.balanced ? [] : [{ tone: "warning" as const, text: "These books do not balance. Ask the accountant to check the trial balance of each branch." }])],
    cards: [
      kpi("assets", "Owned", "MONEY", s.totalAssets, "Everything the chosen branches own together."), kpi("liabilities", "Owed to others", "MONEY", s.totalLiabilities, "Suppliers, bills, wages and loans. Not what branches owe each other.", { lowerIsBetter: true }),
      kpi("equity", "Belongs to the owners", "MONEY", s.totalEquity, "What is left after everything owed."), kpi("eliminated", "Cancelled between branches", "MONEY", whole.eliminated, "What branches owe each other. It is taken out of the total on both sides."),
      kpi("moving", rest, "MONEY", whole.remaining, complete ? "Stock and money that left one branch and has not arrived in the other." : "Choose all branches to cancel this out."),
    ],
    tables: [
      { id: "sheet", title: "Balance sheet", note: "The last column leaves out what branches owe each other.", columns: [col("name", ""), ...columns], rows: [
        ...lines("assets"), { id: "totalAssets", name: "Total owned", ...values((id) => each.get(id)!.totalAssets, s.totalAssets) },
        ...lines("liabilities"), { id: "totalLiabilities", name: "Total owed", ...values((id) => each.get(id)!.totalLiabilities, s.totalLiabilities) },
        ...lines("equity"), { id: "totalEquity", name: "Total of the owners", ...values((id) => each.get(id)!.totalEquity, s.totalEquity) },
      ] },
      { id: "between", title: "Balances between branches", note: "Above zero: other branches owe this one. Below zero: this branch owes the others.", empty: "Nothing was sent between branches yet.", columns: [col("name", "Branch"), money("amount", "Balance")], rows: whole.between.filter((b) => b.amount).map((b) => ({ id: b.branchId, name: nameOf.get(b.branchId) ?? "", amount: b.amount })), total: { amount: whole.remaining } },
    ],
  });
}

export async function cashSheet(scope: OrgScope): Promise<Sheet> {
  const { open, closed } = await openBooks(scope.branches);
  if (!open.length) return sheet({ notices: closedNotice(closed) });
  await syncBooks(open.map((b) => b.id));
  const flows = new Map<string, ReturnType<typeof cashFlow>>();
  const internal = new Map<string, number>();
  await Promise.all(clocksOf(open, scope.asked).map(async ({ ids, window }) => {
    const [opening, moves] = await Promise.all([
      balancesOf(ids, window.start),
      prisma.$queryRaw<(CashMove & { id: string })[]>`
        SELECT id, against, SUM(amount)::float8 AS amount FROM (
          SELECT e."restaurantId" AS id, SUM(CASE WHEN a."isCash" THEN l.debit - l.credit ELSE 0 END) AS amount, COALESCE(array_agg(DISTINCT a.code ORDER BY a.code) FILTER (WHERE NOT a."isCash"), '{}') AS against
          FROM "JournalEntry" e JOIN "JournalLine" l ON l."entryId" = e.id JOIN "FinanceAccount" a ON a.id = l."accountId"
          WHERE e."restaurantId" = ANY(${ids}::text[]) AND e.date >= ${window.start} AND e.date < ${window.end} GROUP BY e.id HAVING bool_or(a."isCash")
        ) x GROUP BY id, against, SIGN(amount)`,
    ]);
    for (const id of ids) {
      const own = moves.filter((m) => m.id === id).map((m) => ({ amount: roundMoney(m.amount), against: m.against }));
      flows.set(id, cashFlow(sumMoney(opening.filter((o) => o.id === id && o.isCash).flatMap((o) => [o.debit, -o.credit])), own));
      internal.set(id, sumMoney(own.filter((m) => m.against.includes(ACCOUNT.interbranch)).map((m) => m.amount)));
    }
  }));
  const { columns, values } = sideBySide(open, (id) => flows.get(id)!.closing);
  const sum = (pick: (id: string) => number) => sumMoney(open.map((b) => pick(b.id)));
  const line = (id: string, name: string, pick: (id: string) => number): Row => ({ id, name, ...values(pick, sum(pick)) });
  const at = (key: "opening" | "operating" | "investing" | "financing" | "net" | "closing") => (id: string) => flows.get(id)![key];
  return sheet({
    notices: [...closedNotice(closed), { tone: "info", text: "Money sent between branches has its own line. Once it has arrived, the two sides cancel out in the last column." }],
    cards: [kpi("opening", "Cash at the start", "MONEY", sum(at("opening")), "Cash, bank and wallets of all branches."), kpi("net", "Change", "MONEY", sum(at("net")), "Money in minus money out."), kpi("closing", "Cash at the end", "MONEY", sum(at("closing")), "Cash, bank and wallets of all branches."), kpi("internal", "On the way", "MONEY", -sum((id) => internal.get(id)!) || 0, "Money that left one branch in this period and did not arrive in it.")],
    charts: [{ id: "closing", title: "Cash by branch", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Cash at the end" }], rows: open.map((b) => ({ at: b.id, label: b.name, value: flows.get(b.id)!.closing })).sort((a, b) => b.value - a.value).slice(0, 20) }],
    tables: [{ id: "flow", title: "Cash flow", columns: [col("name", ""), ...columns], rows: [
      line("opening", "Cash at the start", at("opening")), line("operating", "From daily business", at("operating")), line("investing", "Equipment", at("investing")),
      line("financing", "Owners and loans", (id) => sumMoney([flows.get(id)!.financing, -internal.get(id)!])), line("internal", "Between branches", (id) => internal.get(id)!), line("closing", "Cash at the end", at("closing")),
    ] }],
  });
}

const STATE = { OK: "On track", WATCH: "Watch", HIGH: "Nearly used", REACHED: "Used up", OVER: "Over" } as const;

export async function budgetSheet(scope: OrgScope): Promise<Sheet> {
  const { open, closed } = await openBooks(scope.branches);
  await syncBooks(open.map((b) => b.id));
  const all = (await inTurns(open, async (b) => (await budgetRows(b.id)).map((row) => ({ ...row, branch: b })))).flat();
  const today = localDay(scope.now, scope.actor.organization.timezone);
  const current = all.filter((b) => b.from <= today && b.to >= today);
  const total = (key: "amount" | "spent") => sumMoney(current.map((b) => b[key]));
  return sheet({
    notices: closedNotice(closed),
    cards: [kpi("amount", "Budgeted", "MONEY", total("amount"), "All budgets that run today."), kpi("spent", "Used", "MONEY", total("spent"), "Booked against those budgets."), kpi("used", "Used", "PERCENT", percent(total("spent"), total("amount")), "Used as a share of everything budgeted, not an average of the branches.", { lowerIsBetter: true }), kpi("over", "Over budget", "NUMBER", current.filter((b) => b.state === "OVER").length, "Budgets where more was booked than planned.", { lowerIsBetter: true })],
    tables: [{ id: "budgets", title: "Budget and actual", empty: "No branch has a budget yet. Budgets are set in Finance of each branch.", columns: [col("branch", "Branch"), col("name", "Budget"), col("account", "Account"), col("from", "From", "DATE"), col("to", "To", "DATE"), money("amount", "Budget"), money("spent", "Actual"), money("remaining", "Left"), share("used", "Used"), col("state", "State")],
      rows: all.map((b) => ({ id: b.id, branch: b.branch.name, name: b.name, account: b.account, from: b.from, to: b.to, amount: b.amount, spent: b.spent, remaining: b.remaining, used: b.used, state: STATE[b.state] })) }],
  });
}

/** Salaries of the period by the branch where the days were worked. One person always adds up to one salary. */
export async function payrollSheet(scope: OrgScope): Promise<Sheet> {
  const { actor, branches, window, now } = scope;
  const ids = branches.map((b) => b.id);
  const everyone = actor.branches.map((b) => b.id);
  const today = localDay(now, actor.organization.timezone);
  const days = daysBetween(window.from, window.to < today ? window.to : today);
  const [people, work, moves, riders] = await Promise.all([
    prisma.user.findMany({ where: { restaurantId: { in: everyone }, role: { not: "SUPER_ADMIN" }, OR: [{ isActive: true }, { shifts: { some: { clockInAt: { gte: window.start, lt: window.end } } } }] }, select: { id: true, name: true, role: true, employeeCode: true, restaurantId: true, joinedAt: true, isActive: true }, orderBy: { name: "asc" } }),
    Promise.all(clocksOf(actor.branches, scope.asked).map((c) => prisma.$queryRaw<(WorkDay & { userId: string })[]>`
      SELECT s."userId", s."restaurantId" AS "branchId", to_char((s."clockInAt" AT TIME ZONE 'UTC') AT TIME ZONE ${c.timezone}, 'YYYY-MM-DD') AS day,
        SUM(COALESCE(s."totalMinutes", GREATEST(0, EXTRACT(EPOCH FROM COALESCE(s."clockOutAt", ${now}) - s."clockInAt") / 60)))::float8 AS minutes
      FROM "StaffShift" s WHERE s."restaurantId" = ANY(${c.ids}::text[]) AND s."clockInAt" >= ${c.window.start} AND s."clockInAt" < ${c.window.end} GROUP BY 1, 2, 3`)),
    prisma.staffMove.findMany({ where: { organizationId: actor.organization.id, status: "DONE" }, select: { userId: true, fromId: true, toId: true, doneAt: true, effectiveOn: true } }),
    (await deliveryReady()) ? prisma.riderProfile.findMany({ where: { restaurantId: { in: everyone }, userId: { not: null } }, select: { userId: true, payModel: true, monthlySalary: true } }) : [],
  ]);
  const shifts = Map.groupBy(work.flat(), (w) => w.userId);
  const wages = Prisma.sql`a.code IN (${ACCOUNT.salaries}, ${ACCOUNT.bonuses})`;
  const [booked] = await prisma.$queryRaw<{ amount: number | null }[]>`
    SELECT SUM(l.debit - l.credit)::float8 AS amount FROM "JournalEntry" e JOIN "JournalLine" l ON l."entryId" = e.id JOIN "FinanceAccount" a ON a.id = l."accountId"
    WHERE e."restaurantId" = ANY(${ids}::text[]) AND e.date >= ${window.start} AND e.date < ${window.end} AND ${wages}`;
  const monthly = (p: (typeof people)[number]) => {
    const rider = riders.find((r) => r.userId === p.id);
    return rider ? (["SALARY", "HYBRID"].includes(rider.payModel) ? Number(rider.monthlySalary) : 0) : DEFAULT_ROLE_BASE_SALARY_PKR[p.role] ?? 40_000;
  };
  const nameOf = new Map(actor.branches.map((b) => [b.id, b.name]));
  const rows = people.flatMap((p) => {
    const own = shifts.get(p.id) ?? [];
    const first = p.joinedAt ? localDay(p.joinedAt, actor.organization.timezone) : "";
    // Somebody who left is counted up to the last day they worked.
    const last = p.isActive ? "9999" : own.reduce((day, w) => (w.day > day ? w.day : day), "");
    const there = days.filter((d) => d >= first && d <= last);
    // A month is paid as a whole, so a period is the share of its days in a month of 30.
    const due = roundMoney((monthly(p) * Math.min(there.length, window.days >= 28 && window.days <= 31 && there.length === window.days ? 30 : there.length)) / 30);
    const parts = payrollShares(due, own, there, p.restaurantId ?? "", moves.filter((m) => m.userId === p.id).map((m) => ({ at: localDay(m.doneAt ?? m.effectiveOn, actor.organization.timezone), fromId: m.fromId, toId: m.toId })));
    const worked = Map.groupBy(own, (w) => w.branchId);
    return parts.filter((part) => ids.includes(part.branchId)).map((part) => ({ id: `${p.id}:${part.branchId}`, userId: p.id, branchId: part.branchId, name: p.name ?? "", code: p.employeeCode ?? "", role: ROLE_LABELS[p.role] ?? p.role, branch: nameOf.get(part.branchId) ?? "", home: nameOf.get(p.restaurantId ?? "") ?? "", days: worked.get(part.branchId)?.length ?? 0, hours: roundMoney((worked.get(part.branchId) ?? []).reduce((s, w) => s + w.minutes, 0) / 60), full: due, amount: part.amount }));
  });
  const totalOf = (branchId: string) => sumMoney(rows.filter((r) => r.branchId === branchId).map((r) => r.amount));
  const total = sumMoney(rows.map((r) => r.amount));
  return sheet({
    notices: [{ tone: "info", text: "A salary is shared by the days worked in each branch. The shares of one person always add up to one salary. This is a calculation for planning: what was paid is in Finance." }],
    cards: [kpi("total", "Salaries for these days", "MONEY", total, "From the monthly salary of each role, for the days of this period."), kpi("booked", "Booked wages", "MONEY", roundMoney(booked.amount ?? 0), "Salaries and bonuses in the books of the chosen branches for the same days."), kpi("people", "Employees", "NUMBER", new Set(rows.map((r) => r.userId)).size, "Somebody working in two branches counts once."), kpi("shared", "Working in several branches", "NUMBER", [...Map.groupBy(rows, (r) => r.userId).values()].filter((r) => r.length > 1).length, "Their salary is divided below.")],
    charts: [{ id: "branches", title: "Salaries by branch", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Salaries" }], rows: branches.map((b) => ({ at: b.id, label: b.name, value: totalOf(b.id) })).sort((a, b) => b.value - a.value).slice(0, 20) }],
    tables: [
      { id: "branches", title: "By branch", columns: [col("name", "Branch"), count("people", "Employees"), count("days", "Days worked"), col("hours", "Hours", "HOURS"), money("amount", "Salaries")], rows: branches.map((b) => { const own = rows.filter((r) => r.branchId === b.id); return { id: b.id, name: b.name, people: own.length, days: own.reduce((s, r) => s + r.days, 0), hours: roundMoney(own.reduce((s, r) => s + r.hours, 0)), amount: totalOf(b.id) }; }), total: { amount: total } },
      { id: "people", title: "By employee", note: actor.can("org.staff") ? `Assignments are changed under Branches, Staff.` : undefined, columns: [col("name", "Employee"), col("code", "Number"), col("role", "Role"), col("branch", "Worked in"), col("home", "Belongs to"), count("days", "Days"), col("hours", "Hours", "HOURS"), money("full", "Salary for these days"), money("amount", "Share of this branch")], rows: rows.map(({ userId, branchId, ...r }) => { void userId; void branchId; return r; }), total: { amount: total } },
    ],
    extra: { link: linkTo(scope, "/branches/staff") },
  });
}
