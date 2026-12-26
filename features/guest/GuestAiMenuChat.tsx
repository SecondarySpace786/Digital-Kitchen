"use client";

import { exitMotion } from "@/components/motion/exitMotion";
import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  Clock,
  Flame,
  Plus,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import type { GuestExperienceData } from "@/features/guest/GuestTableApp";

type MenuItem = GuestExperienceData["items"][number];

interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  matches?: MenuItem[];
}

const QUICK_PROMPTS = [
  "Spicy chicken",
  "Chef special",
  "Quick bite",
  "Vegetarian",
  "Drinks",
];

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

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  sender: "bot",
  text: "Assalam o Alaikum!\nWhat would you like to order today?",
};

export function GuestAiMenuChat({
  restaurantName,
  currency,
  items,
  hasCartItems,
  onQuickAdd,
  onOpenDetails,
}: {
  restaurantName: string;
  currency: string;
  items: MenuItem[];
  hasCartItems: boolean;
  onQuickAdd: (item: MenuItem) => void;
  onOpenDetails: (item: MenuItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);

  const scrollRef = useRef<HTMLDivElement>(null);

  const closeChat = () => {
    setOpen(false);
    setMessages([WELCOME_MESSAGE]);
    setInput("");
  };

  useEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeChat();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const handleAsk = (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: query,
    };

    const matches = findBestMenuMatches(query, items);
    const fallbackFeatured =
      matches.length === 0
        ? items.filter((i) => i.isFeatured).slice(0, 3)
        : [];

    const botMsg: ChatMessage =
      matches.length > 0
        ? {
            id: `b-${Date.now() + 1}`,
            sender: "bot",
            text: "Best match from our menu:",
            matches,
          }
        : fallbackFeatured.length > 0
        ? {
            id: `b-${Date.now() + 1}`,
            sender: "bot",
            text: "No exact match found, but you might love our Chef Specials:",
            matches: fallbackFeatured,
          }
        : {
            id: `b-${Date.now() + 1}`,
            sender: "bot",
            text: "Sorry, no matching dish was found. Try searching by dish name, spice level, or category.",
          };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    setInput("");
  };

  return (
    <>
      {/* Floating AI Menu Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open AI Menu Assistant"
        className={`fixed right-4 z-30 inline-flex items-center gap-2 rounded-full bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg hover:bg-amber-700 transition-all cursor-pointer ${
          hasCartItems ? "bottom-20" : "bottom-5"
        }`}
      >
        <Sparkles className="h-4 w-4" />
        AI Menu
      </button>

      {/* AI Menu Chat Drawer / Modal */}
      {open && (
        <div
          onClick={closeChat}
          ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-end justify-end bg-zinc-950/45 p-0 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[82vh] sm:h-[580px] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-zinc-200 bg-[#f8f7f4] shadow-2xl"
          >
            {/* Chat Header */}
            <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-zinc-900">
                    AI Menu Assistant
                  </p>
                  <p className="text-[11px] text-zinc-500">{restaurantName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeChat}
                aria-label="Close AI Menu"
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              className="flex-1 space-y-3 overflow-y-auto p-4"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.sender === "user"
                      ? "flex justify-end"
                      : "flex flex-col items-start gap-2"
                  }
                >
                  <div
                    className={
                      msg.sender === "user"
                        ? "max-w-[82%] rounded-2xl rounded-br-sm bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white shadow-xs"
                        : "max-w-[88%] whitespace-pre-line rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-800 shadow-2xs"
                    }
                  >
                    {msg.text}
                  </div>

                  {/* Dish Match Cards */}
                  {msg.matches && msg.matches.length > 0 && (
                    <div className="w-full space-y-2">
                      {msg.matches.map((dish) => (
                        <div
                          key={dish.id}
                          className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-bold text-zinc-900">
                                  {dish.name}
                                </p>
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  {dish.categoryName}
                                </span>
                              </div>
                              {dish.description && (
                                <p className="mt-1 line-clamp-2 text-[11px] text-zinc-600">
                                  {dish.description}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 text-xs font-extrabold text-zinc-900">
                              {formatCurrency(dish.basePrice, currency)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-2">
                            <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {dish.prepTimeMinutes} min
                              </span>
                              {dish.spiceLevel !== "NONE" && (
                                <span className="inline-flex items-center gap-0.5 font-semibold text-rose-600">
                                  <Flame className="h-3 w-3" />
                                  {dish.spiceLevel}
                                </span>
                              )}
                              {dish.isVegetarian && (
                                <span className="font-semibold text-emerald-700">
                                  Veg
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {(dish.variants.length > 0 ||
                                dish.modifiers.length > 0) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    closeChat();
                                    onOpenDetails(dish);
                                  }}
                                  className="rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                                >
                                  Customize
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onQuickAdd(dish)}
                                className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-zinc-800 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                Add
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Quick Suggestion Chips */}
            <div className="flex gap-1.5 overflow-x-auto border-t border-zinc-200 bg-white px-3 py-2">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleAsk(prompt)}
                  className="shrink-0 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:border-amber-300 hover:bg-amber-50 cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAsk(input);
              }}
              className="flex items-center gap-2 border-t border-zinc-200 bg-white p-3"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask for spicy chicken, veg dishes, drinks..."
                className="h-10 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
