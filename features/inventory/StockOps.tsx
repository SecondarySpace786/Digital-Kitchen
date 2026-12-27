"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatQuantity, UNITS } from "@/lib/inventory/units";
import { expiryStatus } from "@/lib/inventory/rules";
import { formatCurrency } from "@/lib/utils";
import { FormModal, type Field, type FormSpec, type Values } from "./FormModal";
import { day, label, PageShell, RecordTable, Status } from "./parts";
import type { ScreenProps } from "./screen";
import { useResource } from "./useResource";

type Item = { id: string; name: string; baseUnit: string; purchaseUnit: string };
type Named = { id: string; name: string };

const choose = (rows: Named[]) => rows.map((r) => ({ value: r.id, label: r.name }));
const amountFields = (items: Item[]): Field[] => [
  { name: "ingredientId", label: "Ingredient", type: "select", required: true, options: choose(items) },
  { name: "quantity", label: "Quantity", type: "number", required: true },
  { name: "unit", label: "Unit", type: "select", required: true, options: UNITS },
];

type Movement = { id: string; ingredient: string; baseUnit: string; type: string; quantity: number; previous: number; balance: number; cost: number | null; reason: string | null; by: string | null; at: string };

export function Movements({ currency, params }: ScreenProps) {
  const { data, error, refresh } = useResource<{ rows: Movement[] }>("movements");
  return (
    <PageShell title="Stock Movements" description="Every change to stock, newest first." onRefresh={refresh} error={error} loading={!data}>
      {data && (
        <RecordTable name="Stock movements" rows={data.rows} initialFilters={params.type ? { Type: params.type } : undefined}
          filters={[{ label: "Type", value: (r) => r.type }, { label: "Ingredient", value: (r) => r.ingredient }, { label: "Employee", value: (r) => r.by ?? "" }, { label: "Date", value: (r) => day(r.at) }]}
          columns={[
            { header: "When", value: (r) => r.at.slice(0, 16).replace("T", " ") },
            { header: "Ingredient", value: (r) => r.ingredient },
            { header: "Type", value: (r) => r.type, render: (r) => <span className="capitalize">{label(r.type)}</span> },
            { header: "Previous", value: (r) => r.previous, render: (r) => formatQuantity(r.previous, r.baseUnit) },
            { header: "Change", value: (r) => r.quantity, render: (r) => <span className={r.quantity < 0 ? "text-rose-600" : "text-emerald-700"}>{formatQuantity(r.quantity, r.baseUnit)}</span> },
            { header: "New", value: (r) => r.balance, render: (r) => formatQuantity(r.balance, r.baseUnit) },
            { header: "Cost", value: (r) => r.cost, render: (r) => (r.cost === null ? "Hidden" : formatCurrency(r.cost, currency)) },
            { header: "Reason", value: (r) => r.reason },
            { header: "By", value: (r) => r.by },
          ]}
        />
      )}
    </PageShell>
  );
}

type Adjustment = { id: string; ingredient: string; baseUnit: string; quantity: number; type: string; reason: string; status: string; requestedBy: string | null; decidedBy: string | null; at: string };

export function Adjustments({ can, params }: ScreenProps) {
  const { data, error, refresh, run } = useResource<{ rows: Adjustment[]; ingredients: Item[]; locations: Named[] }>("adjustments");
  const [adding, setAdding] = useState(!!params.add);
  const [transfer, setTransfer] = useState(false);

  const adjustForm = (lists: NonNullable<typeof data>): FormSpec => ({
    title: "Stock adjustment",
    initial: { type: "STOCK_IN", direction: "add" },
    onSubmit: (values) => run("create", values, "Stock updated"),
    fields: [
      { name: "type", label: "What happened", type: "select", required: true, options: [
        { value: "STOCK_IN", label: "Stock in" }, { value: "STOCK_OUT", label: "Stock out" }, { value: "CORRECTION", label: "Correction" },
      ] },
      { name: "direction", label: "Correct by", type: "select", required: true, showIf: (v) => v.type === "CORRECTION", options: [{ value: "add", label: "Adding" }, { value: "remove", label: "Removing" }] },
      ...amountFields(lists.ingredients),
      { name: "locationId", label: "Location", type: "select", options: choose(lists.locations) },
      { name: "reason", label: "Reason", required: true, wide: true },
    ],
  });
  const transferForm = (lists: NonNullable<typeof data>): FormSpec => ({
    title: "Transfer between locations",
    onSubmit: (values) => run("transfer", values, "Stock transferred"),
    fields: [
      ...amountFields(lists.ingredients),
      { name: "fromId", label: "From", type: "select", options: choose(lists.locations), hint: "None means unassigned stock" },
      { name: "toId", label: "To", type: "select", required: true, options: choose(lists.locations) },
    ],
  });

  return (
    <PageShell title="Stock Adjustments" description="Manual stock in, stock out, corrections and transfers." onRefresh={refresh} error={error} loading={!data}
      actions={<><Button size="sm" variant="secondary" onClick={() => setAdding(true)}>New Adjustment</Button><Button size="sm" variant="outline" onClick={() => setTransfer(true)}>Transfer</Button></>}>
      {data && (
        <>
          <RecordTable name="Adjustments" rows={data.rows} filters={[{ label: "Status", value: (r) => r.status }]}
            columns={[
              { header: "When", value: (r) => day(r.at) },
              { header: "Ingredient", value: (r) => r.ingredient },
              { header: "Change", value: (r) => r.quantity, render: (r) => formatQuantity(r.quantity, r.baseUnit) },
              { header: "Reason", value: (r) => r.reason },
              { header: "Requested by", value: (r) => r.requestedBy },
              { header: "Decided by", value: (r) => r.decidedBy },
              { header: "Status", value: (r) => r.status, render: (r) => <Status value={r.status} /> },
            ]}
            actions={(r) => r.status === "PENDING" && can("inventory.approve") && (
              <>
                <Button size="sm" variant="outline" onClick={() => void run("decide", { id: r.id, approve: true }, "Approved")}>Approve</Button>
                <Button size="sm" variant="ghost" onClick={() => void run("decide", { id: r.id, approve: false }, "Rejected")}>Reject</Button>
              </>
            )}
          />
          {adding && <FormModal spec={adjustForm(data)} onClose={() => setAdding(false)} />}
          {transfer && <FormModal spec={transferForm(data)} onClose={() => setTransfer(false)} />}
        </>
      )}
    </PageShell>
  );
}

type Batch = { id: string; ingredientId: string; ingredient: string; baseUnit: string; batchNumber: string | null; supplier: string | null; location: string | null; received: number; remaining: number; receivedAt: string; manufacturedAt: string | null; expiresAt: string | null; cost: number | null };

export function Expiry({ can, currency }: ScreenProps) {
  const { data, error, refresh, run } = useResource<{ rows: Batch[]; warningDays: number }>("expiry");
  const [now] = useState(() => new Date());
  const [days, setDays] = useState<number | null>(null);
  const warning = days ?? data?.warningDays ?? 7;
  const statusOf = (b: Batch) => (b.remaining <= 0 ? "Depleted" : expiryStatus(b.expiresAt ? new Date(b.expiresAt) : null, now, warning));

  return (
    <PageShell title="Expiry Management" description="Batches, oldest expiry first. Expired stock is never used by orders." onRefresh={refresh} error={error} loading={!data}
      actions={
        <label className="flex items-center gap-2 text-xs text-zinc-600">
          Warn within
          <select className="h-8 rounded-lg border border-zinc-200 bg-white px-2" value={warning} onChange={(e) => setDays(Number(e.target.value))}>
            {[...new Set([1, 3, 7, 15, 30, data?.warningDays ?? 7])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} days</option>)}
          </select>
        </label>
      }>
      {data && (
        <RecordTable name="Batches" rows={data.rows} filters={[{ label: "Status", value: statusOf }, { label: "Ingredient", value: (r) => r.ingredient }, { label: "Location", value: (r) => r.location ?? "" }]}
          columns={[
            { header: "Ingredient", value: (r) => r.ingredient },
            { header: "Batch", value: (r) => r.batchNumber },
            { header: "Supplier", value: (r) => r.supplier },
            { header: "Received", value: (r) => day(r.receivedAt) },
            { header: "Quantity", value: (r) => r.received, render: (r) => formatQuantity(r.received, r.baseUnit) },
            { header: "Remaining", value: (r) => r.remaining, render: (r) => formatQuantity(r.remaining, r.baseUnit) },
            { header: "Made", value: (r) => day(r.manufacturedAt) },
            { header: "Expires", value: (r) => day(r.expiresAt) },
            { header: "Location", value: (r) => r.location },
            { header: "Unit cost", value: (r) => r.cost, render: (r) => (r.cost === null ? "Hidden" : formatCurrency(r.cost, currency)) },
            { header: "Status", value: statusOf, render: (r) => <Status value={statusOf(r)} /> },
          ]}
          actions={(r) => r.remaining > 0 && statusOf(r) === "EXPIRED" && can("inventory.wastage") && (
            <Button size="sm" variant="outline" onClick={() => void run("record", {
              ingredientId: r.ingredientId, batchId: r.id, quantity: r.remaining, unit: r.baseUnit, reason: "Expired Ingredients",
            }, "Written off as expired", "wastage")}>Write off</Button>
          )}
        />
      )}
    </PageShell>
  );
}

type Waste = { id: string; ingredient: string; baseUnit: string; quantity: number; cost: number | null; reason: string; alreadyConsumed: boolean; notes: string | null; imageUrl: string | null; by: string | null; at: string };

export function Wastage({ currency }: ScreenProps) {
  const { data, error, refresh, run } = useResource<{ rows: Waste[]; reasons: string[]; ingredients: Item[] }>("wastage");
  const [adding, setAdding] = useState(false);
  const [now] = useState(() => Date.now());
  const cost = (days: number) => (data?.rows ?? []).filter((r) => now - new Date(r.at).getTime() < days * 86_400_000).reduce((s, r) => s + (r.cost ?? 0), 0);
  const top = (key: "ingredient" | "reason") => {
    const totals = new Map<string, number>();
    for (const row of data?.rows ?? []) totals.set(row[key], (totals.get(row[key]) ?? 0) + 1);
    return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, count]) => `${name} (${count})`).join(", ") || "—";
  };

  const form = (lists: NonNullable<typeof data>): FormSpec => ({
    title: "Record wastage",
    onSubmit: (values) => run("record", values, "Wastage recorded"),
    fields: [
      ...amountFields(lists.ingredients),
      { name: "reason", label: "Reason", type: "select", required: true, options: lists.reasons },
      { name: "orderNumber", label: "Order number (optional)" },
      { name: "alreadyConsumed", label: "Already used in cooking", type: "checkbox", hint: "Records the loss without deducting stock twice" },
      { name: "notes", label: "Notes", wide: true },
      { name: "imageUrl", label: "Photo", type: "image" },
    ],
  });

  return (
    <PageShell title="Food Wastage" description="What was thrown away, why and what it cost." onRefresh={refresh} error={error} loading={!data}
      actions={<Button size="sm" variant="secondary" onClick={() => setAdding(true)}>Record Wastage</Button>}>
      {data && (
        <>
          <div className="grid gap-2 rounded-2xl border border-zinc-200 bg-white p-4 text-xs text-zinc-600 sm:grid-cols-3">
            {data.rows.every((r) => r.cost !== null) && (
              <p>Today / 7 days / 30 days<br /><b className="text-sm text-zinc-900">{[1, 7, 30].map((d) => formatCurrency(cost(d), currency)).join(" · ")}</b></p>
            )}
            <p>Most wasted<br /><b className="text-zinc-900">{top("ingredient")}</b></p>
            <p>Common reasons<br /><b className="text-zinc-900">{top("reason")}</b></p>
          </div>
          <RecordTable name="Wastage" rows={data.rows} filters={[{ label: "Reason", value: (r) => r.reason }, { label: "Ingredient", value: (r) => r.ingredient }]}
            columns={[
              { header: "When", value: (r) => day(r.at) },
              { header: "Ingredient", value: (r) => r.ingredient },
              { header: "Quantity", value: (r) => r.quantity, render: (r) => formatQuantity(r.quantity, r.baseUnit) },
              { header: "Reason", value: (r) => r.reason },
              { header: "Cost", value: (r) => r.cost, render: (r) => (r.cost === null ? "Hidden" : formatCurrency(r.cost, currency)) },
              { header: "Notes", value: (r) => r.notes },
              { header: "By", value: (r) => r.by },
            ]}
            actions={(r) => r.imageUrl && <a href={r.imageUrl} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost">Photo</Button></a>}
          />
          {adding && <FormModal spec={form(data)} onClose={() => setAdding(false)} />}
        </>
      )}
    </PageShell>
  );
}

type Line = { ingredientId: string; name: string; baseUnit: string; unitCost: number | null; expected: number; counted: number | null; note: string };
type Session = { id: string; scope: string; status: string; lines: Line[]; startedBy: string | null; decidedBy: string | null; submittedAt: string | null; createdAt: string };

export function Stocktaking({ can, currency }: ScreenProps) {
  const { data, error, refresh, run } = useResource<{ rows: Session[]; categories: Named[]; locations: Named[] }>("stocktaking");
  const [form, setForm] = useState<FormSpec | null>(null);

  const start = (lists: NonNullable<typeof data>) => setForm({
    title: "Start a stocktake",
    submitLabel: "Start",
    onSubmit: (values) => run("start", values, "Stocktake started"),
    fields: [
      { name: "categoryId", label: "Category (none = all)", type: "select", options: choose(lists.categories) },
      { name: "locationId", label: "Default location (none = all)", type: "select", options: choose(lists.locations) },
    ],
  });

  const count = (session: Session, submit: boolean) => setForm({
    title: submit ? "Count and submit" : "Enter counts",
    description: "Counts are in base units. Leave a box empty if you have not counted it yet.",
    submitLabel: submit ? "Submit for approval" : "Save counts",
    initial: { items: session.lines.map((l) => ({ ingredientId: l.ingredientId, title: `${l.name}: system ${formatQuantity(l.expected, l.baseUnit)} (${l.baseUnit})`, counted: l.counted ?? "", note: l.note })) },
    onSubmit: (values) => run("count", {
      id: session.id, submit,
      counts: (values.items as Values[]).filter((l) => l.counted !== "" && l.counted !== undefined),
    }, submit ? "Submitted" : "Counts saved"),
    fields: [{ name: "items", label: "Ingredients", type: "lines", fields: [
      { name: "title", label: "", type: "heading" },
      { name: "counted", label: "Physical count", type: "number" },
      { name: "note", label: "Explanation" },
    ] }],
  });

  const variance = (s: Session) => s.lines.reduce((sum, l) => sum + (l.counted === null ? 0 : (l.counted - l.expected) * (l.unitCost ?? 0)), 0);
  const open = (s: Session) => s.status === "PENDING" && !s.submittedAt;

  return (
    <PageShell title="Stocktaking" description="Compare the shelves with the books, then approve the corrections." onRefresh={refresh} error={error} loading={!data}
      actions={data && <Button size="sm" variant="secondary" onClick={() => start(data)}>Start Stocktake</Button>}>
      {data && (
        <>
          <RecordTable name="Stocktakes" rows={data.rows} empty="No stocktakes yet."
            columns={[
              { header: "Started", value: (r) => day(r.createdAt) },
              { header: "Scope", value: (r) => r.scope },
              { header: "Counted", value: (r) => `${r.lines.filter((l) => l.counted !== null).length}/${r.lines.length}` },
              { header: "Differences", value: (r) => r.lines.filter((l) => l.counted !== null && l.counted !== l.expected).map((l) => `${l.name} ${formatQuantity(l.counted! - l.expected, l.baseUnit)}`).join(", ") },
              { header: "Value", value: (r) => variance(r), render: (r) => (r.lines.some((l) => l.unitCost === null) ? "Hidden" : formatCurrency(variance(r), currency)) },
              { header: "By", value: (r) => r.startedBy },
              { header: "Approver", value: (r) => r.decidedBy },
              { header: "Status", value: (r) => (open(r) ? "Counting" : r.status === "PENDING" ? "Submitted" : r.status), render: (r) => <Status value={open(r) ? "Counting" : r.status} /> },
            ]}
            actions={(r) => r.status === "PENDING" && (
              <>
                {open(r) && <Button size="sm" variant="outline" onClick={() => count(r, false)}>Count</Button>}
                {open(r) && <Button size="sm" variant="ghost" onClick={() => count(r, true)}>Submit</Button>}
                {!open(r) && can("inventory.approve") && <Button size="sm" variant="outline" onClick={() => void run("decide", { id: r.id, approve: true }, "Corrections applied")}>Approve</Button>}
                {can("inventory.approve") && <Button size="sm" variant="ghost" onClick={() => void run("decide", { id: r.id, approve: false }, "Stocktake cancelled")}>Cancel</Button>}
              </>
            )}
          />
          {form && <FormModal spec={form} onClose={() => setForm(null)} />}
        </>
      )}
    </PageShell>
  );
}
