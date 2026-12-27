"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatQuantity } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils";
import { FormModal, type FormSpec } from "./FormModal";
import { PageShell, RecordTable, Status } from "./parts";
import type { ScreenProps } from "./screen";
import { useResource } from "./useResource";

type Category = { id: string; name: string; description: string | null; color: string; sortOrder: number; isActive: boolean; count: number; value: number | null };
type Location = { id: string; name: string; isActive: boolean; stock: { id: string; name: string; quantity: number; baseUnit: string }[] };

export function Categories({ can, currency }: ScreenProps) {
  const { data, error, refresh, run } = useResource<{ categories: Category[]; locations: Location[] }>("categories");
  const [form, setForm] = useState<FormSpec | null>(null);
  const manage = can("inventory.manage");

  const editCategory = (row?: Category) => setForm({
    title: row ? "Edit category" : "Add category",
    initial: row ?? { color: "#d97706", isActive: true, sortOrder: data?.categories.length ?? 0 },
    onSubmit: (values) => run("save", { ...values, id: row?.id ?? null }),
    fields: [
      { name: "name", label: "Name", required: true },
      { name: "color", label: "Color (#rrggbb)" },
      { name: "description", label: "Description", wide: true },
      { name: "sortOrder", label: "Order", type: "number" },
      { name: "isActive", label: "Active", type: "checkbox" },
    ],
  });
  const editLocation = (row?: Location) => setForm({
    title: row ? "Edit storage location" : "Add storage location",
    initial: row ?? { isActive: true },
    onSubmit: (values) => run("saveLocation", { ...values, id: row?.id ?? null }),
    fields: [{ name: "name", label: "Name", required: true }, { name: "isActive", label: "Active", type: "checkbox" }],
  });

  return (
    <PageShell title="Categories & Storage" description="Group ingredients and say where they are kept." onRefresh={refresh} error={error} loading={!data}
      actions={manage && (
        <>
          <Button size="sm" variant="secondary" onClick={() => editCategory()}>Add Category</Button>
          <Button size="sm" variant="outline" onClick={() => editLocation()}>Add Location</Button>
          <Button size="sm" variant="outline" onClick={() => void run("addDefaults", {}, "Suggested categories and locations added")}>Add suggested</Button>
        </>
      )}>
      {data && (
        <>
          <RecordTable name="Ingredient categories" rows={data.categories}
            columns={[
              { header: "Category", value: (r) => r.name, render: (r) => <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />{r.name}</span> },
              { header: "Description", value: (r) => r.description },
              { header: "Ingredients", value: (r) => r.count },
              { header: "Value", value: (r) => r.value, render: (r) => (r.value === null ? "Hidden" : formatCurrency(r.value, currency)) },
              { header: "Status", value: (r) => (r.isActive ? "Active" : "Inactive"), render: (r) => <Status value={r.isActive ? "Active" : "Inactive"} /> },
            ]}
            actions={(r) => manage && (
              <>
                <Button size="sm" variant="ghost" onClick={() => editCategory(r)}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => void run("remove", { id: r.id }, "Category removed")}>Delete</Button>
              </>
            )}
          />
          <h2 className="pt-2 text-sm font-bold text-zinc-900">Storage locations</h2>
          <RecordTable name="Storage locations" rows={data.locations}
            columns={[
              { header: "Location", value: (r) => r.name },
              { header: "Ingredients held", value: (r) => r.stock.length },
              { header: "Stock", value: (r) => r.stock.map((s) => `${s.name}: ${formatQuantity(s.quantity, s.baseUnit)}`).join(", ") },
              { header: "Status", value: (r) => (r.isActive ? "Active" : "Inactive"), render: (r) => <Status value={r.isActive ? "Active" : "Inactive"} /> },
            ]}
            actions={(r) => manage && <Button size="sm" variant="ghost" onClick={() => editLocation(r)}>Edit</Button>}
          />
          {form && <FormModal spec={form} onClose={() => setForm(null)} />}
        </>
      )}
    </PageShell>
  );
}
