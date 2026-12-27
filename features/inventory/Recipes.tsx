"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { profit, recipeCost } from "@/lib/inventory/costing";
import { formatQuantity, toBase, UNITS, type PackSize } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils";
import { FormModal, type FormSpec, type Values } from "./FormModal";
import { PageShell, RecordTable } from "./parts";
import type { ScreenProps } from "./screen";
import { useResource } from "./useResource";

type Line = { ingredientId: string; ingredient: string; baseUnit: string; quantity: number; unit: string; unitCost: number };
type Recipe = {
  id: string; name: string; menuItemId: string | null; variantName: string; modifierName: string; outputIngredientId: string | null;
  output: string | null; yieldQuantity: number; wastagePercent: number; packagingCost: number; isTemplate: boolean; lines: Line[];
  cost: number | null; price: number | null; grossProfit: number | null; margin: number | null; foodCost: number | null;
};
type Dish = { id: string; name: string; price: number; variants: string[]; modifiers: string[] };
type Ingredient = { id: string; name: string; baseUnit: string; purchaseUnit: string; packSizes: PackSize[]; unitCost: number | null };
type Data = {
  recipes: Recipe[]; dishes: Dish[]; ingredients: Ingredient[]; enabled: boolean;
  servings: { menuItemId: string; variant: string; count: number; limitedBy: string }[];
};

const kindOf = (r: Recipe) => (r.isTemplate ? "Template" : r.outputIngredientId ? "Preparation" : "Dish");
const amount = (baseValue: number, unit: string, item?: Ingredient) => {
  try {
    return baseValue / toBase(1, unit, item?.baseUnit ?? "g", item?.packSizes);
  } catch {
    return baseValue;
  }
};

export function Recipes({ can, currency, params }: ScreenProps) {
  const { data, error, refresh, run } = useResource<Data>("recipes");
  const [form, setForm] = useState<FormSpec | null>(null);
  const edit = can("inventory.recipes");
  const costs = can("inventory.costs");

  function summaryFor(lists: Data) {
    return function summary(values: Values) {
    if (!costs) return null;
    const lines = ((values.lines as Values[]) ?? []).flatMap((line) => {
      const item = lists.ingredients.find((i) => i.id === line.ingredientId);
      if (!item || !line.quantity || !line.unit) return [];
      try {
        return [{ quantity: toBase(Number(line.quantity), String(line.unit), item.baseUnit, item.packSizes), unitCost: item.unitCost ?? 0 }];
      } catch {
        return [];
      }
    });
    const cost = recipeCost(lines, { wastagePercent: Number(values.wastagePercent ?? 0), packagingCost: Number(values.packagingCost ?? 0) });
    const dish = lists.dishes.find((d) => d.id === values.menuItemId);
    const figures = dish && !values.modifierName ? profit(dish.price, cost) : null;
    return (
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 sm:grid-cols-4">
        <p>Recipe cost<br /><b>{formatCurrency(cost, currency)}</b></p>
        {figures && dish && (
          <>
            <p>Base price<br /><b>{formatCurrency(dish.price, currency)}</b></p>
            <p>Gross profit<br /><b>{formatCurrency(figures.grossProfit, currency)}</b></p>
            <p>Margin / food cost<br /><b>{figures.margin ?? "—"}% / {figures.foodCost ?? "—"}%</b></p>
          </>
        )}
      </div>
    );
    };
  }

  const [linked, setLinked] = useState<string | null>(params.dish ?? null);

  const open = (recipe: Recipe | null, copy = false, menuItemId = "") => {
    if (!data) return;
    const kind = !recipe ? "DISH" : recipe.isTemplate ? "TEMPLATE" : recipe.outputIngredientId ? "PREPARATION" : "DISH";
    setForm({
      title: copy ? "Copy recipe" : recipe ? "Edit recipe" : "New recipe",
      description: "Quantities are what one serving (or one preparation batch) uses.",
      initial: {
        kind, wastagePercent: 0, packagingCost: 0, menuItemId, ...recipe,
        ...(copy ? { menuItemId: "", variantName: "", modifierName: "", name: `${recipe!.name} (copy)` } : {}),
        lines: recipe?.lines.map((l) => ({ ingredientId: l.ingredientId, unit: l.unit, quantity: amount(l.quantity, l.unit, data.ingredients.find((i) => i.id === l.ingredientId)) })) ?? [{}],
      },
      summary: summaryFor(data),
      onSubmit: (values) => run("save", { ...values, id: copy ? null : (recipe?.id ?? null) }, "Recipe saved"),
      fields: [
        { name: "kind", label: "Recipe for", type: "select", required: true, options: [
          { value: "DISH", label: "A menu dish" }, { value: "PREPARATION", label: "A prepared item (sauce, dough)" }, { value: "TEMPLATE", label: "A reusable template" },
        ] },
        { name: "menuItemId", label: "Dish", type: "select", required: true, showIf: (v) => v.kind === "DISH", options: data.dishes.map((d) => ({ value: d.id, label: d.name })) },
        { name: "variantName", label: "Size / variant", type: "select", showIf: (v) => v.kind === "DISH" && !v.modifierName, hint: "None means the standard size",
          options: (v) => data.dishes.find((d) => d.id === v.menuItemId)?.variants ?? [] },
        { name: "modifierName", label: "Or an add-on", type: "select", showIf: (v) => v.kind === "DISH" && !v.variantName,
          options: (v) => data.dishes.find((d) => d.id === v.menuItemId)?.modifiers ?? [] },
        { name: "name", label: "Recipe name", required: true, showIf: (v) => v.kind === "TEMPLATE" },
        { name: "outputIngredientId", label: "Makes this ingredient", type: "select", required: true, showIf: (v) => v.kind === "PREPARATION",
          options: data.ingredients.map((i) => ({ value: i.id, label: `${i.name} (${i.baseUnit})` })) },
        { name: "yieldQuantity", label: "One batch yields (base units)", type: "number", required: true, showIf: (v) => v.kind === "PREPARATION" },
        { name: "lines", label: "Ingredients", type: "lines", fields: [
          { name: "ingredientId", label: "Ingredient", type: "select", required: true, wide: false, options: data.ingredients.map((i) => ({ value: i.id, label: i.name })) },
          { name: "quantity", label: "Quantity", type: "number", required: true },
          { name: "unit", label: "Unit", type: "select", required: true, options: (row) => {
            const item = data.ingredients.find((i) => i.id === row.ingredientId);
            return item ? UNITS.filter((unit) => { try { toBase(1, unit, item.baseUnit, item.packSizes); return true; } catch { return false; } }) : UNITS;
          } },
        ] },
        { name: "wastagePercent", label: "Preparation wastage %", type: "number" },
        { name: "packagingCost", label: "Extra packaging cost", type: "number", hint: "Leave 0 if packaging is listed as an ingredient" },
      ],
    });
  };

  const produce = (recipe: Recipe) => setForm({
    title: `Prepare ${recipe.name}`,
    initial: { batches: 1 },
    submitLabel: "Record preparation",
    onSubmit: (values) => run("produce", { ...values, id: recipe.id }, "Preparation recorded"),
    fields: [
      { name: "batches", label: "Number of batches", type: "number", required: true },
      { name: "actualYield", label: "Actual yield (base units)", type: "number", hint: "Leave empty for the expected yield" },
      { name: "expiresAt", label: "Use by", type: "date" },
    ],
  });

  // Arriving from a dish on the menu page opens its recipe straight away.
  if (linked && data && edit) {
    setLinked(null);
    open(data.recipes.find((r) => r.menuItemId === linked && !r.variantName && !r.modifierName) ?? null, false, linked);
  }

  const servingsOf = (r: Recipe) => data?.servings.find((s) => s.menuItemId === r.menuItemId && s.variant === r.variantName);

  return (
    <PageShell title="Recipes & Costing" description="What each dish uses, what it costs and how many you can make." onRefresh={refresh} error={error} loading={!data}
      actions={edit && <Button size="sm" variant="secondary" onClick={() => open(null)}>New Recipe</Button>}>
      {data && (
        <>
          <RecordTable name="Recipes" rows={data.recipes} empty="No recipes yet."
            filters={[{ label: "Kind", value: kindOf }]}
            columns={[
              { header: "Recipe", value: (r) => [r.name, r.variantName, r.modifierName && `+ ${r.modifierName}`].filter(Boolean).join(" · ") },
              { header: "Kind", value: kindOf },
              { header: "Ingredients", value: (r) => r.lines.map((l) => `${l.ingredient} ${formatQuantity(l.quantity, l.baseUnit)}`).join(", "),
                render: (r) => <span className="block min-w-56">{r.lines.map((l) => `${l.ingredient} ${formatQuantity(l.quantity, l.baseUnit)}`).join(", ")}</span> },
              ...(costs ? [
                { header: "Cost", value: (r: Recipe) => r.cost, render: (r: Recipe) => formatCurrency(r.cost ?? 0, currency) },
                { header: "Price", value: (r: Recipe) => r.price, render: (r: Recipe) => (r.price === null ? "—" : formatCurrency(r.price, currency)) },
                { header: "Gross profit", value: (r: Recipe) => r.grossProfit, render: (r: Recipe) => (r.grossProfit === null ? "—" : formatCurrency(r.grossProfit, currency)) },
                { header: "Margin %", value: (r: Recipe) => r.margin },
                { header: "Food cost %", value: (r: Recipe) => r.foodCost },
              ] : []),
              { header: "Can make (est.)", value: (r) => (r.modifierName ? null : servingsOf(r)?.count ?? null), render: (r) => {
                const s = r.modifierName ? undefined : servingsOf(r);
                return s ? <span title={`Limited by ${s.limitedBy}`}>{s.count} <span className="text-xs text-zinc-500">· {s.limitedBy}</span></span> : "—";
              } },
            ]}
            actions={(r) => (
              <>
                {r.outputIngredientId && can("inventory.stock") && <Button size="sm" variant="outline" onClick={() => produce(r)}>Prepare</Button>}
                {edit && <Button size="sm" variant="ghost" onClick={() => open(r)}>Edit</Button>}
                {edit && <Button size="sm" variant="ghost" onClick={() => open(r, true)}>Copy</Button>}
                {edit && <Button size="sm" variant="ghost" onClick={() => void run("remove", { id: r.id }, "Recipe removed")}>Delete</Button>}
              </>
            )}
          />
          {form && <FormModal spec={form} onClose={() => setForm(null)} />}
        </>
      )}
    </PageShell>
  );
}
