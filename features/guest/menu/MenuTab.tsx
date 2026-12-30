"use client";

import React, { useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, Flame, Plus, RefreshCw, Search, ShieldAlert, SlidersHorizontal, Sparkles } from "lucide-react";
import { SlidingTabs } from "@/components/motion/SlidingTabs";
import { Button } from "@/components/ui/Button";
import { COMMON_ALLERGENS } from "@/lib/cx/allergens";
import { makeEntry, type CartEntry } from "@/lib/cx/cart";
import type { TextKey } from "@/lib/cx/i18n";
import { filterMenu, findByMood, NO_FILTER, SPICE_LEVELS, type MenuFilter, type MenuSort, type Mood } from "@/lib/cx/menu-filter";
import { buildDishRecommendations } from "@/lib/cx/recommendations";
import { cn } from "@/lib/utils";
import { useGuest, type GuestCombo, type GuestDish } from "../guest-context";
import { Chip, Empty, FIELD } from "../parts";
import { DishCard, DishPhoto, DishStrip } from "./DishCard";

export interface MenuView { filter: MenuFilter; setFilter: (change: Partial<MenuFilter>) => void }

/** Lives in the sticky header, so guests can change category anywhere in the list. */
export function CategoryBar({ filter, setFilter }: MenuView) {
  const { data, t } = useGuest();
  if (!data.categories.length) return null;
  return (
    <div className="mx-auto max-w-3xl px-4 py-2">
      <SlidingTabs className="flex gap-2 overflow-x-auto" indicatorClassName="rounded-xl bg-amber-600">
        {[{ id: "", name: t("all") }, ...data.categories].map((category) => {
          const on = filter.categoryId === category.id;
          return (
            <button
              key={category.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter({ categoryId: category.id })}
              className={cn(
                "relative shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                on ? "border-amber-600 bg-amber-600 text-white group-data-[sliding]/tabs:bg-transparent" : "border-zinc-200 bg-white text-zinc-700",
              )}
            >
              {category.name}
            </button>
          );
        })}
      </SlidingTabs>
    </div>
  );
}

function FilterPanel({ filter, setFilter }: MenuView) {
  const { t, data } = useGuest();
  const sorts: [MenuSort, TextKey][] = [["default", "sortDefault"], ["popular", "sortPopular"], ["low", "sortLow"], ["high", "sortHigh"], ...(data.cx.showPrepTime ? ([["quick", "sortQuick"]] as [MenuSort, TextKey][]) : [])];
  return (
    <div className="motion-enter grid grid-cols-1 gap-3 rounded-2xl border border-zinc-200 bg-white p-4 text-xs sm:grid-cols-3">
      <label className="font-semibold text-zinc-700">{t("sort")}
        <select value={filter.sort} onChange={(event) => setFilter({ sort: event.target.value as MenuSort })} className={cn(FIELD, "mt-1 font-normal")}>
          {sorts.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
      </label>
      <label className="font-semibold text-zinc-700">{t("maxPrice")} ({data.restaurant.currency})
        <input type="number" min={1} inputMode="numeric" value={filter.maxPrice ?? ""} onChange={(event) => setFilter({ maxPrice: Number(event.target.value) || null })} className={cn(FIELD, "mt-1 font-normal")} />
      </label>
      <label className="font-semibold text-zinc-700">{t("maxSpice")}
        <select value={filter.maxSpice} onChange={(event) => setFilter({ maxSpice: event.target.value })} className={cn(FIELD, "mt-1 font-normal")}>
          {SPICE_LEVELS.map((level) => <option key={level} value={level}>{t(`spice_${level}` as TextKey)}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-1.5 sm:col-span-3">
        <Chip active={filter.availableOnly} onClick={() => setFilter({ availableOnly: !filter.availableOnly })}>{t("onlyAvailable")}</Chip>
        <Chip active={false} onClick={() => setFilter({ ...NO_FILTER, search: filter.search, categoryId: filter.categoryId })}>{t("clearFilters")}</Chip>
      </div>
    </div>
  );
}

/** What this guest avoids. It marks dishes and never promises that one is safe. */
export function DietPanel() {
  const { t, diet, setDiet } = useGuest();
  return (
    <div className="motion-enter space-y-3 rounded-2xl border border-rose-200 bg-white p-4">
      <p className="text-xs leading-relaxed text-zinc-600">{t("allergiesHelp")}</p>
      <div className="flex flex-wrap gap-1.5">
        {COMMON_ALLERGENS.map((name) => {
          const on = diet.allergens.includes(name);
          return <Chip key={name} active={on} onClick={() => setDiet({ ...diet, allergens: on ? diet.allergens.filter((a) => a !== name) : [...diet.allergens, name] })}>{name}</Chip>;
        })}
      </div>
    </div>
  );
}

const MOODS: Mood[] = ["CHEF", "QUICK", "SPICY", "LIGHT", "VALUE"];

function MealFinder({ onOpen, onAdd }: { onOpen: (dish: GuestDish) => void; onAdd: (dish: GuestDish) => void }) {
  const { t, data, diet } = useGuest();
  const [mood, setMood] = useState<Mood>("CHEF");
  const [budget, setBudget] = useState("");
  const picks = findByMood(data.items, mood, Number(budget) || null, diet);
  return (
    <div className="motion-enter space-y-3 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-zinc-900">{t("finderText")}</p>
        <input type="number" min={1} inputMode="numeric" value={budget} onChange={(event) => setBudget(event.target.value)} aria-label={t("budget", { c: data.restaurant.currency })} placeholder={t("budget", { c: data.restaurant.currency })} className={cn(FIELD, "w-36 py-2 text-xs")} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MOODS.map((m) => <Chip key={m} active={mood === m} onClick={() => setMood(m)}>{t(`mood_${m}` as TextKey)}</Chip>)}
      </div>
      {picks.length ? <DishStrip title="" dishes={picks} onOpen={onOpen} onAdd={onAdd} /> : <p className="text-xs text-zinc-500">{t("noDishes")}</p>}
    </div>
  );
}

function ComboCard({ combo, onAdd }: { combo: GuestCombo; onAdd: () => void }) {
  const { t, money, data } = useGuest();
  return (
    <div className="flex flex-col rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
      <DishPhoto url={combo.imageUrl} name={combo.name} className="mb-3 h-28 w-full rounded-xl" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {combo.badgeText && <span className="mb-1 inline-block rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">{combo.badgeText}</span>}
          <h3 className="break-words text-sm font-bold text-zinc-900">{combo.name}</h3>
        </div>
        <div className="shrink-0 text-end">
          <p className="text-sm font-bold text-amber-700">{money(combo.comboPrice)}</p>
          {combo.originalPrice > combo.comboPrice && <p className="text-[11px] text-zinc-500 line-through">{money(combo.originalPrice)}</p>}
        </div>
      </div>
      {combo.description && <p className="mt-1 text-xs text-zinc-600">{combo.description}</p>}
      <p className="mt-2 text-[11px] text-zinc-600">{t("includes")}: {combo.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}</p>
      <div className="flex-1" />
      {combo.isAvailable
        ? data.cx.guestOrderingEnabled && <Button size="sm" className="mt-3 w-full" data-add-to-cart aria-label={`${t("add")}: ${combo.name}`} onClick={onAdd}><Plus className="h-3.5 w-3.5" />{t("add")}</Button>
        : <p className="mt-3 rounded-lg bg-white/70 py-1.5 text-center text-xs font-semibold text-zinc-600">{t("soldOut")}</p>}
    </div>
  );
}

const TOOL = "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer";

export function MenuTab({ filter, setFilter, cartDishIds, viewedIds, onOpen, onAdd, onReorder, above }: MenuView & {
  cartDishIds: string[]; viewedIds: string[]; onOpen: (dish: GuestDish) => void; onAdd: (entry: CartEntry, name: string) => void; onReorder?: () => void; above?: React.ReactNode;
}) {
  const { t, data, diet, setDiet, favourites } = useGuest();
  const [panel, setPanel] = useState<"" | "filters" | "diet" | "finder">("");
  const search = useDeferredValue(filter.search);
  const dishes = useMemo(() => filterMenu(data.items, { ...filter, search }, diet, favourites), [data.items, diet, favourites, filter, search]);
  const suggestions = useMemo(
    () => (data.cx.recommendationsEnabled ? buildDishRecommendations(data.items, cartDishIds, { prefs: diet }) : []),
    [cartDishIds, data.cx.recommendationsEnabled, data.items, diet],
  );
  const trending = useMemo(() => data.items.filter((d) => d.isAvailable && d.todayOrdersCount > 0).sort((a, b) => b.todayOrdersCount - a.todayOrdersCount).slice(0, 6), [data.items]);
  const viewed = viewedIds.flatMap((id) => data.items.find((d) => d.id === id) ?? []).slice(0, 8);

  const addDish = (dish: GuestDish) => onAdd(makeEntry({ menuItemId: dish.id, quantity: 1, modifierIds: [], notes: "" }), dish.name);
  const browsing = !filter.categoryId && !filter.search && !filter.favouritesOnly;
  const flip = (name: typeof panel) => setPanel(panel === name ? "" : name);
  const extra = filter.sort !== "default" || filter.maxPrice !== null || filter.maxSpice !== "EXTRA_HOT" || filter.availableOnly;

  return (
    <div className="space-y-4">
      {above}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input type="search" value={filter.search} onChange={(event) => setFilter({ search: event.target.value })} placeholder={t("search")} aria-label={t("search")} className={cn(FIELD, "ps-9 focus:ring-2 focus:ring-amber-500/20")} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([["vegetarianOnly", "veg"], ["veganOnly", "vegan"], ["glutenFreeOnly", "glutenFree"]] as const).map(([flag, label]) => (
            <Chip key={flag} active={diet[flag]} onClick={() => setDiet({ ...diet, [flag]: !diet[flag] })}>{t(label)}</Chip>
          ))}
          {data.cx.favouritesEnabled && <Chip active={filter.favouritesOnly} onClick={() => setFilter({ favouritesOnly: !filter.favouritesOnly })}>{t("onlyFavourites")}</Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-expanded={panel === "filters"} onClick={() => flip("filters")} className={cn(TOOL, extra ? "border-amber-600 bg-amber-50 text-amber-900" : "border-zinc-200 bg-white text-zinc-700")}>
            <SlidersHorizontal className="h-3.5 w-3.5" />{t("filters")}<ChevronDown className={cn("h-3 w-3 transition-transform", panel === "filters" && "rotate-180")} />
          </button>
          {data.cx.showIngredientsAndAllergens && (
            <button type="button" aria-expanded={panel === "diet"} onClick={() => flip("diet")} className={cn(TOOL, diet.allergens.length ? "border-rose-400 bg-rose-50 text-rose-800" : "border-zinc-200 bg-white text-zinc-700")}>
              <ShieldAlert className="h-3.5 w-3.5" />{t("allergies")}{diet.allergens.length > 0 && ` (${diet.allergens.length})`}
            </button>
          )}
          <button type="button" aria-expanded={panel === "finder"} onClick={() => flip("finder")} className={cn(TOOL, "border-amber-200 bg-amber-50/60 text-amber-800")}>
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />{t("finder")}
          </button>
          {onReorder && (
            <button type="button" onClick={onReorder} className={cn(TOOL, "border-emerald-200 bg-emerald-50 text-emerald-800")}>
              <RefreshCw className="h-3 w-3" />{t("orderAgain")}
            </button>
          )}
        </div>
        {panel === "filters" && <FilterPanel filter={filter} setFilter={setFilter} />}
        {panel === "diet" && <DietPanel />}
        {panel === "finder" && <MealFinder onOpen={onOpen} onAdd={addDish} />}
      </div>

      {browsing && (
        <>
          <DishStrip title={t("trending")} icon={<Flame className="h-4 w-4 text-rose-600" />} dishes={trending} note={(d) => t("orderedToday", { n: d.todayOrdersCount })} onOpen={onOpen} onAdd={addDish} />
          {suggestions.slice(0, 3).map((group) => <DishStrip key={group.key} title={t(`rec_${group.key}` as TextKey)} icon={<Sparkles className="h-4 w-4 text-amber-600" />} dishes={group.items} onOpen={onOpen} onAdd={addDish} />)}
          <DishStrip title={t("recentlyViewed")} dishes={viewed} onOpen={onOpen} onAdd={addDish} />
          {data.combos.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-900"><Sparkles className="h-4 w-4 text-amber-600" />{t("combos")}</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.combos.map((combo) => <ComboCard key={combo.id} combo={combo} onAdd={() => onAdd(makeEntry({ comboDealId: combo.id, quantity: 1, modifierIds: [], notes: "" }), combo.name)} />)}
              </div>
            </section>
          )}
        </>
      )}

      {dishes.length ? (
        <div className="grid grid-cols-1 gap-3">
          {dishes.map((dish) => <DishCard key={dish.id} dish={dish} onOpen={() => onOpen(dish)} onAdd={() => addDish(dish)} />)}
        </div>
      ) : (
        <Empty title={data.items.length ? t("noDishes") : t("noMenuYet")}>
          {data.items.length > 0 && <Button size="sm" variant="outline" className="mt-3" onClick={() => setFilter(NO_FILTER)}>{t("clearFilters")}</Button>}
        </Empty>
      )}
    </div>
  );
}
