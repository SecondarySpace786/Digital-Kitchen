"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { formatQuantity, unitFactor, UNITS, type PackSize } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils";
import type { ingredientRows } from "@/services/inventory/catalog.service";
import { FormModal, type FormSpec, type Values } from "./FormModal";
import { day, label, PageShell, RecordTable, Status } from "./parts";
import type { ScreenProps } from "./screen";
import { useResource } from "./useResource";

type Ingredient = Awaited<ReturnType<typeof ingredientRows>>[number];
type Named = { id: string; name: string };
type Data = { rows: Ingredient[]; categories: Named[]; locations: Named[]; suppliers: Named[] };

const options = (rows: Named[]) => rows.map((r) => ({ value: r.id, label: r.name }));

function toForm(item: Ingredient | null): Values {
  if (!item) return { baseUnit: "g", purchaseUnit: "kg", packSizes: [] };
  let factor = 1;
  try {
    factor = unitFactor(item.purchaseUnit, item.baseUnit, item.packSizes);
  } catch {}
  return {
    ...item,
    minimumStock: item.minimumStock / factor,
    reorderLevel: item.reorderLevel / factor,
    maximumStock: item.maximumStock / factor,
    reorderQuantity: item.reorderQuantity / factor,
  };
}

function costPerBase(values: Values, quantity: number, price: number): { cost: number } | { problem: string } {
  try {
    return { cost: price / (quantity * unitFactor(String(values.purchaseUnit), String(values.baseUnit), values.packSizes as PackSize[])) };
  } catch (error) {
    return { problem: (error as Error).message };
  }
}

function UnitCost({ values, currency }: { values: Values; currency: string }) {
  const quantity = Number(values.purchaseQuantity);
  const price = Number(values.purchasePrice) + Number(values.extraCost ?? 0);
  if (!quantity || !price) return null;
  const result = costPerBase(values, quantity, price);
  if ("problem" in result) return <p className="text-xs text-rose-600">{result.problem}</p>;
  const large = values.baseUnit === "pc" ? 1 : 1000;
  return (
    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
      Cost: {formatCurrency(result.cost * large, currency)} per {large === 1 ? "piece" : values.baseUnit === "g" ? "kg" : "litre"}
      {large > 1 && ` · ${result.cost.toFixed(4)} per ${values.baseUnit}`}
    </p>
  );
}

function History({ item, onClose }: { item: Ingredient; onClose: () => void }) {
  const { data } = useResource<{
    movements: { id: string; type: string; quantity: number; reason: string | null; at: string }[];
    usage: { id: string; recipe: string; quantity: number }[];
    purchases: { id: string; number: string; supplier: string; at: string; quantity: number; unit: string }[];
  }>("ingredients", `history=${item.id}`);
  const section = (title: string, rows: { id: string; left: string; right: string }[]) => (
    <section>
      <h3 className="text-xs font-bold uppercase text-zinc-500">{title}</h3>
      <ul className="divide-y divide-zinc-100 text-xs">
        {rows.length === 0 && <li className="py-2 text-zinc-500">Nothing yet.</li>}
        {rows.map((r) => <li key={r.id} className="flex justify-between gap-3 py-1.5"><span>{r.left}</span><span className="text-zinc-500">{r.right}</span></li>)}
      </ul>
    </section>
  );
  return (
    <Modal open onClose={onClose} title={item.name} size="lg"
      description={`${formatQuantity(item.onHand, item.baseUnit)} on hand · ${formatQuantity(item.reserved, item.baseUnit)} reserved`}>
      {!data ? <PageSkeleton /> : (
        <div className="space-y-4">
          {item.description && <p className="text-sm text-zinc-600">{item.description}</p>}
          {section("Stock by location", Object.entries(item.byLocation).map(([place, amount]) => ({ id: place, left: place, right: formatQuantity(amount, item.baseUnit) })))}
          {section("Used in recipes", data.usage.map((u) => ({ id: u.id, left: u.recipe, right: formatQuantity(u.quantity, item.baseUnit) })))}
          {section("Purchases", data.purchases.map((p) => ({ id: p.id, left: `${p.number} · ${p.supplier}`, right: `${p.quantity} ${p.unit} · ${day(p.at)}` })))}
          {section("Latest movements", data.movements.map((m) => ({ id: m.id, left: `${label(m.type)} ${formatQuantity(m.quantity, item.baseUnit)}`, right: `${m.reason ?? ""} ${day(m.at)}` })))}
        </div>
      )}
    </Modal>
  );
}

export function Ingredients({ can, currency, params }: ScreenProps) {
  const { data, error, refresh, run } = useResource<Data>("ingredients");
  const [editing, setEditing] = useState<Ingredient | null | undefined>(params.add ? null : undefined);
  const [viewing, setViewing] = useState<Ingredient | null>(null);
  const manage = can("inventory.manage");
  const costs = can("inventory.costs");

  const form = (item: Ingredient | null, lists: Data): FormSpec => ({
    title: item ? `Edit ${item.name}` : "Add ingredient",
    initial: toForm(item),
    onSubmit: (values) => run("save", { ...values, id: item?.id ?? null }),
    summary: (values) => <UnitCost values={values} currency={currency} />,
    fields: [
      { name: "name", label: "Ingredient name", required: true },
      { name: "sku", label: "Code / SKU" },
      { name: "categoryId", label: "Category", type: "select", options: options(lists.categories) },
      { name: "barcode", label: "Barcode" },
      { name: "description", label: "Description", wide: true },
      { name: "imageUrl", label: "Image", type: "image" },
      { name: "h1", label: "Measurement and stock", type: "heading" },
      ...(item ? [] : [{ name: "baseUnit", label: "Base unit (cannot change later)", type: "select" as const, required: true, options: ["g", "ml", "pc"] }]),
      { name: "purchaseUnit", label: "Purchase unit", type: "select", required: true, options: UNITS },
      { name: "packSizes", label: "Pack sizes: how many base units one pack holds", type: "lines", fields: [
        { name: "unit", label: "Pack", type: "select", required: true, options: ["packet", "box", "carton", "bottle", "bag", "kg", "L", "pc"] },
        { name: "quantity", label: "Holds (base units)", type: "number", required: true },
      ] },
      ...(item ? [] : [{ name: "openingStock", label: "Opening stock (purchase unit)", type: "number" as const }]),
      { name: "minimumStock", label: "Minimum stock (purchase unit)", type: "number" },
      { name: "reorderLevel", label: "Reorder level", type: "number" },
      { name: "maximumStock", label: "Maximum desired", type: "number" },
      { name: "reorderQuantity", label: "Default reorder quantity", type: "number" },
      ...(item ? [] : [
        { name: "h2", label: "Cost", type: "heading" as const },
        { name: "purchasePrice", label: "Purchase price", type: "number" as const },
        { name: "purchaseQuantity", label: "For quantity (purchase unit)", type: "number" as const },
        { name: "extraCost", label: "Additional costs", type: "number" as const },
      ]),
      { name: "supplierId", label: "Default supplier", type: "select", options: options(lists.suppliers) },
      { name: "h3", label: "Storage", type: "heading" },
      { name: "locationId", label: "Storage location", type: "select", options: options(lists.locations) },
      ...(item ? [] : [
        { name: "batchNumber", label: "Batch number" },
        { name: "manufacturedAt", label: "Manufactured", type: "date" as const },
        { name: "expiresAt", label: "Expires", type: "date" as const },
      ]),
      { name: "storageInstructions", label: "Storage instructions", wide: true },
      { name: "notes", label: "Notes", wide: true },
    ],
  });

  return (
    <PageShell title="Ingredients" description="Everything you keep in stock, with live balances." onRefresh={refresh} error={error} loading={!data}
      actions={manage && <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Add Ingredient</Button>}>
      {data && (
        <>
          <RecordTable
            name="Ingredients"
            rows={data.rows}
            initialFilters={params.status ? { Status: params.status } : undefined}
            empty="No ingredients yet. Add your first one."
            filters={[
              { label: "Category", value: (r) => r.category },
              { label: "Supplier", value: (r) => r.supplier ?? "" },
              { label: "Status", value: (r) => r.status },
              { label: "Location", value: (r) => r.location ?? "" },
              { label: "Expiry", value: (r) => r.expiry },
              { label: "Active", value: (r) => (r.isActive ? "Active" : "Archived") },
            ]}
            columns={[
              { header: "Ingredient", value: (r) => [r.name, r.sku].filter(Boolean).join(" · ") },
              { header: "Category", value: (r) => r.category },
              { header: "Available", value: (r) => r.available, render: (r) => (
                <span className="block min-w-24">
                  {formatQuantity(r.available, r.baseUnit)}
                  {r.minimumStock > 0 && (
                    <span className="mt-1 block h-1 rounded-full bg-zinc-100">
                      <span className={`block h-1 rounded-full transition-[width] duration-700 ${r.status === "Available" ? "bg-emerald-500" : "bg-amber-500"}`}
                        style={{ width: `${Math.max(0, Math.min(100, (r.available / (r.maximumStock || r.minimumStock * 3)) * 100))}%` }} />
                    </span>
                  )}
                </span>
              ) },
              { header: "Reserved", value: (r) => r.reserved, render: (r) => formatQuantity(r.reserved, r.baseUnit) },
              { header: "Minimum", value: (r) => r.minimumStock, render: (r) => formatQuantity(r.minimumStock, r.baseUnit) },
              ...(costs ? [
                { header: "Unit cost", value: (r: Ingredient) => r.unitCost, render: (r: Ingredient) => `${formatCurrency((r.unitCost ?? 0) * (r.baseUnit === "pc" ? 1 : 1000), currency)}/${r.baseUnit === "g" ? "kg" : r.baseUnit === "ml" ? "L" : "pc"}` },
                { header: "Value", value: (r: Ingredient) => r.value, render: (r: Ingredient) => formatCurrency(r.value ?? 0, currency) },
              ] : []),
              { header: "Status", value: (r) => r.status, render: (r) => <Status value={r.isActive ? r.status : "Archived"} /> },
            ]}
            actions={(r) => (
              <>
                <Button size="sm" variant="ghost" onClick={() => setViewing(r)}>View</Button>
                {manage && <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Edit</Button>}
                {manage && <Button size="sm" variant="ghost" onClick={() => void run("setActive", { id: r.id, isActive: !r.isActive })}>{r.isActive ? "Archive" : "Restore"}</Button>}
              </>
            )}
          />
          {editing !== undefined && manage && <FormModal key={editing?.id ?? "new"} spec={form(editing, data)} onClose={() => setEditing(undefined)} />}
          {viewing && <History item={viewing} onClose={() => setViewing(null)} />}
        </>
      )}
    </PageShell>
  );
}
