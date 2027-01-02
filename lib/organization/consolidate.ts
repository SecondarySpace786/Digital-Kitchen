import { ACCOUNT } from "@/lib/finance/accounts";
import { sumMoney } from "@/lib/finance/money";
import { balanceSheet, type Balance } from "@/lib/finance/statements";

export interface BranchBalances { branchId: string; balances: Balance[] }

const netOf = (balances: readonly Balance[]) => sumMoney(balances.filter((b) => b.code === ACCOUNT.interbranch).flatMap((b) => [b.debit, -b.credit]));

/**
 * One balance sheet for several branches. What branches owe each other cancels out.
 * Whatever is left over has left one branch and not arrived in the other yet, and still belongs to the organization.
 */
export function consolidate(branches: readonly BranchBalances[]) {
  const merged = [...Map.groupBy(branches.flatMap((b) => b.balances), (b) => b.code).values()].map((own) => ({ ...own[0], debit: sumMoney(own.map((b) => b.debit)), credit: sumMoney(own.map((b) => b.credit)) }));
  const between = branches.map((b) => ({ branchId: b.branchId, amount: netOf(b.balances) }));
  const remaining = sumMoney(between.map((b) => b.amount));
  const owed = sumMoney(between.map((b) => Math.max(0, b.amount)));
  const owing = sumMoney(between.map((b) => Math.max(0, -b.amount)));
  return { sheet: balanceSheet(merged), between, remaining, eliminated: Math.min(owed, owing) };
}
