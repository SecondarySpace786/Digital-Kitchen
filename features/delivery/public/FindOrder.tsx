"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { call, messageOf } from "@/features/complaints/request";
import type { GuestLanguage } from "./language";

/** Order numbers can be guessed, so the phone number of the order is needed too. */
export function FindOrder({ slug, language: { t } }: { slug: string; language: GuestLanguage }) {
  const router = useRouter();
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const find = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { router.push((await call<{ trackingPath: string }>(`/api/public/r/${slug}/delivery/find`, "POST", { number, phone })).trackingPath); } catch (problem) { setError(messageOf(problem)); setBusy(false); }
  };
  const input = "h-10 min-w-0 flex-1 basis-36 rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500";
  return (
    <form onSubmit={(e) => void find(e)} className="mt-4 space-y-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3.5">
      <p className="text-xs font-bold text-zinc-800">{t("dvFind")}</p>
      <div className="flex flex-wrap gap-2"><input required dir="ltr" value={number} maxLength={40} onChange={(e) => setNumber(e.target.value)} aria-label={t("dvFindNumber")} placeholder={t("dvFindNumber")} className={input} /><input required dir="ltr" type="tel" value={phone} maxLength={30} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} aria-label={t("dvPhone")} placeholder={t("dvPhone")} className={input} /><Button type="submit" size="sm" variant="secondary" className="h-10" isLoading={busy}>{t("dvFindGo")}</Button></div>
      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
    </form>
  );
}
