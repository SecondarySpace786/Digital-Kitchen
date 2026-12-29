"use client";

import React from "react";
import { Plus, Sparkles } from "lucide-react";
import type { RecommendableDish, RecommendationGroup } from "@/lib/cx/recommendations";
import { formatCurrency } from "@/lib/utils";

interface GuestRecommendationsStripProps<T extends RecommendableDish> {
  groups: RecommendationGroup<T>[];
  currency: string;
  title?: string;
  onSelectDish: (dish: T) => void;
}

export function GuestRecommendationsStrip<T extends RecommendableDish>({
  groups,
  currency,
  title = "Recommended For You",
  onSelectDish,
}: GuestRecommendationsStripProps<T>) {
  const flat = groups.flatMap((g) => g.items.map((item) => ({ item, groupTitle: g.title })));
  const unique = flat.filter(
    (entry, idx, arr) => arr.findIndex((x) => x.item.id === entry.item.id) === idx
  ).slice(0, 6);

  if (unique.length === 0) return null;

  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-1.5">
        <Sparkles className="h-4 w-4 text-amber-500" />
        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{title}</h3>
      </div>
      <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {unique.map(({ item, groupTitle }) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectDish(item)}
            className="flex w-44 shrink-0 cursor-pointer flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-3 text-left shadow-xs transition-colors hover:border-amber-300 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <span className="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                {groupTitle}
              </span>
              <p className="mt-1.5 line-clamp-1 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {item.name}
              </p>
              <p className="text-[10px] text-zinc-500">{item.categoryName}</p>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {formatCurrency(item.basePrice, currency)}
              </span>
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-zinc-900 text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
