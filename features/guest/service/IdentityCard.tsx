"use client";

import React, { useState } from "react";
import { BadgeCheck, ShieldCheck } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { useGuest } from "../guest-context";
import { CARD } from "../parts";
import { VerifyForm } from "@/features/identity/VerifyForm";

/** Optional: proves an email or phone, so points, favourites and past orders follow the guest. */
export function IdentityCard() {
  const { t, api, attempt, data, refresh } = useGuest();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const { identity } = data;

  if (!identity) {
    return (
      <section className={CARD}>
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900"><ShieldCheck className="h-4 w-4 text-amber-600" />{t("identityTitle")}</h2>
        <p className="mt-1 text-xs leading-relaxed text-zinc-600">{t("identityText")}</p>
        <VerifyForm t={t} phoneCodes={data.phoneCodes} send={(body) => attempt(() => api("/identity", "POST", body)).then((r) => r !== null)} onDone={refresh} />
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">{t("privacyText")}</p>
      </section>
    );
  }

  const forget = async (everywhere: boolean) => {
    setBusy(true);
    if (await attempt(() => api("/identity", "POST", { action: "forget", everywhere }))) {
      toast({ variant: "success", title: t("done") });
      await refresh();
    }
    setBusy(false);
  };
  const quiet = "min-h-9 text-xs font-semibold text-zinc-600 underline underline-offset-2 disabled:opacity-50 cursor-pointer";
  return (
    <section className={CARD}>
      <p className="flex items-start gap-2 [overflow-wrap:anywhere] text-sm font-semibold text-emerald-800"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" />{t("signedInAs", { email: identity.contact })}</p>
      <div className="mt-1 flex flex-wrap gap-x-4">
        <button type="button" disabled={busy} className={quiet} onClick={() => void forget(false)}>{t("forgetMe")}</button>
        <button type="button" disabled={busy} className={quiet} onClick={() => void forget(true)}>{t("forgetEverywhere")}</button>
      </div>
    </section>
  );
}
