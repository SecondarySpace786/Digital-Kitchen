"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { UNITS } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils";
import type { supplierBalances } from "@/services/inventory/purchasing.service";
import { downloadCsv } from "./export";
import { FormModal, type FormSpec, type Values } from "./FormModal";
import { day, PageShell, RecordTable, Stat, Status } from "./parts";
import type { ScreenProps } from "./screen";
import { useResource } from "./useResource";

type Supplier = Awaited<ReturnType<typeof supplierBalances>>[number];
type Price = { ingredient: string; baseUnit: string; supplier: string; unitCost: number; at: string };

const text = (name: string, label: string) => ({ name, label });
const digits = (value: string) => value.replace(/\D/g, "");

export function Suppliers({ currency }: ScreenProps) {
  const { data, error, refresh, run } = useResource<{ rows: Supplier[]; prices: Price[] }>("suppliers");
  const [form, setForm] = useState<FormSpec | null>(null);
  const [profile, setProfile] = useState<string | null>(null);
  const money = (value: number) => formatCurrency(value, currency);
  const rows = data?.rows ?? [];
  const total = (key: "totalPurchases" | "outstanding" | "overdue" | "upcomingDeliveries") => rows.reduce((sum, r) => sum + r[key], 0);
  const open = rows.find((r) => r.id === profile);

  const edit = (row?: Supplier) => setForm({
    title: row ? "Edit supplier" : "Add supplier",
    initial: row ?? { isActive: true, paymentTermDays: 0, leadTimeDays: 1 },
    onSubmit: (values) => run("save", { ...values, id: row?.id ?? null }),
    fields: [
      { name: "name", label: "Supplier name", required: true }, text("company", "Company"), text("contactPerson", "Contact person"), text("phone", "Phone"),
      text("whatsapp", "WhatsApp"), text("email", "Email"), text("country", "Country"), text("city", "City"), { name: "address", label: "Address", wide: true },
      text("taxNumber", "Tax registration number"), text("bankTitle", "Bank account title"), text("bankAccount", "Account number / IBAN"),
      { name: "paymentTermDays", label: "Payment terms (days)", type: "number" }, { name: "leadTimeDays", label: "Delivery lead time (days)", type: "number" },
      { name: "openingBalance", label: "Opening balance owed", type: "number" }, { name: "notes", label: "Notes", wide: true },
      { name: "isActive", label: "Active", type: "checkbox" },
    ],
  });
  const pay = (row: Supplier) => setForm({
    title: `Pay ${row.name}`,
    description: `Outstanding: ${money(row.outstanding)}. Paying more records an advance.`,
    initial: { amount: row.outstanding > 0 ? row.outstanding : "", method: "Cash" },
    submitLabel: "Record payment",
    onSubmit: (values) => run("pay", { ...values, supplierId: row.id }, "Payment recorded"),
    fields: [
      { name: "amount", label: "Amount", type: "number", required: true },
      { name: "method", label: "Method", type: "select", required: true, options: ["Cash", "Bank Transfer", "Cheque", "EasyPaisa", "JazzCash", "Card"] },
      { name: "reference", label: "Reference" }, { name: "paidAt", label: "Date", type: "date" }, { name: "note", label: "Note", wide: true },
    ],
  });
  const statement = (row: Supplier) => downloadCsv(`statement-${row.name}`, ["Date", "Entry", "Purchased", "Paid / credited"],
    [["", "Opening balance", row.openingBalance, 0], ...row.statement.map((s) => [day(s.at), s.label, s.debit, s.credit]), ["", "Outstanding", row.outstanding, ""]]);

  return (
    <PageShell title="Suppliers" description="Who you buy from, what you owe and who is cheapest." onRefresh={refresh} error={error} loading={!data}
      actions={<Button size="sm" variant="secondary" onClick={() => edit()}>Add Supplier</Button>}>
      {data && (
        <>
          <div className="motion-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Stat title="Total suppliers" value={rows.length} />
            <Stat title="Active suppliers" value={rows.filter((r) => r.isActive).length} />
            <Stat title="Total purchases" value={money(total("totalPurchases"))} />
            <Stat title="Outstanding" value={money(total("outstanding"))} />
            <Stat title="Overdue" value={money(total("overdue"))} />
            <Stat title="Upcoming deliveries" value={total("upcomingDeliveries")} />
          </div>
          <RecordTable name="Suppliers" rows={rows}
            columns={[
              { header: "Supplier", value: (r) => r.name },
              { header: "Contact", value: (r) => [r.contactPerson, r.phone].filter(Boolean).join(" · ") },
              { header: "Supplies", value: (r) => r.ingredients.join(", ") },
              { header: "Purchases", value: (r) => r.totalPurchases, render: (r) => money(r.totalPurchases) },
              { header: "Outstanding", value: (r) => r.outstanding, render: (r) => money(r.outstanding) },
              { header: "Overdue", value: (r) => r.overdue, render: (r) => money(r.overdue) },
              { header: "Status", value: (r) => (r.isActive ? "Active" : "Inactive"), render: (r) => <Status value={r.isActive ? "Active" : "Inactive"} /> },
            ]}
            actions={(r) => (
              <>
                <Button size="sm" variant="ghost" onClick={() => setProfile(r.id)}>Profile</Button>
                <Button size="sm" variant="outline" onClick={() => pay(r)}>Pay</Button>
                <Button size="sm" variant="ghost" onClick={() => edit(r)}>Edit</Button>
              </>
            )}
          />
          <h2 className="pt-2 text-sm font-bold text-zinc-900">Price comparison (latest landed price)</h2>
          <RecordTable name="Supplier prices" rows={data.prices.map((p, i) => ({ ...p, id: String(i) }))} empty="Prices appear once goods are received."
            filters={[{ label: "Ingredient", value: (r) => r.ingredient }]}
            columns={[
              { header: "Ingredient", value: (r) => r.ingredient },
              { header: "Supplier", value: (r) => r.supplier },
              { header: "Price", value: (r) => r.unitCost, render: (r) => {
                const cheapest = Math.min(...data.prices.filter((p) => p.ingredient === r.ingredient).map((p) => p.unitCost));
                const per = r.baseUnit === "pc" ? "pc" : r.baseUnit === "g" ? "kg" : "L";
                return <span className={r.unitCost === cheapest ? "font-bold text-emerald-700" : ""}>{money(r.unitCost * (per === "pc" ? 1 : 1000))}/{per}{r.unitCost === cheapest && " · lowest"}</span>;
              } },
              { header: "Last purchase", value: (r) => day(r.at) },
            ]}
          />
          {form && <FormModal spec={form} onClose={() => setForm(null)} />}
          {open && (
            <Modal open onClose={() => setProfile(null)} title={open.name} description={[open.company, open.city, open.country].filter(Boolean).join(" · ")} size="lg">
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  {open.phone && <a href={`tel:${open.phone}`}><Button size="sm" variant="outline">Call</Button></a>}
                  {open.whatsapp && <a href={`https://wa.me/${digits(open.whatsapp)}`} target="_blank" rel="noreferrer"><Button size="sm" variant="outline">WhatsApp</Button></a>}
                  <Button size="sm" variant="outline" onClick={() => statement(open)}>Download statement</Button>
                </div>
                <dl className="grid gap-1 text-xs sm:grid-cols-2">
                  {([["Email", open.email], ["Address", open.address], ["Tax number", open.taxNumber], ["Bank", open.bankTitle], ["Account / IBAN", open.bankAccount], ["Terms", `${open.paymentTermDays} days`], ["Notes", open.notes]] as const)
                    .filter(([, value]) => value).map(([name, value]) => <div key={name}><dt className="inline text-zinc-500">{name}: </dt><dd className="inline break-all">{value}</dd></div>)}
                </dl>
                <h3 className="text-xs font-bold uppercase text-zinc-500">Statement</h3>
                <ul className="divide-y divide-zinc-100 text-xs">
                  <li className="flex justify-between py-1.5"><span>Opening balance</span><span>{money(open.openingBalance)}</span></li>
                  {open.statement.map((s, i) => <li key={i} className="flex justify-between gap-3 py-1.5"><span>{day(s.at)} · {s.label}</span><span>{s.debit ? money(s.debit) : `− ${money(s.credit)}`}</span></li>)}
                  <li className="flex justify-between py-1.5 font-bold"><span>Outstanding</span><span>{money(open.outstanding)}</span></li>
                </ul>
              </div>
            </Modal>
          )}
        </>
      )}
    </PageShell>
  );
}

type Item = { id: string; ingredientId: string; ingredient: string; quantity: number; unit: string; unitPrice: number; received: number; rejected: number; returned: number };
type Purchase = {
  id: string; number: string; status: string; supplierId: string; supplier: string; orderDate: string; expectedAt: string | null; dueAt: string | null;
  invoiceNumber: string | null; invoiceUrl: string | null; discount: number; tax: number; transport: number; otherCharges: number; notes: string | null;
  total: number; receivedValue: number; paid: number; items: Item[];
};
type PurchaseData = { rows: Purchase[]; suppliers: { id: string; name: string }[]; ingredients: { id: string; name: string; purchaseUnit: string }[]; locations: { id: string; name: string }[] };

/** Lines handed over by the kitchen planner as "ingredient:amount:unit". Prices stay empty: they come from the supplier. */
function wanted(items: string | undefined, lists: PurchaseData): Values[] {
  const lines = (items ?? "").split(",").flatMap((part) => { const [ingredientId, amount, unit] = part.split(":"); return Number(amount) > 0 && lists.ingredients.some((i) => i.id === ingredientId) ? [{ ingredientId, quantity: Number(amount), unit }] : []; });
  return lines.length ? lines : [{}];
}

export function Purchases({ can, currency, params }: ScreenProps) {
  const { data, error, refresh, run } = useResource<PurchaseData>("purchases");
  const [form, setForm] = useState<FormSpec | null>(null);
  const [adding, setAdding] = useState(!!params.add);
  const approve = can("inventory.approve");
  const money = (value: number) => formatCurrency(value, currency);

  const purchaseForm = (lists: PurchaseData, row?: Purchase): FormSpec => ({
    title: row ? `Edit ${row.number}` : "New purchase",
    initial: row
      ? { ...row, orderDate: day(row.orderDate), expectedAt: row.expectedAt ? day(row.expectedAt) : "", items: row.items.map(({ ingredientId, quantity, unit, unitPrice }) => ({ ingredientId, quantity, unit, unitPrice })) }
      : { items: wanted(params.items, lists), discount: 0, tax: 0, transport: 0, otherCharges: 0 },
    onSubmit: (values) => run("save", { ...values, id: row?.id ?? null }, values.receiveNow ? "Purchase recorded and stock received" : "Draft saved"),
    summary: (values) => {
      const sum = ((values.items as Values[]) ?? []).reduce((s, l) => s + Number(l.quantity ?? 0) * Number(l.unitPrice ?? 0), 0);
      const total = sum + Number(values.tax ?? 0) + Number(values.transport ?? 0) + Number(values.otherCharges ?? 0) - Number(values.discount ?? 0);
      return <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">Total: {money(total)}</p>;
    },
    fields: [
      { name: "supplierId", label: "Supplier", type: "select", required: true, options: lists.suppliers.map((s) => ({ value: s.id, label: s.name })) },
      { name: "invoiceNumber", label: "Invoice number" },
      { name: "orderDate", label: "Purchase date", type: "date" },
      { name: "expectedAt", label: "Expected delivery", type: "date" },
      { name: "items", label: "Items", type: "lines", fields: [
        { name: "ingredientId", label: "Ingredient", type: "select", required: true, options: lists.ingredients.map((i) => ({ value: i.id, label: `${i.name} (${i.purchaseUnit})` })) },
        { name: "quantity", label: "Quantity", type: "number", required: true },
        { name: "unit", label: "Unit", type: "select", required: true, options: UNITS },
        { name: "unitPrice", label: "Price per unit", type: "number", required: true },
      ] },
      { name: "discount", label: "Discount", type: "number" }, { name: "tax", label: "Tax", type: "number" },
      { name: "transport", label: "Transport", type: "number" }, { name: "otherCharges", label: "Other charges", type: "number" },
      { name: "invoiceUrl", label: "Invoice image", type: "image" },
      { name: "notes", label: "Notes", wide: true },
      ...(!row && approve ? [{ name: "receiveNow", label: "Goods have already arrived", type: "checkbox" as const, hint: "Approves and adds everything to stock now" }] : []),
    ],
  });

  const receive = (lists: PurchaseData, row: Purchase) => setForm({
    title: `Receive ${row.number}`,
    description: "Enter what actually arrived. Only accepted quantities are added to stock.",
    submitLabel: "Receive goods",
    initial: {
      invoiceNumber: row.invoiceNumber ?? "",
      items: row.items.filter((i) => i.received < i.quantity).map((i) => ({ itemId: i.id, title: `${i.ingredient}: ${i.quantity - i.received} ${i.unit} pending`, received: i.quantity - i.received, rejected: 0 })),
    },
    onSubmit: (values) => run("receive", { ...values, id: row.id }, "Stock received"),
    fields: [
      { name: "invoiceNumber", label: "Invoice number" },
      { name: "invoiceUrl", label: "Invoice image", type: "image" },
      { name: "items", label: "Items", type: "lines", fields: [
        { name: "title", label: "", type: "heading" },
        { name: "received", label: "Received", type: "number", required: true },
        { name: "rejected", label: "Damaged / rejected", type: "number" },
        { name: "batchNumber", label: "Batch" },
        { name: "locationId", label: "Store in", type: "select", options: lists.locations.map((l) => ({ value: l.id, label: l.name })) },
        { name: "manufacturedAt", label: "Manufactured", type: "date" },
        { name: "expiresAt", label: "Expires", type: "date" },
      ] },
    ],
  });

  const returnGoods = (row: Purchase) => setForm({
    title: `Return from ${row.number}`,
    initial: {},
    submitLabel: "Record return",
    onSubmit: (values) => run("returnGoods", { ...values, id: row.id }, "Return recorded"),
    fields: [
      { name: "itemId", label: "Item", type: "select", required: true, options: row.items.filter((i) => i.received > i.returned).map((i) => ({ value: i.id, label: `${i.ingredient} (${i.received - i.returned} ${i.unit})` })) },
      { name: "quantity", label: "Quantity", type: "number", required: true },
      { name: "reason", label: "Reason", required: true, wide: true },
    ],
  });

  const move = (row: Purchase, to: string, done: string) => <Button size="sm" variant="ghost" onClick={() => void run("move", { id: row.id, move: to }, done)}>{done}</Button>;

  return (
    <PageShell title="Purchase Orders" description="Order, approve and receive stock." onRefresh={refresh} error={error} loading={!data}
      actions={<Button size="sm" variant="secondary" onClick={() => setAdding(true)}>New Purchase</Button>}>
      {data && (
        <>
          <RecordTable name="Purchases" rows={data.rows} empty="No purchases yet."
            filters={[{ label: "Status", value: (r) => r.status }, { label: "Supplier", value: (r) => r.supplier }]}
            columns={[
              { header: "Number", value: (r) => r.number },
              { header: "Supplier", value: (r) => r.supplier },
              { header: "Date", value: (r) => day(r.orderDate) },
              { header: "Items", value: (r) => r.items.map((i) => `${i.ingredient} ${i.received}/${i.quantity} ${i.unit}`).join(", ") },
              { header: "Total", value: (r) => r.total, render: (r) => money(r.total) },
              { header: "Paid", value: (r) => r.paid, render: (r) => money(r.paid) },
              { header: "Due", value: (r) => day(r.dueAt) },
              { header: "Status", value: (r) => r.status, render: (r) => <Status value={r.status} /> },
            ]}
            actions={(r) => (
              <>
                {r.invoiceUrl && <a href={r.invoiceUrl} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost">Invoice</Button></a>}
                {r.status === "DRAFT" && <Button size="sm" variant="ghost" onClick={() => setForm(purchaseForm(data, r))}>Edit</Button>}
                {r.status === "DRAFT" && move(r, "submit", "Submit")}
                {approve && ["DRAFT", "AWAITING_APPROVAL"].includes(r.status) && move(r, "approve", "Approve")}
                {r.status === "APPROVED" && move(r, "order", "Mark ordered")}
                {["APPROVED", "ORDERED", "PARTIALLY_RECEIVED"].includes(r.status) && <Button size="sm" variant="outline" onClick={() => receive(data, r)}>Receive</Button>}
                {r.items.some((i) => i.received > i.returned) && <Button size="sm" variant="ghost" onClick={() => returnGoods(r)}>Return</Button>}
                {["DRAFT", "AWAITING_APPROVAL", "APPROVED", "ORDERED"].includes(r.status) && move(r, "cancel", "Cancel")}
                {["PARTIALLY_RECEIVED", "RECEIVED"].includes(r.status) && move(r, "close", "Close")}
              </>
            )}
          />
          {adding && <FormModal spec={purchaseForm(data)} onClose={() => setAdding(false)} />}
          {form && <FormModal spec={form} onClose={() => setForm(null)} />}
        </>
      )}
    </PageShell>
  );
}
