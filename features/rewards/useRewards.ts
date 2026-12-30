"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveData } from "@/components/realtime/hooks";
import type { Wire } from "@/features/complaints/request";
import { hasText, type CxLanguage, type Translate } from "@/lib/cx/i18n";
import { LIVE_RESTART } from "@/lib/realtime/connection";
import { TOPICS } from "@/lib/realtime/topics";
import type { RewardAction, RewardsView } from "@/services/loyalty/customer-rewards.service";

export type RewardsData = Wire<RewardsView>;
export type Me = NonNullable<RewardsData["me"]>;
export type MemberMe = Extract<Me, { vouchers: unknown }>;
export const isMember = (me: RewardsData["me"]): me is MemberMe => !!me && !!me.member;

export class RewardsError extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

/** Calls the customer's rewards API and answers in their language. */
export async function rewardsApi<T>(slug: string, words: { t: Translate; lang: CxLanguage }, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api/public/r/${slug}/rewards`, { method, cache: "no-store", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) })
    .catch(() => { throw new RewardsError(words.t("errNetwork"), "NETWORK"); });
  const payload = await response.json().catch(() => null);
  if (response.ok) return payload as T;
  const code: string = payload?.error?.code ?? "UNKNOWN";
  const translated = hasText(`err_${code}`) ? words.t(`err_${code}` as never) : words.t("err");
  throw new RewardsError(words.lang === "en" ? (payload?.error?.message ?? translated) : translated, code);
}

/** `who` changes when the visitor signs in or out, so one person's points never show for another. */
export function useRewards(slug: string, who: string, words: { t: Translate; lang: CxLanguage }) {
  const [state, setState] = useState<{ who: string; data: RewardsData | null; off: boolean; error: string }>({ who, data: null, off: false, error: "" });
  const { t, lang } = words;
  const load = useCallback(async () => {
    try {
      const data = await rewardsApi<RewardsData>(slug, { t, lang });
      setState({ who, data, off: false, error: "" });
    } catch (error) {
      const failed = error as RewardsError;
      setState((current) => ({ who, data: current.who === who ? current.data : null, off: failed.code === "LOYALTY_SETUP_NEEDED", error: failed.message }));
    }
  }, [lang, slug, t, who]);
  const listener = useRef(who);
  useEffect(() => {
    if (listener.current === who) return;
    listener.current = who;
    window.dispatchEvent(new Event(LIVE_RESTART));
  }, [who]);
  const refresh = useLiveData(TOPICS.guestRewards, load);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const act = useCallback(async (action: RewardAction) => {
    await rewardsApi(slug, { t, lang }, "POST", action);
    await refresh();
  }, [lang, refresh, slug, t]);
  const mine = state.who === who;
  return { data: mine ? state.data : null, off: state.off, error: mine ? state.error : "", refresh, act };
}
export type Rewards = ReturnType<typeof useRewards>;
