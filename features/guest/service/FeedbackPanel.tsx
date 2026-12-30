"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MessageSquareHeart, Star, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { TextKey } from "@/lib/cx/i18n";
import { cn } from "@/lib/utils";
import { useGuest } from "../guest-context";
import { CARD, Chip, Empty, FIELD } from "../parts";
import { useSendId } from "../useCart";

/** Saved in English, so staff reports group them whatever language the guest reads. */
const TAGS = { tag_food: "Delicious Food", tag_fast: "Fast Service", tag_staff: "Friendly Staff", tag_place: "Cozy Vibe", tag_portion: "Great Portions", tag_clean: "Clean Table", tag_value: "Worth Every Penny" } as const;
type Tag = keyof typeof TAGS;
const PARTS = [["foodRating", "rateFood"], ["serviceRating", "rateService"], ["ambienceRating", "ratePlace"], ["valueRating", "rateValue"]] as const;

function Stars({ label, value, onChange, small }: { label: string; value: number; onChange: (value: number) => void; small?: boolean }) {
  const { t } = useGuest();
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={t("starsOf", { n })} onClick={() => onChange(n)} className={cn("transition-transform active:scale-95 cursor-pointer", small ? "p-1" : "p-1.5")}>
          <Star className={cn(small ? "h-5 w-5" : "h-8 w-8", n <= value ? "fill-amber-400 text-amber-500" : "text-zinc-300")} />
        </button>
      ))}
    </div>
  );
}

const BLANK = { rating: 0, foodRating: 0, serviceRating: 0, ambienceRating: 0, valueRating: 0, comment: "", orderId: "" };

/** Nothing is preselected: a rating means what the guest really chose. */
export function FeedbackPanel({ name }: { name: string }) {
  const { t, api, attempt, data, slug, token, refresh, clock } = useGuest();
  const { toast } = useToast();
  const send = useSendId("review");
  const [form, setForm] = useState(BLANK);
  const [tags, setTags] = useState<Tag[]>([]);
  const [recommend, setRecommend] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const orders = [...data.activeOrders.filter((o) => o.mine), ...data.pastOrders].filter((o) => o.status !== "CANCELLED");
  const orderId = form.orderId || orders[0]?.id || "";

  if (!data.cx.feedbackEnabled) return <Empty title={t("serviceOff")} />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.rating) return void toast({ variant: "warning", title: t("chooseStars") });
    setBusy(true);
    const body = {
      rating: form.rating, tags: tags.map((tag) => TAGS[tag]), comment: form.comment.trim(), guestName: name.trim(), ...(orderId ? { orderId } : {}),
      ...Object.fromEntries(PARTS.flatMap(([key]) => (form[key] ? [[key, form[key]]] : []))), ...(recommend === null ? {} : { wouldRecommend: recommend }),
    };
    await attempt(async () => {
      const { updated } = await api<{ updated: boolean }>("/reviews", "POST", { ...body, requestId: send.idFor(body) });
      setForm(BLANK);
      setTags([]);
      setRecommend(null);
      toast({ variant: "success", title: updated ? t("feedbackUpdated") : t("feedbackThanks") });
      await refresh();
    });
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <section className="flex items-center justify-between rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-4 shadow-xs">
        <p className="flex items-center gap-2 text-2xl font-black text-zinc-900"><Star className="h-6 w-6 fill-amber-400 text-amber-500" />{data.reviewStats.count ? data.reviewStats.average.toFixed(1) : "–"}</p>
        <p className="text-xs text-zinc-600">{t("reviewsCount", { n: data.reviewStats.count })}</p>
      </section>

      {!orders.length ? <Empty title={t("feedbackAfterOrder")} /> : (
        <form onSubmit={(event) => void submit(event)} className={cn(CARD, "space-y-4")}>
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900"><MessageSquareHeart className="h-4 w-4 text-amber-600" />{t("rateTitle")}</h2>
          {orders.length > 1 && (
            <label className="block text-xs font-semibold text-zinc-700">{t("whichOrder")}
              <select value={orderId} onChange={(event) => setForm({ ...form, orderId: event.target.value })} className={cn(FIELD, "mt-1 font-normal")}>
                {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNumber} · {clock(o.createdAt)}</option>)}
              </select>
            </label>
          )}
          <div className="flex justify-center rounded-xl bg-zinc-50 p-3"><Stars label={t("rateTitle")} value={form.rating} onChange={(rating) => setForm({ ...form, rating })} /></div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {PARTS.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3 py-2">
                <span className="text-xs font-semibold text-zinc-700">{t(label)}</span>
                <Stars small label={t(label)} value={form[key]} onChange={(value) => setForm({ ...form, [key]: value })} />
              </div>
            ))}
          </div>
          <div>
            <p className="text-xs font-semibold text-zinc-700">{t("stoodOut")}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(Object.keys(TAGS) as Tag[]).map((tag) => <Chip key={tag} active={tags.includes(tag)} onClick={() => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag])}>{t(tag as TextKey)}</Chip>)}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800"><ThumbsUp className="h-3.5 w-3.5 text-emerald-600" />{t("recommend")}</span>
            <span className="flex gap-1.5">
              <Chip active={recommend === true} onClick={() => setRecommend(recommend === true ? null : true)}>{t("yes")}</Chip>
              <Chip active={recommend === false} onClick={() => setRecommend(recommend === false ? null : false)}>{t("no")}</Chip>
            </span>
          </div>
          <textarea rows={3} maxLength={600} value={form.comment} onChange={(event) => setForm({ ...form, comment: event.target.value })} placeholder={t("commentHint")} aria-label={t("commentHint")} className={FIELD} />
          <Button type="submit" className="w-full" isLoading={busy}>{t("sendFeedback")}</Button>
        </form>
      )}

      {data.restaurant.publicReviewsEnabled && (
        <Link href={`/reviews/${slug}?from=feedback&token=${encodeURIComponent(token)}`} className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-xs font-semibold text-amber-400 hover:bg-zinc-800">
          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{t("allReviews")}
        </Link>
      )}
    </div>
  );
}
