"use client";

import { sizedImage } from "@/lib/image-url";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useUrlParam } from "@/components/navigation/useUrlParam";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { downloadCsv, downloadXlsx } from "@/features/inventory/export";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { day, PageShell, RecordTable, Status } from "@/features/inventory/parts";
import type { ScreenProps } from "@/features/inventory/screen";
import { breakEven } from "@/lib/finance/planning";
import { formatCurrency } from "@/lib/utils";
import type { balanceSheet, cashFlow, profitAndLoss, trialBalance } from "@/lib/finance/statements";
import { Lines, Panel, today, useFinance, usePeriod } from "./shared";

interface Statements {
  activated: true;
  pnl: ReturnType<typeof profitAndLoss>;
  sheet: ReturnType<typeof balanceSheet>;
  trial: ReturnType<typeof trialBalance>;
  flow: ReturnType<typeof cashFlow>;
}

const list = (rows: { name: string; amount: number }[]): [string, number][] => rows.map((r) => [r.name, r.amount]);

export function StatementsScreen({ currency }: ScreenProps) {
  const { query, picker } = usePeriod();
  const { data, error, refresh } = useFinance<Statements>("statements", query);
  return (
    <PageShell title="Profit & Loss" description="Statements built from the ledger. The balance sheet and trial balance are as of the last day shown." onRefresh={refresh} error={error} loading={!data && !error}
      actions={<>{picker}<Button size="sm" variant="outline" onClick={() => window.print()}>Print / PDF</Button></>}>
      {data && <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Profit and Loss">
          <Lines currency={currency} rows={[
            ...list(data.pnl.sales), ["Gross sales", data.pnl.grossSales, true], ["Less discounts", -data.pnl.discounts], ["Less sales returns", -data.pnl.salesReturns],
            ["Net sales", data.pnl.netSales, true], ...list(data.pnl.costRows), ["Cost of goods sold", data.pnl.cogs, true], ["Gross profit", data.pnl.grossProfit, true],
            ...list(data.pnl.expenseRows), ["Operating expenses", data.pnl.operatingExpenses, true], ["Operating profit", data.pnl.operatingProfit, true],
            ["Other income", data.pnl.otherIncome], ["Income tax", -data.pnl.incomeTax], ["Net profit", data.pnl.netProfit, true],
          ]} />
          <p className="mt-2 text-xs text-zinc-500">Gross margin {data.pnl.grossMargin ?? "—"}% · Net margin {data.pnl.netMargin ?? "—"}%</p>
        </Panel>
        <div className="space-y-4">
          <Panel title="Balance Sheet" note={data.sheet.balanced ? "Assets equal liabilities plus equity." : "Warning: the balance sheet does not balance."}>
            <Lines currency={currency} rows={[
              ...list(data.sheet.assets), ["Total assets", data.sheet.totalAssets, true], ...list(data.sheet.liabilities), ["Total liabilities", data.sheet.totalLiabilities, true],
              ...list(data.sheet.equity), ["Total equity", data.sheet.totalEquity, true],
            ]} />
          </Panel>
          <Panel title="Cash Flow">
            <Lines currency={currency} rows={[
              ["Opening cash", data.flow.opening], ["Operating activities", data.flow.operating], ["Investing activities", data.flow.investing],
              ["Financing activities", data.flow.financing], ["Net movement", data.flow.net, true], ["Closing cash", data.flow.closing, true],
            ]} />
          </Panel>
        </div>
        <Panel title="Trial Balance" note={data.trial.balanced ? "Debits equal credits." : "Warning: debits and credits differ."}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-zinc-500"><th className="py-1">Account</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead>
            <tbody className="divide-y divide-zinc-100">
              {[...data.trial.rows, { code: "total", name: "Total", debit: data.trial.debit, credit: data.trial.credit }].map((r) => (
                <tr key={r.code} className={r.code === "total" ? "font-bold" : undefined}>
                  <td className="py-1 text-zinc-700">{r.name}</td>
                  <td className="text-right tabular-nums">{r.debit ? formatCurrency(r.debit, currency) : ""}</td>
                  <td className="text-right tabular-nums">{r.credit ? formatCurrency(r.credit, currency) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>}
    </PageShell>
  );
}

interface Dish {
  id: string; imageUrl: string | null; name: string; category: string; price: number; recipeCost: number | null; packaging: number; cost: number | null;
  unitProfit: number | null; margin: number | null; foodCost: number | null; quantity: number; revenue: number; totalProfit: number | null; kind: string; suggested: number | null;
}

export function MenuProfitScreen({ currency }: ScreenProps) {
  const { query, picker } = usePeriod();
  const [target, setTarget] = useState("60");
  const { data, error, refresh } = useFinance<{ rows: Dish[] }>("menu-profit", `${query}&target=${Number(target) || 0}`);
  const money = (value: number | null) => (value === null ? "Missing" : formatCurrency(value, currency));
  return (
    <PageShell title="Menu Profitability" description="Costs are estimates at today's ingredient prices. Actual cost for a period is the cost of goods in Profit & Loss." onRefresh={refresh} error={error} loading={!data && !error}
      actions={<>{picker}<label className="flex items-center gap-1 text-xs text-zinc-600">Target margin %
        <input type="number" min={0} max={95} value={target} onChange={(e) => setTarget(e.target.value)} className="h-9 w-16 rounded-xl border border-zinc-200 bg-white px-2" /></label></>}>
      {data && (
        <RecordTable name="Menu profitability" rows={data.rows} empty="No dishes yet."
          filters={[{ label: "Class", value: (r) => r.kind }, { label: "Category", value: (r) => r.category }]}
          columns={[
            { header: "Dish", value: (r) => r.name, render: (r) => (
              <span className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.imageUrl && <img src={sizedImage(r.imageUrl, 160)} loading="lazy" alt="" className="h-8 w-8 rounded-lg object-cover" />}{r.name}
              </span>
            ) },
            { header: "Category", value: (r) => r.category },
            { header: "Price", value: (r) => r.price, render: (r) => money(r.price) },
            { header: "Recipe", value: (r) => r.recipeCost, render: (r) => money(r.recipeCost) },
            { header: "Packaging", value: (r) => r.packaging, render: (r) => money(r.packaging) },
            { header: "Direct cost", value: (r) => r.cost, render: (r) => money(r.cost) },
            { header: "Profit / unit", value: (r) => r.unitProfit, render: (r) => money(r.unitProfit) },
            { header: "Margin %", value: (r) => r.margin },
            { header: "Food cost %", value: (r) => r.foodCost },
            { header: "Sold", value: (r) => r.quantity },
            { header: "Revenue", value: (r) => r.revenue, render: (r) => money(r.revenue) },
            { header: "Total profit", value: (r) => r.totalProfit, render: (r) => money(r.totalProfit) },
            { header: "Suggested price", value: (r) => r.suggested, render: (r) => money(r.suggested) },
            { header: "Class", value: (r) => r.kind, render: (r) => <Status value={r.kind} /> },
          ]} />
      )}
      <p className="text-xs text-zinc-500">Suggested price = direct cost ÷ (1 − target margin). Menu prices are only changed by you, in Menu & Combos.</p>
    </PageShell>
  );
}

const BREAK_EVEN = [
  ["fixedCosts", "Monthly fixed costs"], ["variablePercent", "Variable cost %"], ["orderValue", "Average order value"],
  ["operatingDays", "Operating days"], ["dailyOrders", "Expected daily orders"],
] as const;

function BreakEven({ currency }: { currency: string }) {
  const [input, setInput] = useState({ fixedCosts: "300000", variablePercent: "40", orderValue: "1200", operatingDays: "30", dailyOrders: "20" });
  const result = breakEven(Object.fromEntries(Object.entries(input).map(([k, v]) => [k, Number(v)])) as Parameters<typeof breakEven>[0]);
  return (
    <Panel title="Break-even calculator" note="An estimate from the figures you enter.">
      <div className="grid gap-3 sm:grid-cols-5">
        {BREAK_EVEN.map(([name, label]) => <Input key={name} type="number" min={0} label={label} value={input[name]} onChange={(e) => setInput({ ...input, [name]: e.target.value })} />)}
      </div>
      {result ? (
        <div className="mt-3">
          <Lines currency={currency} rows={[["Required monthly sales", result.monthlySales, true], ["Required daily sales", result.dailySales]]} />
          <p className="mt-2 text-sm text-zinc-700">Required daily orders: <b>{result.dailyOrders}</b> · Margin of safety: <b>{result.marginOfSafety ?? "—"}%</b></p>
        </div>
      ) : <p className="mt-3 text-xs text-rose-700">Variable cost must be below 100% and the other figures above zero.</p>}
    </Panel>
  );
}

interface Budget { id: string; name: string; account: string; from: string; to: string; amount: number; spent: number; remaining: number; used: number; projected: number; state: string }

export function BudgetsScreen({ can, currency }: ScreenProps) {
  const { data, error, refresh, run } = useFinance<{ rows: Budget[]; accounts: { code: string; name: string }[] }>("budgets");
  const [form, setForm] = useState<FormSpec | null>(null);
  const money = (value: number) => formatCurrency(value, currency);
  return (
    <PageShell title="Budgets" description="Warnings start at 70%, 85% and 100% of a budget." onRefresh={refresh} error={error} loading={!data && !error}
      actions={can("finance.settings") && data && <Button size="sm" variant="secondary" onClick={() => setForm({
        title: "Add budget", initial: { startDate: `${today().slice(0, 7)}-01`, endDate: today() },
        fields: [
          { name: "name", label: "Name", required: true },
          { name: "accountCode", label: "Budget for", type: "select", required: true, options: data.accounts.map((a) => ({ value: a.code, label: a.name })) },
          { name: "amount", label: "Amount", type: "number", required: true },
          { name: "startDate", label: "From", type: "date", required: true },
          { name: "endDate", label: "To", type: "date", required: true },
        ],
        onSubmit: (v) => run("save", v, "Budget saved"),
      })}>Add Budget</Button>}>
      {data && <div className="space-y-4">
        <RecordTable name="Budgets" rows={data.rows} empty="No budgets set."
          columns={[
            { header: "Name", value: (r) => r.name },
            { header: "Account", value: (r) => r.account },
            { header: "Period", value: (r) => `${r.from} to ${r.to}` },
            { header: "Budget", value: (r) => r.amount, render: (r) => money(r.amount) },
            { header: "Spent", value: (r) => r.spent, render: (r) => money(r.spent) },
            { header: "Remaining", value: (r) => r.remaining, render: (r) => money(r.remaining) },
            { header: "Used %", value: (r) => r.used },
            { header: "Projected", value: (r) => r.projected, render: (r) => money(r.projected) },
            { header: "State", value: (r) => r.state, render: (r) => <Status value={r.state} /> },
          ]}
          actions={(r) => can("finance.settings") && <Button size="sm" variant="ghost" onClick={() => run("remove", { id: r.id }, "Removed")}>Remove</Button>} />
        <BreakEven currency={currency} />
      </div>}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}

interface Report { list: { value: string; label: string }[]; title: string; name: string; currency: string; period: { from: string; to: string }; generatedAt: string; columns: string[]; rows: (string | number)[][] }

export function ReportsScreen({ params }: ScreenProps) {
  const { query, picker } = usePeriod();
  const [report, setReport] = useUrlParam("report", params.report ?? "profit_loss");
  const { data, error, refresh } = useFinance<Report>("reports", `${query}&report=${report}`);
  const heading = data ? [`${data.name} · ${data.title}`, `${data.period.from} to ${data.period.to} · ${data.currency}`] : [];
  const file = data ? `${data.title}-${data.period.from}-${data.period.to}` : "report";
  const rows = () => [...data!.rows, [], ...heading.map((line) => [line]), [`Generated ${new Date(data!.generatedAt).toLocaleString()}`]];
  return (
    <PageShell title="Financial Reports" description="Preview any report, then export or print it." onRefresh={refresh} error={error} loading={!data && !error}
      actions={<>
        <select aria-label="Report" value={report} onChange={(e) => setReport(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700">
          {data?.list.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        {picker}
        <Button size="sm" variant="outline" disabled={!data} onClick={() => downloadCsv(file, data!.columns, rows())}>CSV</Button>
        <Button size="sm" variant="outline" disabled={!data} onClick={() => downloadXlsx(file, data!.columns, rows())}>Excel</Button>
        <Button size="sm" variant="outline" onClick={() => window.print()}>Print / PDF</Button>
      </>}>
      {data && (
        <Panel title={heading[0]} note={`${heading[1]} · generated ${new Date(data.generatedAt).toLocaleString()}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">{data.columns.map((c) => <th key={c} className="py-1.5 pr-3">{c}</th>)}</tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {data.rows.length === 0 && <tr><td className="py-3 text-xs text-zinc-500" colSpan={data.columns.length}>No records in this period.</td></tr>}
                {data.rows.slice(0, 500).map((row, i) => (
                  <tr key={i}>{row.map((cell, j) => <td key={j} className="py-1.5 pr-3 tabular-nums text-zinc-700">{typeof cell === "number" ? cell.toLocaleString() : cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.rows.length > 500 && <p className="mt-2 text-xs text-zinc-500">Showing 500 of {data.rows.length}. Export to see all.</p>}
        </Panel>
      )}
    </PageShell>
  );
}

interface Settings {
  currency: string; activatedAt: string | null; startDate: string | null; lockedThrough: string | null; managerApprovalLimit: number;
  preview: { groups: { type: string; records: number; amount: number }[]; uncosted: number } | null;
}

export function FinanceSettingsScreen({ currency }: ScreenProps) {
  const [since, setSince] = useState("");
  const { data, error, refresh, run } = useFinance<Settings>("settings", since ? `since=${since}` : "");
  const [form, setForm] = useState<FormSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const activate = async () => {
    setBusy(true);
    await run("activate", { since }, "Finance is on");
    router.push("/dashboard/finance");
  };

  return (
    <PageShell title="Financial Settings" description="Switch finance on, close periods and set approval limits." onRefresh={refresh} error={error} loading={!data && !error}>
      {data && (data.preview ? (
        <Panel title="Activate finance" note="Review what will be copied into the books from your existing records. Nothing is changed until you activate.">
          <div className="max-w-xs"><Input type="date" label="Include records from (blank = all)" value={since} onChange={(e) => setSince(e.target.value)} /></div>
          <table className="mt-3 w-full max-w-lg text-sm">
            <thead><tr className="text-left text-xs text-zinc-500"><th>Record</th><th className="text-right">Count</th><th className="text-right">Value</th></tr></thead>
            <tbody className="divide-y divide-zinc-100">
              {data.preview.groups.length === 0 && <tr><td colSpan={3} className="py-2 text-xs text-zinc-500">No past records. The books start empty.</td></tr>}
              {data.preview.groups.map((g) => (
                <tr key={g.type}><td className="py-1.5 capitalize">{g.type.replaceAll("_", " ").toLowerCase()}</td><td className="text-right tabular-nums">{g.records}</td><td className="text-right tabular-nums">{formatCurrency(g.amount, currency)}</td></tr>
              ))}
            </tbody>
          </table>
          {data.preview.uncosted > 0 && <p className="mt-2 text-xs text-amber-700">{data.preview.uncosted} ingredient uses have no recorded cost. They are left out, not guessed.</p>}
          <p className="mt-2 text-xs text-zinc-500">Cash already in your accounts is not known from past records. Add it afterwards as an opening balance.</p>
          <Button className="mt-3" variant="secondary" isLoading={busy} onClick={activate}>Activate finance</Button>
        </Panel>
      ) : (
        <Panel title="Books are active" note={data.startDate ? `Records from ${day(data.startDate)}` : "All past records included"}>
          <p className="text-sm text-zinc-700">Closed through: <b>{data.lockedThrough ? day(data.lockedThrough) : "nothing closed"}</b></p>
          <p className="text-sm text-zinc-700">Manager approval limit: <b>{formatCurrency(data.managerApprovalLimit, currency)}</b></p>
          <Button className="mt-3" size="sm" variant="secondary" onClick={() => setForm({
            title: "Financial settings",
            initial: { lockedThrough: data.lockedThrough ? day(data.lockedThrough) : "", managerApprovalLimit: String(data.managerApprovalLimit) },
            fields: [
              { name: "lockedThrough", label: "Close books through", type: "date", hint: "Nothing can be dated on or before this day. Blank reopens." },
              { name: "managerApprovalLimit", label: "Manager approval limit", type: "number", required: true },
            ],
            onSubmit: (v) => run("save", v),
          })}>Change</Button>
        </Panel>
      ))}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
