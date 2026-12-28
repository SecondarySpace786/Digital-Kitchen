import "server-only";
import { can } from "@/lib/access";
import { isFinanceQuestion, periodAsked } from "@/lib/finance/questions";
import { formatCurrency } from "@/lib/utils";
import type { Actor } from "./context";
import { financeOverview } from "./reports.service";

/** Read-only answers from the books; null when the question is not about money or finance is off. */
export async function answerFinance(actor: Actor, question: string) {
  if (!can(actor, "finance.view") || !isFinanceQuestion(question)) return null;
  const data = await financeOverview(actor, new URLSearchParams({ period: periodAsked(question) }));
  if (!data.activated) return null;
  const money = (value: number) => formatCurrency(value, data.currency);
  return {
    reply: `From the books, ${data.period.from} to ${data.period.to}:`,
    metrics: [
      { label: "Net sales", value: money(data.kpis.netSales.value) },
      { label: "Expenses", value: money(data.kpis.operatingExpenses.value) },
      { label: "Gross profit", value: money(data.kpis.grossProfit.value) },
      { label: "Net profit", value: money(data.kpis.netProfit.value) },
    ],
    details: [
      { title: "Cash and bank", badge: money(data.position.cash + data.position.bank) },
      { title: "Owed to you", badge: money(data.position.receivables) },
      { title: "You owe suppliers and bills", badge: money(data.position.supplierPayables + data.position.outstandingBills) },
      ...data.charts.expenses.slice(0, 3).map((e) => ({ title: `Expense: ${e.label}`, badge: money(e.value) })),
    ],
    action: { label: "Open Financial Overview", href: "/dashboard/finance" },
  };
}
