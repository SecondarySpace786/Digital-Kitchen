"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bot, Plus, Send, Sparkles } from "lucide-react";
import type { TextKey } from "@/lib/cx/i18n";
import { priceFrom } from "@/lib/cx/menu-filter";
import { useGuest, type GuestDish as MenuItem } from "./guest-context";
import { AllergyWarning, DishFacts, needsOptions } from "./menu/DishCard";
import { Sheet } from "./Sheet";

interface ChatMessage {
  from: "bot" | "guest";
  text: string;
  dishes?: MenuItem[];
}

const QUICK_PROMPTS = [["mood_SPICY", "spicy"], ["mood_CHEF", "chef special"], ["mood_QUICK", "quick"], ["veg", "vegetarian"], ["rec_drinks", "drinks"]] as const satisfies [TextKey, string][];

const STOP_WORDS = new Set([
  "hai",
  "hain",
  "kya",
  "koi",
  "chahiye",
  "chahye",
  "do",
  "dein",
  "please",
  "menu",
  "se",
  "best",
  "dish",
  "dishes",
  "food",
  "something",
  "want",
  "have",
  "with",
  "under",
  "tak",
  "mein",
  "main",
  "ka",
  "ki",
  "ke",
]);

function findBestMenuMatches(query: string, items: MenuItem[]): MenuItem[] {
  const q = query.trim().toLowerCase();
  if (!q || items.length === 0) return [];

  const budgetMatch = q.match(/(?:under|below|tak|budget|rs\.?|pkr|\$)\s*(\d+)/);
  const maxPrice = budgetMatch ? Number(budgetMatch[1]) : null;

  const wantsSpicy =
    /\b(spicy|tikha|teekha|mirch|masala|hot|chili|chilli|peri)\b/.test(q);
  const wantsVeg = /\b(veg|vegetarian|sabzi|vegan|salad|healthy)\b/.test(q);
  const wantsQuick = /\b(quick|fast|jaldi|light|snack|fries)\b/.test(q);
  const wantsSweet = /\b(sweet|meetha|dessert|cake|brownie|ice|waffle)\b/.test(
    q
  );
  const wantsDrink =
    /\b(drink|drinks|chai|tea|coffee|latte|espresso|shake|juice|mint|cola|mojito)\b/.test(
      q
    );

  const tokens = q
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const scored = items.map((item) => {
    let score = 0;
    const name = item.name.toLowerCase();
    const desc = (item.description ?? "").toLowerCase();
    const cat = item.categoryName.toLowerCase();
    const hay = `${name} ${desc} ${cat}`;

    if (maxPrice !== null) {
      if (item.basePrice <= maxPrice) score += 15;
      else score -= 40;
    }

    for (const token of tokens) {
      if (name.includes(token)) score += 25;
      else if (cat.includes(token)) score += 15;
      else if (desc.includes(token)) score += 10;
    }

    if (wantsSpicy) {
      if (
        item.spiceLevel === "HOT" ||
        item.spiceLevel === "EXTRA_HOT" ||
        item.spiceLevel === "MEDIUM"
      ) {
        score += 20;
      } else if (hay.includes("spicy") || hay.includes("peri")) {
        score += 15;
      }
    }

    if (wantsVeg && (item.isVegetarian || item.isVegan)) {
      score += 22;
    }

    if (wantsQuick && item.prepTimeMinutes <= 12) {
      score += 16;
    }

    if (
      wantsSweet &&
      (cat.includes("dessert") ||
        cat.includes("sweet") ||
        hay.includes("cake") ||
        hay.includes("brownie") ||
        hay.includes("tiramisu"))
    ) {
      score += 22;
    }

    if (
      wantsDrink &&
      (cat.includes("drink") ||
        cat.includes("beverage") ||
        cat.includes("coffee") ||
        cat.includes("tea") ||
        hay.includes("latte") ||
        hay.includes("shake") ||
        hay.includes("mojito"))
    ) {
      score += 22;
    }

    if (q.includes("special") || q.includes("featured") || q.includes("best")) {
      if (item.isFeatured) score += 20;
    }

    if (score > 0 && item.isFeatured) {
      score += 3;
    }

    return { item, score };
  });

  const positive = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((s) => s.item);

  return positive;
}

/** Finds dishes on this restaurant's own menu. It runs on the phone and calls no paid service. */
export function GuestAiMenuChat({ raised, onAdd, onOpen }: { raised: boolean; onAdd: (dish: MenuItem) => void; onOpen: (dish: MenuItem) => void }) {
  const { t, data, money } = useGuest();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const ask = (query: string, shown = query) => {
    if (!query.trim()) return;
    const available = data.items.filter((dish) => dish.isAvailable);
    const matches = findBestMenuMatches(query, available);
    const featured = matches.length ? [] : available.filter((dish) => dish.isFeatured).slice(0, 3);
    const allergy = /allerg|الرجی/i.test(query);
    setMessages((current) => [
      ...current,
      { from: "guest", text: shown },
      { from: "bot", text: allergy ? t("aiAllergy") : matches.length ? t("aiMatch") : featured.length ? t("aiFallback") : t("aiNone"), dishes: allergy ? [] : [...matches, ...featured] },
    ]);
    setInput("");
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`fixed end-4 z-30 inline-flex items-center gap-2 rounded-full bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg transition-all hover:bg-amber-700 cursor-pointer ${raised ? "bottom-22" : "bottom-5"}`}>
        <Sparkles className="h-4 w-4" />{t("aiTitle")}
      </button>
      {open && (
        <Sheet
          title={<span className="flex items-center gap-2"><Bot className="h-5 w-5 text-amber-600" />{t("aiTitle")}</span>}
          eyebrow={data.restaurant.name}
          onClose={() => setOpen(false)}
          footer={
            <>
              <div className="mb-2.5 flex gap-1.5 overflow-x-auto">
                {QUICK_PROMPTS.map(([key, query]) => <button key={key} type="button" onClick={() => ask(query, t(key))} className="min-h-9 shrink-0 rounded-full border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700 hover:bg-amber-50 cursor-pointer">{t(key)}</button>)}
              </div>
              <form onSubmit={(event) => { event.preventDefault(); ask(input); }} className="flex items-center gap-2">
                <input value={input} maxLength={200} onChange={(event) => setInput(event.target.value)} placeholder={t("aiHint")} aria-label={t("aiHint")} className="h-11 min-w-0 flex-1 rounded-xl border border-zinc-200 px-3 text-sm outline-none focus:border-amber-500" />
                <button type="submit" aria-label={t("send")} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"><Send className="h-4 w-4 rtl:-scale-x-100" /></button>
              </form>
            </>
          }
        >
          <div className="min-h-48 space-y-3" aria-live="polite">
            {[{ from: "bot", text: t("aiHello") } as ChatMessage, ...messages].map((message, i) => (
              <div key={i} className={message.from === "guest" ? "flex justify-end" : "space-y-2"}>
                <p className={message.from === "guest" ? "max-w-[82%] break-words rounded-2xl rounded-ee-sm bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white" : "w-fit max-w-[88%] rounded-2xl rounded-es-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-800"}>{message.text}</p>
                {message.dishes?.map((dish) => (
                  <div key={dish.id} className="rounded-2xl border border-zinc-200 bg-white p-3 text-xs shadow-xs">
                    <div className="flex items-start justify-between gap-2 font-bold text-zinc-900"><span className="break-words">{dish.name}</span><span className="shrink-0">{money(priceFrom(dish))}</span></div>
                    <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-zinc-500"><DishFacts dish={dish} /></div>
                    <AllergyWarning dish={dish} className="mt-1" />
                    {data.cx.guestOrderingEnabled && (
                      <button
                        type="button"
                        {...(needsOptions(dish) ? {} : { "data-add-to-cart": true })}
                        onClick={() => {
                          if (!needsOptions(dish)) return onAdd(dish);
                          setOpen(false);
                          onOpen(dish);
                        }}
                        className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-lg bg-zinc-900 px-3 font-semibold text-white hover:bg-zinc-800 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />{needsOptions(dish) ? t("chooseOptions") : t("add")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
            <div ref={end} />
          </div>
        </Sheet>
      )}
    </>
  );
}
