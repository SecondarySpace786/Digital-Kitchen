"use client";

import React, { useState } from "react";
import { Bell, Clock, CreditCard, Droplets, HelpCircle, Loader2, MapPin, MessageCircleQuestion, Phone, Receipt, Sparkles, StickyNote, Utensils, UtensilsCrossed, Wine, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { TextKey } from "@/lib/cx/i18n";
import type { RequestKind } from "@/lib/cx/service-requests";
import { formatRestaurantTimings } from "@/lib/restaurant-hours";
import { cn } from "@/lib/utils";
import { useGuest } from "../guest-context";
import { CARD, FIELD } from "../parts";
import { ComplaintCard } from "./ComplaintCard";
import { IdentityCard } from "./IdentityCard";

const ICONS: Record<RequestKind, LucideIcon> = {
  WAITER: Bell, WATER: Droplets, TISSUES: StickyNote, CUTLERY: Utensils, SAUCES: Wine, PLATES: UtensilsCrossed,
  CLEANING: Sparkles, BILL: Receipt, PAYMENT_HELP: CreditCard, ISSUE: MessageCircleQuestion, OTHER: HelpCircle,
};

function InfoCard() {
  const { t, data } = useGuest();
  const { restaurant } = data;
  const hours = formatRestaurantTimings(restaurant);
  const pay = restaurant.paymentInfo;
  const accounts = [[t("pay_EASYPAISA"), pay.easypaisaNumber], [t("pay_JAZZCASH"), pay.jazzcashNumber], [t("pay_BANK_TRANSFER"), pay.bankIban]].filter((row) => row[1]);
  return (
    <section className={cn(CARD, "space-y-2.5 text-xs text-zinc-700")}>
      <h2 className="text-sm font-bold text-zinc-900">{t("infoTitle")}</h2>
      {hours && <p className="flex items-start gap-2"><Clock className="h-4 w-4 shrink-0 text-amber-600" /><span><b>{t("hours")}:</b> <span dir="ltr">{hours}</span></span></p>}
      {restaurant.phone && <p className="flex items-start gap-2"><Phone className="h-4 w-4 shrink-0 text-amber-600" /><a dir="ltr" href={`tel:${restaurant.phone}`} className="font-semibold underline underline-offset-2">{restaurant.phone}</a></p>}
      {restaurant.address && <p className="flex items-start gap-2"><MapPin className="h-4 w-4 shrink-0 text-amber-600" /><span>{restaurant.address}</span></p>}
      <p className="flex items-start gap-2"><CreditCard className="h-4 w-4 shrink-0 text-amber-600" /><span><b>{t("accepted")}:</b> {restaurant.paymentMethods.map((m) => t(`pay_${m}` as TextKey)).join(", ")}</span></p>
      {accounts.length > 0 && (
        <div className="rounded-xl bg-zinc-50 p-3">
          <p className="font-bold text-zinc-900">{t("payInfo")}{pay.bankAccountTitle && ` · ${pay.bankAccountTitle}`}</p>
          {accounts.map(([label, value]) => <p key={label} className="mt-1 flex flex-wrap justify-between gap-x-3"><span>{label}</span><span dir="ltr" className="break-all font-mono">{value}</span></p>)}
        </div>
      )}
    </section>
  );
}

export function ServiceTab({ name, ask, asking }: { name: string; ask: (kind: RequestKind, message?: string) => Promise<boolean>; asking: string | null }) {
  const { t, data, api, attempt, refresh, clock } = useGuest();
  const [message, setMessage] = useState("");
  const [cancelling, setCancelling] = useState("");
  const { cx, serviceRequests } = data;
  const isOpen = (kind: RequestKind) => serviceRequests.some((r) => r.kind === kind && kind !== "OTHER");

  const cancel = async (id: string) => {
    setCancelling(id);
    if (await attempt(() => api(`/service-requests/${id}`, "DELETE"))) await refresh();
    setCancelling("");
  };

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <h2 className="text-sm font-bold text-zinc-900">{t("serviceTitle")}</h2>
        <p className="mt-0.5 text-xs text-zinc-500">{cx.waiterRequestsEnabled ? t("serviceText") : t("serviceOff")}</p>
        {cx.waiterRequestsEnabled && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {cx.requestKinds.filter((kind) => kind !== "OTHER").map((kind) => {
                const Icon = ICONS[kind];
                const open = isOpen(kind);
                return (
                  <button key={kind} type="button" disabled={asking !== null || open} onClick={() => void ask(kind)} className={cn("motion-button flex min-h-14 items-center gap-2 rounded-xl border px-3 py-2 text-start text-xs font-semibold cursor-pointer disabled:cursor-default", open ? "border-amber-300 bg-amber-50 text-amber-900" : "border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50")}>
                    {asking === kind ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Icon className="h-4 w-4 shrink-0 text-amber-600" />}
                    <span>{t(`k_${kind}` as TextKey)}{open && <span className="block text-[10px] font-normal">{t("alreadyAsked")}</span>}</span>
                  </button>
                );
              })}
            </div>
            {cx.requestKinds.includes("OTHER") && (
              <form className="mt-3 flex gap-2" onSubmit={async (event) => { event.preventDefault(); if (await ask("OTHER", message.trim())) setMessage(""); }}>
                <input required maxLength={250} value={message} onChange={(event) => setMessage(event.target.value)} placeholder={t("otherHint")} aria-label={t("k_OTHER")} className={FIELD} />
                <Button type="submit" disabled={!message.trim()} isLoading={asking === "OTHER"}>{t("send")}</Button>
              </form>
            )}
          </>
        )}
      </section>

      {serviceRequests.length > 0 && (
        <section className={CARD}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">{t("requests")}</h3>
          <ul className="mt-2 space-y-2">
            {serviceRequests.map((request) => (
              <li key={request.id} className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-800">{t(`k_${request.kind}` as TextKey)} <span className="font-normal text-zinc-500">{clock(request.createdAt)}</span></p>
                  {request.message && <p className="break-words text-[11px] text-zinc-500">{request.message}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span key={request.stage} className="motion-pop rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">{t(`sg_${request.stage}` as TextKey)}</span>
                  {request.mine && request.stage === "REQUESTED" && <button type="button" disabled={!!cancelling} onClick={() => void cancel(request.id)} className="min-h-9 rounded-lg px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer">{t("cancel")}</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ComplaintCard name={name} />
      <IdentityCard />
      <InfoCard />
    </div>
  );
}
