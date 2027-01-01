"use client";

import { fetchOnce } from "@/lib/request-key";
import React, { createContext, useCallback, useContext, useMemo, useRef } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { EMPTY_DIETARY_PREFERENCES, type DietaryPreferences } from "@/lib/cx/allergens";
import { directionOf, hasText, translator, type CxLanguage, type Translate } from "@/lib/cx/i18n";
import { formatCurrency } from "@/lib/utils";
import type { getGuestTableExperience } from "@/services/guest.service";
import { useStored } from "./useStored";

export type GuestData = Awaited<ReturnType<typeof getGuestTableExperience>>;
export type GuestDish = GuestData["items"][number];
export type GuestCombo = GuestData["combos"][number];
export type GuestOrder = GuestData["activeOrders"][number] | GuestData["pastOrders"][number];

export class GuestApiError extends Error {
  constructor(message: string, readonly code: string, readonly details?: unknown) {
    super(message);
  }
}

/** After this the guest hears that there is no answer, instead of watching a spinner. */
const ANSWER_WITHIN_MS = 30_000;

interface GuestContextValue {
  data: GuestData;
  slug: string;
  token: string;
  lang: CxLanguage;
  setLang: (lang: CxLanguage) => void;
  dir: "ltr" | "rtl";
  t: Translate;
  money: (amount: number) => string;
  clock: (time: string) => string;
  refresh: () => Promise<unknown>;
  /** Calls this table's API. Throws GuestApiError with a message in the guest's language. */
  api: <T = unknown>(path: string, method?: string, body?: unknown) => Promise<T>;
  /** Runs a step and shows the guest what went wrong, if anything did. */
  attempt: <T>(work: () => Promise<T>) => Promise<T | null>;
  diet: DietaryPreferences;
  setDiet: (diet: DietaryPreferences) => void;
  favourites: string[];
  toggleFavourite: (dishId: string) => void;
  /** Joins the current visit. Overlapping calls share one request, so a phone never holds two passes. */
  joinVisit: (code?: string) => Promise<unknown>;
}

const GuestContext = createContext<GuestContextValue | null>(null);

export function useGuest() {
  const value = useContext(GuestContext);
  if (!value) throw new Error("useGuest needs a GuestProvider.");
  return value;
}

const DIET_FLAGS = ["vegetarianOnly", "veganOnly", "glutenFreeOnly"] as const;

export function GuestProvider({ data, slug, token, refresh, children }: {
  data: GuestData; slug: string; token: string; refresh: () => Promise<unknown>; children: React.ReactNode;
}) {
  const { toast } = useToast();
  const saved = data.identity?.preference;
  const [chosenLang, storeLang] = useStored<CxLanguage | null>(`tableos_lang_${slug}`, null);
  const [localDiet, storeDiet] = useStored<DietaryPreferences | null>(`tableos_diet_${slug}`, null);
  const [localFavourites, storeFavourites] = useStored<string[] | null>(`tableos_favourites_${slug}`, null);

  const offered = data.cx.supportedLanguages;
  const wanted = chosenLang ?? (saved?.language as CxLanguage | undefined);
  const lang = wanted && offered.includes(wanted) ? wanted : data.cx.defaultLanguage;
  const t = useMemo(() => translator(lang), [lang]);

  const diet = useMemo<DietaryPreferences>(() => {
    if (localDiet) return localDiet;
    if (!saved) return EMPTY_DIETARY_PREFERENCES;
    const flags = Object.fromEntries(DIET_FLAGS.map((flag) => [flag, saved.diets.includes(flag)]));
    return { ...EMPTY_DIETARY_PREFERENCES, ...flags, allergens: saved.allergies };
  }, [localDiet, saved]);
  const favourites = useMemo(() => localFavourites ?? saved?.favourites ?? [], [localFavourites, saved]);

  const api = useCallback(
    async <T,>(path: string, method = "GET", body?: unknown): Promise<T> => {
      let response: Response;
      try {
        const url = `/api/public/r/${slug}/t/${token}${path}`;
        const init: RequestInit = { method, cache: "no-store", signal: AbortSignal.timeout(ANSWER_WITHIN_MS) };
        if (body !== undefined) Object.assign(init, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        // A payment that is reported twice would show staff money that was never sent.
        response = await (path === "/payments" && method === "POST" ? fetchOnce(url, { ...init, body: JSON.stringify(body) }) : fetch(url, init));
      } catch {
        throw new GuestApiError(t("errNetwork"), "NETWORK");
      }
      const payload = await response.json().catch(() => null);
      if (response.ok) return payload as T;
      const code: string = payload?.error?.code ?? "UNKNOWN";
      const key = `err_${code}`;
      // English guests get the server's own, more exact sentence.
      const translated = hasText(key) ? t(key) : t("err");
      throw new GuestApiError(lang === "en" ? (payload?.error?.message ?? translated) : translated, code, payload?.error?.details);
    },
    [lang, slug, t, token],
  );

  const joining = useRef<Promise<unknown> | null>(null);
  const joinVisit = useCallback(
    (code?: string) => (joining.current ??= api("/session", "POST", { code }).finally(() => { joining.current = null; })),
    [api],
  );

  const attempt = useCallback(
    async <T,>(work: () => Promise<T>): Promise<T | null> => {
      try {
        return await work();
      } catch (error) {
        toast({ variant: "error", title: t("err"), description: error instanceof GuestApiError ? error.message : t("errNetwork") });
        return null;
      }
    },
    [t, toast],
  );

  const remember = useCallback(
    (preference: Record<string, unknown>) => {
      // This phone already kept the choice, so a failed copy to the profile is not shown.
      if (data.identity?.linked) void api("/identity", "PUT", preference).catch(() => {});
    },
    [api, data.identity?.linked],
  );

  const value: GuestContextValue = {
    data, slug, token, lang, t, api, joinVisit, attempt, refresh, diet, favourites,
    dir: directionOf(lang),
    money: (amount) => formatCurrency(amount, data.restaurant.currency),
    clock: (time) => new Date(time).toLocaleTimeString(lang === "ur" ? "ur-PK" : "en-GB", { hour: "numeric", minute: "2-digit" }),
    setLang: (next) => {
      storeLang(next);
      remember({ language: next });
    },
    setDiet: (next) => {
      storeDiet(next);
      remember({ allergies: next.allergens, diets: DIET_FLAGS.filter((flag) => next[flag]) });
    },
    toggleFavourite: (dishId) => {
      const next = favourites.includes(dishId) ? favourites.filter((id) => id !== dishId) : [...favourites, dishId];
      storeFavourites(next);
      remember({ favourites: next });
    },
  };
  return <GuestContext.Provider value={value}>{children}</GuestContext.Provider>;
}
