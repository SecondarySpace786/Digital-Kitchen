"use client";

import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { translator } from "@/lib/cx/i18n";
import type { currentIdentity } from "@/services/cx/public-identity.service";
import { VerifyForm } from "./VerifyForm";

const t = translator("en");

/** Optional sign-in for the booking and delivery pages. Nothing here is needed to order. */
export function IdentityPanel({ slug, onChange }: { slug: string; onChange?: () => void }) {
  const { toast } = useToast();
  const url = `/api/public/r/${slug}/identity`;
  const { data, refresh } = useFetched<Awaited<ReturnType<typeof currentIdentity>>>(url, []);
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const send = async (body: object) => {
    try {
      await call(url, "POST", body);
      return true;
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
      return false;
    }
  };
  const { identity } = data;
  const changed = async () => { await refresh(); onChange?.(); };
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-zinc-700"><ShieldCheck className="h-4 w-4 shrink-0 text-amber-600" /><span className="min-w-0 break-words">{identity ? <>Welcome back{identity.name ? `, ${identity.name}` : ""}. Confirmed as <b>{identity.contact}</b>.</> : "Been here before? Confirm your email to keep your points and history together. You can also just continue."}</span></p>
        <button type="button" className="min-h-9 font-semibold text-amber-800 underline cursor-pointer" aria-expanded={identity ? undefined : open}
          onClick={async () => { if (!identity) setOpen(!open); else if (await send({ action: "forget" })) await changed(); }}>
          {identity ? "Not you? Sign out" : open ? "Close" : "Confirm email"}
        </button>
      </div>
      {!identity && open && <VerifyForm t={t} phoneCodes={data.phoneCodes} send={send} onDone={async () => { setOpen(false); await changed(); }} />}
    </section>
  );
}
