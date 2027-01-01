"use client";

import { sizedImage } from "@/lib/image-url";
import React, { useState } from "react";
import { Heart, Plus, ScanLine, Search, UtensilsCrossed } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency } from "@/lib/utils";
import type { PosData } from "@/services/pos/catalog.service";
import { field } from "./styles";

export type Dish = PosData["dishes"][number];

const NEW_FOR_MS = 14 * 86_400_000;

interface CatalogProps {
  data: PosData;
  inCart: Map<string, number>;
  favourites: string[];
  onFavourite: (id: string) => void;
  onDish: (dish: Dish) => void;
  onCombo: (id: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
}

export function Catalog({ data, inCart, favourites, onFavourite, onDish, onCombo, searchRef }: CatalogProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [openedAt] = useState(() => Date.now());
  const query = search.trim().toLowerCase();
  const categoryName = new Map(data.categories.map((c) => [c.id, c.name]));

  const filters: Record<string, (dish: Dish) => boolean> = {
    ALL: () => true,
    FAV: (d) => favourites.includes(d.id),
    POPULAR: (d) => data.popularIds.includes(d.id),
    NEW: (d) => openedAt - d.createdAt < NEW_FOR_MS,
    FEATURED: (d) => d.isFeatured,
    VEG: (d) => d.isVegetarian,
    AVAILABLE: (d) => d.isAvailable,
    SOLD_OUT: (d) => !d.isAvailable,
  };
  // A search looks through the whole menu, whichever category is open.
  const dishes = data.dishes.filter((dish) =>
    query
      ? `${dish.name} ${categoryName.get(dish.categoryId) ?? ""}`.toLowerCase().includes(query)
      : (filters[category] ?? ((d: Dish) => d.categoryId === category))(dish),
  );
  const combos = data.combos.filter((c) => (query ? c.name.toLowerCase().includes(query) : category === "COMBOS"));

  const tabs = [
    ["ALL", "All items"],
    ["FAV", "Favourites"],
    ["POPULAR", "Frequently ordered"],
    ["COMBOS", `Combos (${data.combos.length})`],
    ...data.categories.map((c) => [c.id, c.name]),
    ["NEW", "Recently added"],
    ["FEATURED", "Featured"],
    ["VEG", "Vegetarian"],
    ["AVAILABLE", "Available"],
    ["SOLD_OUT", "Sold out"],
  ];

  /** Enter adds the barcode's dish, or the only match. A scanner types the code and presses Enter. */
  const submitSearch = () => {
    if (!query) return;
    const coded = data.dishes.find((d) => d.id === data.settings.barcodes[search.trim()]);
    const match = coded ?? (dishes.length + combos.length === 1 ? dishes[0] : undefined);
    if (match) onDish(match);
    else if (dishes.length + combos.length === 1) onCombo(combos[0].id);
    else {
      toast({ variant: "error", title: dishes.length ? "Several items match" : `Nothing matches "${search.trim()}"` });
      return;
    }
    setSearch("");
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-col gap-2.5" aria-label="Menu">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input
          ref={searchRef}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submitSearch()}
          placeholder="Search a dish or scan a barcode (F2)"
          aria-label="Search menu or scan barcode"
          className={cn(field, "pl-9 pr-9")}
        />
        <ScanLine className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" />
      </div>

      <div className="flex shrink-0 gap-1.5 overflow-x-auto pb-1">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setCategory(id)}
            aria-pressed={category === id}
            className={cn(
              "motion-button h-9 shrink-0 rounded-xl border px-3 text-xs font-semibold cursor-pointer",
              category === id ? "border-amber-600 bg-amber-600 text-white" : "border-zinc-200 bg-white text-zinc-600",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] content-start gap-2.5 overflow-y-auto pb-2">
        {combos.map((combo) => (
          <button
            key={combo.id}
            type="button"
            onClick={() => onCombo(combo.id)}
            className="motion-button flex min-h-32 flex-col justify-between rounded-2xl border border-amber-500 bg-white p-3 text-left cursor-pointer"
          >
            <span>
              <Badge variant="warning" className="text-[9px]">Combo</Badge>
              <span className="mt-1 block text-xs font-bold text-zinc-900 line-clamp-2">{combo.name}</span>
              <span className="mt-1 block text-[10px] text-zinc-500 line-clamp-2">{combo.contents}</span>
            </span>
            <span className="mt-2 text-xs font-extrabold text-amber-800">{formatCurrency(combo.price, data.restaurant.currency)}</span>
          </button>
        ))}
        {dishes.map((dish) => (
          <article
            key={dish.id}
            className={cn("relative rounded-2xl border border-zinc-200 bg-white", !dish.isAvailable && "opacity-55")}
          >
            <button
              type="button"
              onClick={() => onDish(dish)}
              disabled={!dish.isAvailable}
              className="motion-button flex h-full w-full flex-col justify-between rounded-2xl p-2.5 text-left cursor-pointer disabled:cursor-not-allowed"
            >
              <span className="block w-full">
                {data.settings.showImages && (
                  <span className="mb-2 flex h-20 w-full items-center justify-center overflow-hidden rounded-xl bg-zinc-100 sm:h-24">
                    {dish.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={sizedImage(dish.imageUrl, 320)} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <UtensilsCrossed className="h-6 w-6 text-zinc-300" />
                    )}
                  </span>
                )}
                <span className={cn("block text-xs font-bold leading-snug text-zinc-900 line-clamp-2", !data.settings.showImages && "pr-8")}>
                  {dish.name}
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {!dish.isAvailable && <Badge variant="danger" className="text-[9px]">Sold out</Badge>}
                  {dish.isFeatured && <Badge variant="warning" className="text-[9px]">Featured</Badge>}
                  {dish.variants.length + dish.modifiers.length > 0 && <Badge className="text-[9px]">Options</Badge>}
                  {dish.prepTimeMinutes > 0 && <span className="text-[10px] text-zinc-400">{dish.prepTimeMinutes} min</span>}
                </span>
              </span>
              <span className="mt-2 flex w-full items-center justify-between gap-1">
                <span className="text-xs font-extrabold text-zinc-900">{formatCurrency(dish.basePrice, data.restaurant.currency)}</span>
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-600 text-white">
                  <Plus className="h-4 w-4" />
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => onFavourite(dish.id)}
              aria-label={`Favourite ${dish.name}`}
              aria-pressed={favourites.includes(dish.id)}
              className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-zinc-400 cursor-pointer"
            >
              <Heart className={cn("h-3.5 w-3.5", favourites.includes(dish.id) && "fill-rose-500 text-rose-500")} />
            </button>
            {inCart.has(dish.id) && (
              <span key={inCart.get(dish.id)} className="motion-overlay absolute left-2 top-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-600 px-1.5 text-[11px] font-extrabold text-white">
                {inCart.get(dish.id)}
              </span>
            )}
          </article>
        ))}
        {!dishes.length && !combos.length && (
          <p className="col-span-full rounded-2xl border border-dashed border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500">
            {data.dishes.length ? "Nothing here. Try another category or search." : "Add dishes in Menu to start selling."}
          </p>
        )}
      </div>
    </section>
  );
}
