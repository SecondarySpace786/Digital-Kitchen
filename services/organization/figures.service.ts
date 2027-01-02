import "server-only";
import { AppError } from "@/lib/errors";
import { ACCOUNT, CHART_OF_ACCOUNTS } from "@/lib/finance/accounts";
import { roundMoney, sumMoney } from "@/lib/finance/money";
import { PERIODS, type PeriodKey } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { pnlOf, type Accounts, type Pnl } from "@/services/analytics/books.service";
import { windowOf, type Window } from "@/services/analytics/context";
import { salesByRestaurant, unbookedRows, type BookRow, type Range } from "@/services/analytics/facts.service";
import { dailyTotals, syncLedger } from "@/services/finance/ledger.service";
import type { OrgActor, OrgBranch } from "./context";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The branches a page shows: those the person may see, narrowed by what they picked. */
export function chosenBranches(branches: OrgBranch[], query: URLSearchParams) {
  const ids = (query.get("branches") ?? "").split(",").filter(Boolean);
  const [city, region] = [query.get("city"), query.get("region")];
  return branches.filter((b) => (!ids.length || ids.includes(b.id)) && (!city || b.city === city) && (!region || b.region === region));
}

export const filtersOf = (branches: OrgBranch[]) => {
  const values = (key: "city" | "region") => [...new Set(branches.map((b) => b[key]).filter((v): v is string => !!v))].sort();
  return { branches: branches.map((b) => ({ id: b.id, name: b.name, code: b.code, kind: b.kind, status: b.status, city: b.city, region: b.region })), cities: values("city"), regions: values("region") };
};

export interface Asked { key: PeriodKey; custom: { from?: string; to?: string } }

export function askedPeriod(query: URLSearchParams, fallback: PeriodKey = "today"): Asked {
  const key = query.get("period") as PeriodKey;
  const day = (name: string) => (DAY.test(query.get(name) ?? "") ? query.get(name)! : undefined);
  return { key: PERIODS.includes(key) ? key : fallback, custom: { from: day("from"), to: day("to") } };
}

/** The days of the period on the clock of the organization, for headings. Each branch is counted by its own calendar. */
export const organizationWindow = (actor: OrgActor, asked: Asked) => windowOf(asked.key, actor.organization.timezone, asked.custom);

export interface BranchClock { ids: string[]; timezone: string; window: Window }

/** Branches grouped by time zone, each with its own first and last moment of the same calendar days. */
export const clocksOf = (branches: Pick<OrgBranch, "id" | "timezone">[], asked: Asked): BranchClock[] =>
  [...Map.groupBy(branches, (b) => b.timezone)].map(([timezone, own]) => ({ ids: own.map((b) => b.id), timezone, window: windowOf(asked.key, timezone, asked.custom) }));

/** Runs at most a few jobs at once, so a large organization does not use every database connection. */
export async function inTurns<T, R>(items: readonly T[], work: (item: T) => Promise<R>, atOnce = 4): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await work(items[i]); }
  }));
  return results;
}

const FRESH_MS = 15_000;
/** Many books take longer to read, so they are also read less often. */
const FRESH_MS_PER_BRANCH = 500;
/** Clocks of the server and the database may differ a little. */
const CLOCK_MARGIN_MS = 5_000;
const synced = new Map<string, number>();
const running = new Map<string, Promise<unknown>>();

function syncOnce(id: string) {
  const at = Date.now();
  const work = running.get(id) ?? syncLedger(id).then(() => synced.set(id, at)).finally(() => running.delete(id));
  running.set(id, work);
  return work;
}

/**
 * Brings the books of several branches up to date. People who ask at the same time share the work, and books read a moment ago are left alone.
 * With exact, a branch that sent or received something since then is read again, so that both sides always agree.
 */
export async function syncBooks(ids: string[], { exact = false } = {}) {
  const fresh = Math.max(FRESH_MS, ids.length * FRESH_MS_PER_BRANCH);
  const moved = exact ? await prisma.branchEntry.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: ids } }, _max: { createdAt: true } }) : [];
  const movedAt = new Map(moved.map((m) => [m.restaurantId, m._max.createdAt!.getTime() + CLOCK_MARGIN_MS]));
  const due = ids.filter((id) => { const at = synced.get(id) ?? 0; return Date.now() - at > fresh || at < (movedAt.get(id) ?? 0); });
  await inTurns(due, async (id) => {
    // Work that began before the last movement may have missed it.
    if (exact) await running.get(id)?.catch(() => null);
    await syncOnce(id);
  });
}

const ACCOUNTS: Accounts = new Map(CHART_OF_ACCOUNTS.map((a) => [a.code, { code: a.code, name: a.name, type: a.type, isCash: !!a.isCash }]));

/** Accounts of all branches by code. An account a branch added keeps the name it has there. */
export async function accountsOfAll(ids: string[]): Promise<Accounts> {
  const own = await prisma.financeAccount.findMany({ where: { restaurantId: { in: ids }, isSystem: false }, select: { code: true, name: true, type: true, isCash: true }, distinct: ["code"] });
  return new Map([...ACCOUNTS, ...own.map((a) => [a.code, a] as const)]);
}

type Rows = (BookRow & { restaurantId: string })[];

/** Account totals per branch and day: from the books where they are open, and by the same rules from the records before that. */
export async function bookRowsOf(clock: BranchClock, range: Range): Promise<Rows> {
  const settings = await prisma.financeSettings.findMany({ where: { restaurantId: { in: clock.ids }, activatedAt: { not: null } }, select: { restaurantId: true, startDate: true } });
  const since = new Map(settings.map((s) => [s.restaurantId, s.startDate ?? new Date(0)]));
  const whole = (test: (from: Date | undefined) => boolean) => clock.ids.filter((id) => test(since.get(id)));
  const closed = whole((from) => !from || from >= range.end);
  const open = whole((from) => !!from && from <= range.start);
  const mixed = whole((from) => !!from && from > range.start && from < range.end);
  const parts = await Promise.all([
    closed.length ? unbookedRows(closed, range, clock.timezone) : [],
    open.length ? dailyTotals(open, range.start, range.end, clock.timezone) : [],
    ...mixed.flatMap((id) => [unbookedRows(id, { start: range.start, end: since.get(id)! }, clock.timezone), dailyTotals(id, since.get(id)!, range.end, clock.timezone)]),
  ]);
  return parts.flat();
}

export interface SalesFigures { orders: number; gross: number; discount: number; refund: number; net: number; averageOrder: number | null }

const addSales = (rows: { orders: number; gross: number; discount: number; refund: number }[]): SalesFigures => {
  const sum = (key: "gross" | "discount" | "refund") => sumMoney(rows.map((r) => roundMoney(r[key])));
  const orders = rows.reduce((s, r) => s + r.orders, 0);
  const [gross, discount, refund] = [sum("gross"), sum("discount"), sum("refund")];
  const net = sumMoney([gross, -discount, -refund]);
  return { orders, gross, discount, refund, net, averageOrder: orders ? roundMoney(net / orders) : null };
};

/** Figures added from their parts. Averages and percentages are worked out again, so a small branch never counts as much as a large one. */
export const totalSales = (figures: SalesFigures[]) => addSales(figures);

export const growthOf = (now: number, before: number) => (before > 0 ? roundMoney(((now - before) / before) * 100) : null);

export interface DaySales { restaurantId: string; day: string; channel: string; orders: number; net: number }

export async function salesFigures(branches: OrgBranch[], asked: Asked, which: "current" | "previous" = "current") {
  const parts = await Promise.all(clocksOf(branches, asked).map((c) => salesByRestaurant(c.ids, which === "current" ? c.window : c.window.previous, c.timezone)));
  const rows = parts.flat();
  const byBranch = Map.groupBy(rows, (r) => r.restaurantId);
  return { rows: rows as DaySales[], of: (id: string) => addSales(byBranch.get(id) ?? []), total: addSales(rows) };
}

export interface ProfitFigures { rows: Rows; accounts: Accounts; of: (id: string) => Pnl; total: Pnl }

export async function profitFigures(branches: OrgBranch[], asked: Asked, which: "current" | "previous" = "current"): Promise<ProfitFigures> {
  const ids = branches.map((b) => b.id);
  const [accounts, ...parts] = await Promise.all([accountsOfAll(ids), ...clocksOf(branches, asked).map((c) => bookRowsOf(c, which === "current" ? c.window : c.window.previous))]);
  const rows = parts.flat();
  const byBranch = Map.groupBy(rows, (r) => r.restaurantId);
  // Value moving between branches sits on an asset account, so it can never appear in these totals as a sale or a cost.
  return { rows, accounts, of: (id) => pnlOf(byBranch.get(id) ?? [], accounts), total: pnlOf(rows, accounts) };
}

export const LABOUR = [ACCOUNT.salaries, ACCOUNT.bonuses] as readonly string[];

export function assertSameCurrency(actor: OrgActor) {
  const other = actor.branches.find((b) => b.currency !== actor.organization.currency);
  if (other) throw new AppError(`${other.name} uses ${other.currency}. Figures of all branches need one currency, ${actor.organization.currency}.`, 409, "MIXED_CURRENCY");
}
