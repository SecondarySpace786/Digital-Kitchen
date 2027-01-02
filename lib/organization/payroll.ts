import { fromMinor, toMinor } from "@/lib/finance/money";

export interface Weight { branchId: string; weight: number }
export interface Share { branchId: string; amount: number }

/** Splits one amount over branches so that the parts add up to it exactly, to the last paisa. */
export function splitAmount(amount: number, weights: readonly Weight[]): Share[] {
  const whole = weights.reduce((sum, w) => sum + Math.max(0, w.weight), 0);
  if (whole <= 0) return [];
  const minor = toMinor(amount);
  const parts = weights.filter((w) => w.weight > 0).map((w) => { const exact = (minor * w.weight) / whole; return { branchId: w.branchId, minor: Math.floor(exact), rest: exact - Math.floor(exact) }; });
  let left = minor - parts.reduce((sum, p) => sum + p.minor, 0);
  for (const part of [...parts].sort((a, b) => b.rest - a.rest || a.branchId.localeCompare(b.branchId))) if (left > 0) { part.minor += 1; left -= 1; }
  return parts.map((p) => ({ branchId: p.branchId, amount: fromMinor(p.minor) }));
}

export interface WorkDay { day: string; branchId: string; minutes: number }

/** Days worked per branch. A day in two branches is shared by the time spent in each, so it still counts as one day. */
export function daysPerBranch(work: readonly WorkDay[]): Weight[] {
  const days = new Map<string, number>();
  for (const own of Map.groupBy(work, (w) => w.day).values()) {
    const minutes = own.reduce((sum, w) => sum + w.minutes, 0);
    for (const w of own) days.set(w.branchId, (days.get(w.branchId) ?? 0) + (minutes > 0 ? w.minutes / minutes : 1 / own.length));
  }
  return [...days].map(([branchId, weight]) => ({ branchId, weight }));
}

export interface Move { at: string; fromId: string; toId: string }

/** Where somebody belonged on each of the days, read back from today's branch through the moves that were made. */
export function homeDays(days: readonly string[], homeNow: string, moves: readonly Move[]): Weight[] {
  const ordered = [...moves].sort((a, b) => b.at.localeCompare(a.at));
  const counts = new Map<string, number>();
  for (const day of days) {
    let branchId = homeNow;
    for (const move of ordered) if (day < move.at) branchId = move.fromId;
    counts.set(branchId, (counts.get(branchId) ?? 0) + 1);
  }
  return [...counts].map(([branchId, weight]) => ({ branchId, weight }));
}

/** Wages follow the days worked. Somebody who did not clock in, such as an owner, counts where they belonged. */
export const payrollShares = (amount: number, work: readonly WorkDay[], days: readonly string[], homeNow: string, moves: readonly Move[]) =>
  splitAmount(amount, work.length ? daysPerBranch(work) : homeDays(days, homeNow, moves));
