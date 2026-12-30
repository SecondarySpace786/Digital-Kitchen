"use client";

import React, { useState } from "react";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { detectAllergenConflicts } from "@/lib/cx/allergens";
import { makeEntry, type CartEntry } from "@/lib/cx/cart";
import { lineTotal } from "@/lib/pos/totals";
import { cn } from "@/lib/utils";
import { useGuest, type GuestDish } from "../guest-context";
import { Chip, FIELD, Stepper } from "../parts";
import { Sheet } from "../Sheet";
import type { Group } from "../useGroup";
import { AllergyWarning, DishBadges, DishFacts, DishPhoto, FavouriteButton } from "./DishCard";

const HEADING = "text-xs font-bold uppercase tracking-wider text-zinc-500";

export interface Sharing { isShared: boolean; sharedWith: string[] }

/** Everything about one dish, with its options. `editing` changes a line already in the cart. */
export function DishSheet({ dish, editing, group, onClose, onSave }: {
  dish: GuestDish; editing?: CartEntry; group: Group | null; onClose: () => void; onSave: (entry: CartEntry, sharing: Sharing) => Promise<boolean>;
}) {
  const { t, money, data, diet } = useGuest();
  const [variantId, setVariantId] = useState(editing?.variantId ?? (dish.variants.find((v) => v.isDefault) ?? dish.variants[0])?.id);
  const [chosen, setChosen] = useState<string[]>(editing?.modifierIds ?? []);
  const [quantity, setQuantity] = useState(editing?.quantity ?? 1);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [sharing, setSharing] = useState<Sharing>({ isShared: false, sharedWith: [] });
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  const groups = [...new Set(dish.modifiers.map((m) => m.groupName))].map((name) => {
    const options = dish.modifiers.filter((m) => m.groupName === name);
    return { name, options, required: options.some((m) => m.isRequired), limit: Math.max(...options.map((m) => m.maxSelect)), picked: options.filter((m) => chosen.includes(m.id)).length };
  });
  const missing = groups.find((g) => g.required && !g.picked);
  const clash = detectAllergenConflicts(dish.allergens, diet.allergens);
  const unit = dish.basePrice + (dish.variants.find((v) => v.id === variantId)?.priceDelta ?? 0) + dish.modifiers.filter((m) => chosen.includes(m.id)).reduce((sum, m) => sum + m.priceDelta, 0);

  const toggle = (id: string, group: (typeof groups)[number]) =>
    setChosen((current) => {
      if (current.includes(id)) return current.filter((c) => c !== id);
      if (group.limit === 1) return [...current.filter((c) => !group.options.some((m) => m.id === c)), id];
      return group.picked < group.limit ? [...current, id] : current;
    });

  const others = group?.participants.filter((p) => p.status === "ACTIVE" && p.id !== group.me?.id) ?? [];
  const canShare = !editing && others.length > 0 && data.cx.sharedDishSplittingEnabled;

  const save = async () => {
    if (clash.length && !confirmed) return setConfirmed(true);
    setBusy(true);
    const saved = await onSave(makeEntry({ menuItemId: dish.id, quantity, variantId, modifierIds: chosen, notes: notes.trim() }), {
      // Sharing with chosen people always includes the person ordering.
      ...sharing, sharedWith: sharing.sharedWith.length && group?.me ? [group.me.id, ...sharing.sharedWith] : [],
    });
    setBusy(false);
    if (saved) onClose();
  };

  return (
    <Sheet
      title={dish.name}
      eyebrow={dish.categoryName}
      onClose={onClose}
      footer={!dish.isAvailable ? <p className="text-center text-sm font-semibold text-zinc-600">{t("soldOut")}</p> : data.cx.guestOrderingEnabled && (
        <div className="space-y-2.5">
          {missing && <p className="text-xs font-semibold text-rose-700">{t("chooseOption")}: {missing.name}</p>}
          {confirmed && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">{t("sureAllergen", { names: clash.join(", ") })}</p>}
          <div className="flex items-center gap-3">
            <Stepper value={quantity} onChange={setQuantity} />
            <Button className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal py-2" variant={confirmed ? "danger" : "primary"} data-add-to-cart disabled={!!missing} isLoading={busy} onClick={() => void save()}>
              <ShoppingBag className="h-4 w-4 shrink-0" />{editing ? t("update") : t("addToOrder")} · {money(lineTotal(unit, quantity))}
            </Button>
          </div>
        </div>
      )}
    >
      <DishPhoto url={dish.imageUrl} name={dish.name} className="mb-3 h-48 w-full rounded-2xl" />
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5"><DishBadges dish={dish} /></div>
        <FavouriteButton dish={dish} />
      </div>
      {dish.description && <p className="mt-2 text-sm text-zinc-600">{dish.description}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500"><DishFacts dish={dish} /></div>

      {data.cx.showIngredientsAndAllergens && (
        <div className="mt-4 space-y-1.5 rounded-2xl bg-zinc-50 p-3 text-xs text-zinc-700">
          {dish.ingredients.length > 0 && <p><b>{t("ingredients")}:</b> {dish.ingredients.join(", ")}</p>}
          <p>{dish.allergens.length ? <><b>{t("contains")}:</b> {dish.allergens.join(", ")}</> : t("allergenUnknown")}</p>
          {dish.modifiers.length > 0 && <p className="text-zinc-500">{t("addonAllergens")}</p>}
          <AllergyWarning dish={dish} />
        </div>
      )}

      {dish.variants.length > 0 && (
        <fieldset className="mt-4">
          <legend className={HEADING}>{t("size")}</legend>
          <div className="mt-2 space-y-1.5">
            {dish.variants.map((v) => (
              <label key={v.id} className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm", variantId === v.id ? "border-amber-600 bg-amber-50/70 font-semibold" : "border-zinc-200")}>
                <span className="flex items-center gap-2"><input type="radio" name="variant" className="accent-amber-600" checked={variantId === v.id} onChange={() => setVariantId(v.id)} />{v.name}</span>
                <span>{money(dish.basePrice + v.priceDelta)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {groups.map((g) => (
        <fieldset key={g.name} className="mt-4">
          <legend className={HEADING}>{g.name} · {g.required ? t("required") : t("optional")}{g.limit > 1 && ` · ${t("upTo", { n: g.limit })}`}</legend>
          <div className="mt-2 space-y-1.5">
            {g.options.map((m) => {
              const on = chosen.includes(m.id);
              return (
                <label key={m.id} className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm", on ? "border-amber-600 bg-amber-50/70 font-semibold" : "border-zinc-200")}>
                  <span className="flex items-center gap-2">
                    <input type="checkbox" className="accent-amber-600" checked={on} disabled={!on && g.limit > 1 && g.picked >= g.limit} onChange={() => toggle(m.id, g)} />{m.name}
                  </span>
                  {m.priceDelta !== 0 && <span>+{money(m.priceDelta)}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}

      <label className="mt-4 block">
        <span className="text-xs font-semibold text-zinc-700">{t("instructions")}</span>
        <input value={notes} maxLength={250} onChange={(event) => setNotes(event.target.value)} placeholder={t("instructionsHint")} className={cn(FIELD, "mt-1")} />
      </label>

      {canShare && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/50 p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-zinc-900">
            <input type="checkbox" className="accent-amber-600" checked={sharing.isShared} onChange={(event) => setSharing({ isShared: event.target.checked, sharedWith: [] })} />{t("shareDish")}
          </label>
          {sharing.isShared && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip active={!sharing.sharedWith.length} onClick={() => setSharing({ isShared: true, sharedWith: [] })}>{t("shareEveryone")}</Chip>
              {others.map((p) => {
                const on = sharing.sharedWith.includes(p.id);
                return <Chip key={p.id} active={on} onClick={() => setSharing({ isShared: true, sharedWith: on ? sharing.sharedWith.filter((id) => id !== p.id) : [...sharing.sharedWith, p.id] })}>{p.name}</Chip>;
              })}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
