"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FormModal, type FormSpec, type Values } from "@/features/inventory/FormModal";
import { day, PageShell, RecordTable, Status } from "@/features/inventory/parts";
import type { ScreenProps } from "@/features/inventory/screen";
import { useQueue } from "@/features/sync/hooks";
import { sumMoney } from "@/lib/finance/money";
import { isWaiting } from "@/lib/offline/records";
import { formatCurrency } from "@/lib/utils";
import { Lines, Panel, today, useFinance, usePeriod } from "./shared";

interface Account { code: string; name: string; incoming: number; outgoing: number; balance: number }
interface Ledger {
  accounts: Account[];
  kinds: { value: string; label: string }[];
  entries: { id: string; date: string; description: string; type: string; by: string; amount: number; reversible: boolean; lines: { account: string; debit: number; credit: number }[] }[];
}

const NEEDS_FROM = ["transfer", "deposit", "drawing", "repayment", "charge", "tips", "tax"];
const NEEDS_TO = ["transfer", "deposit", "capital", "loan", "income", "opening"];

export function TransactionsScreen({ can, currency, params }: ScreenProps) {
  const { query, picker } = usePeriod();
  const { data, error, refresh, run } = useFinance<Ledger>("transactions", query);
  const [form, setForm] = useState<FormSpec | null>(null);
  const [asked, setAsked] = useState(params.add === "1");
  const money = (value: number) => formatCurrency(value, currency);

  const recordSpec = (): FormSpec => {
    const accounts = (data?.accounts ?? []).map((a) => ({ value: a.code, label: a.name }));
    const requestId = crypto.randomUUID();
    return {
      title: "Record transaction",
      initial: { kind: "transfer", date: today() },
      fields: [
        { name: "kind", label: "Type", type: "select", required: true, options: data?.kinds ?? [] },
        { name: "amount", label: `Amount (${currency})`, type: "number", required: true },
        { name: "from", label: "From account", type: "select", required: true, options: accounts, showIf: (v: Values) => NEEDS_FROM.includes(String(v.kind)) },
        { name: "to", label: "To account", type: "select", required: true, options: accounts, showIf: (v: Values) => NEEDS_TO.includes(String(v.kind)) },
        { name: "date", label: "Date", type: "date" },
        { name: "description", label: "Description", wide: true },
      ],
      onSubmit: (values) => run("record", { ...values, requestId }, "Transaction posted"),
    };
  };
  if (asked && data && can("finance.post")) {
    setAsked(false);
    setForm(recordSpec());
  }

  return (
    <PageShell title="Transactions" description="Every posting in the books. Posted entries are never edited, only reversed." onRefresh={refresh} error={error} loading={!data && !error}
      actions={<>{picker}{can("finance.post") && <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setForm(recordSpec())}>Record Transaction</Button>}</>}>
      {data && (
        <RecordTable name="Transactions" rows={data.entries} initialFilters={{}} empty="Nothing was posted in this period."
          filters={[{ label: "Source", value: (r) => r.type }]}
          columns={[
            { header: "Date", value: (r) => day(r.date) },
            { header: "Description", value: (r) => r.description },
            { header: "Accounts", value: (r) => r.lines.map((l) => `${l.debit ? "Dr" : "Cr"} ${l.account} ${l.debit || l.credit}`).join("; ") },
            { header: "Amount", value: (r) => r.amount, render: (r) => money(r.amount) },
            { header: "Source", value: (r) => r.type, render: (r) => <Status value={r.type} /> },
            { header: "By", value: (r) => r.by },
          ]}
          actions={(r) => can("finance.post") && r.reversible && (
            <Button size="sm" variant="ghost" onClick={() => setForm({
              title: "Reverse transaction", description: r.description, submitLabel: "Reverse",
              fields: [{ name: "reason", label: "Reason", required: true, wide: true }],
              onSubmit: (v) => run("reverse", { id: r.id, ...v }, "Reversed"),
            })}>Reverse</Button>
          )}
        />
      )}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}

export function AccountsScreen({ can, currency }: ScreenProps) {
  const { data, error, refresh, run } = useFinance<Ledger>("transactions", "period=this_month");
  const [form, setForm] = useState<FormSpec | null>(null);
  return (
    <PageShell title="Cash & Bank Accounts" description="Balances come from posted transactions. Moving money between your own accounts is never income or expense." onRefresh={refresh} error={error} loading={!data && !error}
      actions={can("finance.post") && <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setForm({
        title: "Add account", fields: [{ name: "name", label: "Account name", required: true, wide: true }], onSubmit: (v) => run("account", v, "Account added"),
      })}>Add Account</Button>}>
      {data && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.accounts.map((a) => (
            <Panel key={a.code} title={a.name}>
              <p className="text-2xl font-bold tabular-nums text-zinc-900">{formatCurrency(a.balance, currency)}</p>
              <Lines currency={currency} rows={[["Total incoming", a.incoming], ["Total outgoing", a.outgoing]]} />
            </Panel>
          ))}
        </div>
      )}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}

interface Session {
  id: string; cashierName: string; openedAt: string; closedAt: string | null; openingFloat: number; expected: number; counted: number | null;
  difference: number | null; cashIn: number | null; cashOut: number | null; reason: string | null; approvedBy: string | null; mine: boolean;
}

const NOTES = [5000, 1000, 500, 100, 75, 50, 20, 10];
const counted = (values: Values) => NOTES.reduce((sum, note) => sum + note * Number(values[`n${note}`] || 0), Number(values.coins || 0));

export function DrawerScreen({ can, currency }: ScreenProps) {
  const { data, error, refresh, run } = useFinance<{ open: Session | null; sessions: Session[]; restaurantId: string; offlineCash: { count: number; cash: number } }>("drawer");
  const [form, setForm] = useState<FormSpec | null>(null);
  const money = (value: number) => formatCurrency(value, currency);
  const open = data?.open;
  const { sales } = useQueue();
  // Sales that need a decision are already counted by the server.
  const here = sales.filter((s) => s.restaurantId === data?.restaurantId && isWaiting(s) && s.status !== "REVIEW" && s.cash > 0);
  const unsent = { count: here.length + (data?.offlineCash.count ?? 0), cash: sumMoney([...here.map((s) => s.cash), data?.offlineCash.cash ?? 0]) };

  const closeSpec: FormSpec = {
    title: "Close drawer",
    description: `Count the notes and coins in the drawer.${unsent.count ? ` ${money(unsent.cash)} of it was taken offline and is not in the expected amount. Send or decide those sales first, or name them as the reason.` : ""}`,
    submitLabel: "Close shift",
    fields: [
      ...NOTES.map((note) => ({ name: `n${note}`, label: `${note} notes`, type: "number" as const })),
      { name: "coins", label: "Coins and other", type: "number" },
      { name: "reason", label: "Reason for any difference", wide: true },
    ],
    summary: (v) => (
      <p className="text-sm text-zinc-700">
        Counted <b>{money(counted(v))}</b> · expected {money(open?.expected ?? 0)} · difference <b>{money(counted(v) - (open?.expected ?? 0))}</b>
      </p>
    ),
    onSubmit: (v) => run("close", {
      counted: counted(v), reason: v.reason ?? "",
      denominations: Object.fromEntries(NOTES.filter((n) => Number(v[`n${n}`])).map((n) => [n, Number(v[`n${n}`])])),
    }, "Drawer closed"),
  };

  const amountForm = (title: string, action: string, extra: Values, fields: FormSpec["fields"]) =>
    setForm({ title, fields, onSubmit: (v) => run(action, { ...extra, ...v }, "Done") });

  return (
    <PageShell title="Cash Drawer" description="Open a shift, record cash in and out, then count and close." onRefresh={refresh} error={error} loading={!data && !error}
      actions={data && (open ? <>
        <Button size="sm" variant="outline" onClick={() => amountForm("Cash in", "move", { direction: "in" }, [{ name: "amount", label: "Amount", type: "number", required: true }, { name: "description", label: "What for", required: true }])}>Cash In</Button>
        <Button size="sm" variant="outline" onClick={() => amountForm("Cash out", "move", { direction: "out" }, [{ name: "amount", label: "Amount", type: "number", required: true }, { name: "description", label: "What for", required: true }])}>Cash Out</Button>
        <Button size="sm" variant="outline" onClick={() => amountForm("Cash drop to bank", "move", { direction: "drop" }, [{ name: "amount", label: "Amount", type: "number", required: true }, { name: "description", label: "Note", required: true }])}>Cash Drop</Button>
        <Button size="sm" variant="secondary" onClick={() => setForm(closeSpec)}>Close Drawer</Button>
      </> : <Button size="sm" variant="secondary" onClick={() => amountForm("Open cash drawer", "open", {}, [{ name: "openingFloat", label: "Opening cash", type: "number", required: true }])}>Open Cash Drawer</Button>)}>
      {data && <div className="space-y-4">
        {open ? (
          <Panel title={`Open shift · ${open.cashierName}`} note={`Since ${new Date(open.openedAt).toLocaleString()}`}>
            <Lines currency={currency} rows={[["Opening cash", open.openingFloat], ["Cash received", open.cashIn], ["Cash paid out", open.cashOut], ["Expected in drawer", open.expected, true]]} />
          </Panel>
        ) : <p className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-500">The drawer is closed.</p>}
        {unsent.count > 0 && (
          <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
            {money(unsent.cash)} from {unsent.count} offline {unsent.count === 1 ? "sale is" : "sales are"} not in these amounts yet. <a href="/dashboard/sync" className="underline">Open the Sync Center</a>
          </p>
        )}
        <RecordTable name="Drawer history" rows={data.sessions} empty="No closed shifts yet."
          columns={[
            { header: "Opened", value: (s) => day(s.openedAt) },
            { header: "Cashier", value: (s) => s.cashierName },
            { header: "Float", value: (s) => s.openingFloat, render: (s) => money(s.openingFloat) },
            { header: "Expected", value: (s) => s.expected, render: (s) => money(s.expected) },
            { header: "Counted", value: (s) => s.counted, render: (s) => money(s.counted ?? 0) },
            { header: "Difference", value: (s) => s.difference, render: (s) => <span className={(s.difference ?? 0) < 0 ? "text-rose-700" : undefined}>{money(s.difference ?? 0)}</span> },
            { header: "Reason", value: (s) => s.reason },
            { header: "Approved by", value: (s) => s.approvedBy },
          ]}
          actions={(s) => !s.approvedBy && can("finance.approve") && <Button size="sm" variant="outline" onClick={() => run("approve", { id: s.id }, "Shift approved")}>Approve</Button>}
        />
      </div>}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
