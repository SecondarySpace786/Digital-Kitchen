"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { PageShell, RecordTable, Stat } from "@/features/inventory/parts";
import { FUNDS_STATUSES, type FundsStep } from "@/lib/organization/funds";
import { formatCurrency } from "@/lib/utils";
import type { fundsResource } from "@/services/organization/funds.service";
import { at, StatusPill, useOffice, type Read, type ScreenProps } from "./shared";

type Data = Read<typeof fundsResource>;
type Row = Data["rows"][number];
const LABELS: Record<FundsStep, string> = { approve: "Approve and send", reject: "Reject", cancel: "Cancel", receive: "Confirm arrival", settle: "Settle" };

export function FundsScreen({ currency, permissions }: ScreenProps) {
  const { data, error, stale, refresh, run } = useOffice<Data>("funds");
  const [form, setForm] = useState<FormSpec | null>(null);
  const names = data?.branches.map((b) => ({ value: b.id, label: b.name })) ?? [];
  const accounts = (key: string) => (values: Record<string, unknown>) => (data?.branches.find((b) => b.id === values[key])?.accounts ?? []).map((a) => ({ value: a.code, label: a.name }));

  const ask = () => setForm({
    title: "Money between branches", description: "This is not income or an expense. Both branches keep it as a balance with each other.", submitLabel: "Send for approval",
    fields: [
      { name: "fromId", label: "From branch", type: "select", required: true, options: names }, { name: "toId", label: "To branch", type: "select", required: true, options: (v) => names.filter((n) => n.value !== v.fromId) },
      { name: "fromAccount", label: "Out of", type: "select", required: true, options: accounts("fromId") }, { name: "toAccount", label: "Into", type: "select", required: true, options: accounts("toId") },
      { name: "amount", label: `Amount, ${currency}`, type: "number", required: true }, { name: "reference", label: "Reference" }, { name: "purpose", label: "What it is for", required: true, wide: true }, { name: "note", label: "Note", wide: true },
    ],
    onSubmit: (v) => run("request", { ...v, amount: Number(v.amount) }, "Sent for approval"),
  });
  const step = (row: Row, action: FundsStep) => setForm({
    title: `${LABELS[action]}: ${row.number}`, description: `${formatCurrency(row.amount, currency)} from ${row.from} to ${row.to}`, submitLabel: LABELS[action], initial: action === "receive" ? { amount: row.amount } : {},
    fields: action === "approve" ? [{ name: "reference", label: "Bank reference or voucher" }, { name: "note", label: "Note" }]
      : action === "receive" ? [{ name: "amount", label: "Amount that arrived", type: "number", required: true }, { name: "note", label: "Note" }]
        : action === "settle" ? [{ name: "outcome", label: "What happened to the rest", type: "select", required: true, options: [{ value: "ARRIVED", label: "It arrived after all" }, { value: "RETURNED", label: "It went back to the sender" }, { value: "LOST", label: "It is lost" }] }, { name: "note", label: "What was found out", required: true, wide: true }]
          : [{ name: "note", label: "Reason", required: action === "reject", wide: true }],
    onSubmit: (v) => run(action, { id: row.id, ...v, ...(action === "receive" && { amount: Number(v.amount) }) }, "Saved"),
  });

  return (
    <PageShell title="Money Between Branches" description="Cash and bank transfers inside the organization" onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data && data.branches.length > 1 && permissions.includes("funds.request") && <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={ask}>New transfer</Button>}>
      {data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3"><Stat title="On the way" value={formatCurrency(data.moving, currency)} /><Stat title="Waiting for approval" value={data.rows.filter((r) => r.status === "REQUESTED").length} /><Stat title="Differences" value={data.rows.filter((r) => r.status === "DISPUTED").length} /></div>
        <RecordTable name="Money between branches" rows={data.rows} empty="No money was moved between branches yet." filters={[{ label: "Status", value: (r) => FUNDS_STATUSES[r.status as keyof typeof FUNDS_STATUSES].label }, { label: "From", value: (r) => r.from ?? "" }, { label: "To", value: (r) => r.to ?? "" }]}
          columns={[
            { header: "Number", value: (r) => r.number, render: (r) => <><b className="text-zinc-900">{r.number}</b><span className="block text-[11px] text-zinc-500">{at(r.createdAt)}</span></> },
            { header: "From", value: (r) => r.from ?? "", render: (r) => <>{r.from}<span className="block text-[11px] text-zinc-500">{r.fromAccountName}</span></> }, { header: "To", value: (r) => r.to ?? "", render: (r) => <>{r.to}<span className="block text-[11px] text-zinc-500">{r.toAccountName}</span></> },
            { header: "Amount", value: (r) => r.amount, render: (r) => <span className="tabular-nums">{formatCurrency(r.amount, currency)}{r.received !== null && r.received !== r.amount && <span className="block text-[11px] text-rose-700">{formatCurrency(r.received, currency)} arrived</span>}</span> },
            { header: "For", value: (r) => r.purpose, render: (r) => <>{r.purpose}{r.reference && <span className="block text-[11px] text-zinc-500">{r.reference}</span>}</> }, { header: "Status", value: (r) => r.status, render: (r) => <StatusPill list={FUNDS_STATUSES} value={r.status} /> },
          ]}
          actions={(r) => <div className="flex flex-wrap justify-end gap-1.5">{(r.steps as FundsStep[]).map((s) => <Button key={s} size="sm" variant={s === "reject" || s === "cancel" ? "ghost" : "outline"} onClick={() => step(r, s)}>{LABELS[s]}</Button>)}</div>} />
      </>}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
