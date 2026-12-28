"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FormModal, type FormSpec, type Values } from "@/features/inventory/FormModal";
import { day, PageShell, RecordTable, Status } from "@/features/inventory/parts";
import type { ScreenProps } from "@/features/inventory/screen";
import { AGEING_BUCKETS } from "@/lib/finance/planning";
import { formatCurrency } from "@/lib/utils";
import { Lines, Panel, today, useFinance } from "./shared";

interface Expense {
  id: string; title: string; categoryCode: string; category: string; amount: number; paidAmount: number; remaining: number; date: string; dueDate: string | null;
  payee: string | null; invoiceNumber: string | null; department: string | null; notes: string | null; state: string; status: string;
  submittedBy: string | null; approvedBy: string | null; decisionNote: string | null;
  payments: { id: string; amount: number; paidAt: string; paidBy: string | null }[];
}
interface Data {
  expenses: Expense[];
  categories: { code: string; name: string }[];
  accounts: { code: string; name: string }[];
  recurring: { id: string; title: string; category: string; amount: number; frequency: string; every: number; nextDate: string; isActive: boolean }[];
}

export function ExpensesScreen({ can, currency, params }: ScreenProps) {
  const { data, error, refresh, run } = useFinance<Data>("expenses");
  const [form, setForm] = useState<FormSpec | null>(null);
  const [asked, setAsked] = useState(params.add === "1");
  const money = (value: number) => formatCurrency(value, currency);
  const categories = (data?.categories ?? []).map((c) => ({ value: c.code, label: c.name }));

  const expenseSpec = (row?: Expense): FormSpec => ({
    title: row ? "Edit expense" : "Add expense",
    initial: row
      ? { ...row, date: day(row.date), dueDate: row.dueDate ? day(row.dueDate) : "", amount: String(row.amount) }
      : { date: today() },
    submitLabel: "Submit",
    fields: [
      { name: "title", label: "Expense title", required: true },
      { name: "categoryCode", label: "Category", type: "select", required: true, options: categories },
      { name: "amount", label: `Amount (${currency})`, type: "number", required: true },
      { name: "date", label: "Expense date", type: "date", required: true },
      { name: "dueDate", label: "Due date", type: "date" },
      { name: "payee", label: "Supplier or payee" },
      { name: "invoiceNumber", label: "Invoice number" },
      { name: "department", label: "Department" },
      { name: "notes", label: "Notes", wide: true },
      { name: "draft", label: "Save as draft", type: "checkbox" },
    ],
    onSubmit: (v: Values) => run("save", { ...v, id: row?.id ?? "" }, "Expense saved"),
  });
  if (asked && data) {
    setAsked(false);
    setForm(expenseSpec());
  }

  const pay = (row: Expense): FormSpec => ({
    title: `Pay: ${row.title}`,
    description: `Still owed ${money(row.remaining)}`,
    initial: { amount: String(row.remaining) },
    fields: [
      { name: "amount", label: "Amount", type: "number", required: true },
      { name: "accountCode", label: "Paid from", type: "select", required: true, options: (data?.accounts ?? []).map((a) => ({ value: a.code, label: a.name })) },
    ],
    onSubmit: (v) => run("pay", { id: row.id, ...v }, "Payment recorded"),
  });

  const reason = (title: string, action: string, extra: Values): FormSpec => ({
    title, fields: [{ name: "note", label: "Reason", required: true, wide: true }], onSubmit: (v) => run(action, { ...extra, ...v }, "Done"),
  });

  return (
    <PageShell title="Expenses" description="Requests, approvals and payments. An expense counts when approved; paying it moves money only." onRefresh={refresh} error={error} loading={!data && !error}
      actions={data && <>
        {can("finance.approve") && <Button size="sm" variant="outline" onClick={() => setForm({
          title: "Add category", fields: [{ name: "name", label: "Category name", required: true, wide: true }], onSubmit: (v) => run("category", v, "Category added"),
        })}>Add Category</Button>}
        {can("finance.approve") && <Button size="sm" variant="outline" onClick={() => setForm({
          title: "Recurring expense", description: "A draft is created on each date. Nothing is paid automatically.",
          initial: { frequency: "MONTHLY", every: "1", nextDate: today() },
          fields: [
            { name: "title", label: "Title", required: true },
            { name: "categoryCode", label: "Category", type: "select", required: true, options: categories },
            { name: "amount", label: "Amount", type: "number", required: true },
            { name: "payee", label: "Payee" },
            { name: "frequency", label: "Repeats", type: "select", required: true, options: ["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"] },
            { name: "every", label: "Every (interval)", type: "number" },
            { name: "nextDate", label: "First date", type: "date", required: true },
          ],
          onSubmit: (v) => run("saveRecurring", v, "Schedule saved"),
        })}>Recurring</Button>}
        <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setForm(expenseSpec())}>Add Expense</Button>
      </>}>
      {data && <div className="space-y-4">
        <RecordTable name="Expenses" rows={data.expenses} empty="No expenses recorded yet."
          filters={[{ label: "Status", value: (r) => r.state }, { label: "Category", value: (r) => r.category }]}
          columns={[
            { header: "Date", value: (r) => day(r.date) },
            { header: "Title", value: (r) => r.title },
            { header: "Category", value: (r) => r.category },
            { header: "Payee", value: (r) => r.payee },
            { header: "Amount", value: (r) => r.amount, render: (r) => money(r.amount) },
            { header: "Paid", value: (r) => r.paidAmount, render: (r) => money(r.paidAmount) },
            { header: "Status", value: (r) => r.state, render: (r) => <Status value={r.state} /> },
          ]}
          actions={(r) => <>
            {["DRAFT", "PENDING_APPROVAL", "REJECTED"].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => setForm(expenseSpec(r))}>Edit</Button>}
            {can("finance.approve") && ["DRAFT", "PENDING_APPROVAL"].includes(r.status) && <>
              <Button size="sm" variant="outline" onClick={() => run("decide", { id: r.id, approve: true }, "Approved")}>Approve</Button>
              <Button size="sm" variant="ghost" onClick={() => setForm(reason("Reject expense", "decide", { id: r.id, approve: false }))}>Reject</Button>
            </>}
            {can("finance.post") && r.status === "APPROVED" && r.remaining > 0 && <Button size="sm" variant="outline" onClick={() => setForm(pay(r))}>Pay</Button>}
            {can("finance.post") && r.status === "APPROVED" && r.paidAmount === 0 && <Button size="sm" variant="ghost" onClick={() => setForm(reason("Reverse expense", "reverse", { id: r.id }))}>Reverse</Button>}
          </>}
        />
        {data.recurring.length > 0 && (
          <RecordTable name="Recurring schedules" exportable={false} rows={data.recurring}
            columns={[
              { header: "Title", value: (r) => r.title },
              { header: "Category", value: (r) => r.category },
              { header: "Amount", value: (r) => r.amount, render: (r) => money(r.amount) },
              { header: "Repeats", value: (r) => `${r.frequency.toLowerCase()} ×${r.every}` },
              { header: "Next", value: (r) => (r.isActive ? day(r.nextDate) : "Stopped") },
            ]}
            actions={(r) => r.isActive && can("finance.approve") && <Button size="sm" variant="ghost" onClick={() => run("stopRecurring", { id: r.id }, "Stopped")}>Stop</Button>}
          />
        )}
      </div>}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}

function Ageing({ rows, currency }: { rows: { bucket: string; remaining: number }[]; currency: string }) {
  return (
    <Panel title="Ageing">
      <Lines currency={currency} rows={[
        ...AGEING_BUCKETS.map((bucket): [string, number] => [bucket, rows.filter((r) => r.bucket === bucket).reduce((s, r) => s + r.remaining, 0)]),
        ["Total outstanding", rows.reduce((s, r) => s + r.remaining, 0), true],
      ]} />
    </Panel>
  );
}

export function ReceivableScreen({ currency }: ScreenProps) {
  const { data, error, refresh } = useFinance<{ rows: { id: string; orderNumber: string; name: string | null; phone: string | null; total: number; paid: number; remaining: number; at: string; days: number; bucket: string }[] }>("receivable");
  const money = (value: number) => formatCurrency(value, currency);
  return (
    <PageShell title="Accounts Receivable" description="Served bills not yet paid in full. Collect them on the Payments page." onRefresh={refresh} error={error} loading={!data && !error}>
      {data && <div className="space-y-4">
        <Ageing rows={data.rows} currency={currency} />
        <RecordTable name="Customer outstanding" rows={data.rows} empty="Nobody owes you money."
          columns={[
            { header: "Bill", value: (r) => r.orderNumber },
            { header: "Customer", value: (r) => r.name },
            { header: "Phone", value: (r) => r.phone },
            { header: "Served", value: (r) => day(r.at) },
            { header: "Total", value: (r) => r.total, render: (r) => money(r.total) },
            { header: "Paid", value: (r) => r.paid, render: (r) => money(r.paid) },
            { header: "Remaining", value: (r) => r.remaining, render: (r) => money(r.remaining) },
            { header: "Ageing", value: (r) => r.bucket },
          ]} />
      </div>}
    </PageShell>
  );
}

export function PayableScreen({ currency }: ScreenProps) {
  const { data, error, refresh } = useFinance<{ rows: { id: string; kind: string; name: string; reference: string; amount: number; paid: number; remaining: number; overdue: number; dueDate: string | null; bucket: string }[] }>("payable");
  const money = (value: number) => formatCurrency(value, currency);
  return (
    <PageShell title="Accounts Payable" description="What you owe suppliers and on approved expenses. Pay suppliers on the Suppliers page." onRefresh={refresh} error={error} loading={!data && !error}>
      {data && <div className="space-y-4">
        <Ageing rows={data.rows} currency={currency} />
        <RecordTable name="Payables" rows={data.rows} empty="You owe nothing."
          filters={[{ label: "Type", value: (r) => r.kind }]}
          columns={[
            { header: "Type", value: (r) => r.kind },
            { header: "Name", value: (r) => r.name },
            { header: "Invoice", value: (r) => r.reference },
            { header: "Total", value: (r) => r.amount, render: (r) => money(r.amount) },
            { header: "Paid", value: (r) => r.paid, render: (r) => money(r.paid) },
            { header: "Remaining", value: (r) => r.remaining, render: (r) => money(r.remaining) },
            { header: "Overdue", value: (r) => r.overdue, render: (r) => money(r.overdue) },
            { header: "Due", value: (r) => day(r.dueDate) },
          ]} />
      </div>}
    </PageShell>
  );
}
