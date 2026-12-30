"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Translate } from "@/lib/cx/i18n";
import { cn } from "@/lib/utils";

type Body = { action: "send" | "confirm"; channel: "EMAIL" | "PHONE"; contact: string; code?: string; remember?: boolean };

const INPUT = "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-amber-500";

/** Asks for a contact, then the code sent to it. `send` answers whether the step worked. */
export function VerifyForm({ t, phoneCodes, send, onDone }: { t: Translate; phoneCodes: boolean; send: (body: Body) => Promise<boolean>; onDone: () => Promise<unknown> | void }) {
  const [channel, setChannel] = useState<Body["channel"]>("EMAIL");
  const [contact, setContact] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const ok = await send(codeSent ? { action: "confirm", channel, contact: contact.trim(), code, remember } : { action: "send", channel, contact: contact.trim() });
    if (ok && codeSent) await onDone();
    else if (ok) setCodeSent(true);
    setBusy(false);
  };

  return (
    <form className="mt-3 space-y-2.5" onSubmit={(event) => void run(event)}>
      {phoneCodes && !codeSent && (
        <div className="flex gap-1.5">
          {(["EMAIL", "PHONE"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={channel === value} onClick={() => { setChannel(value); setContact(""); }} className={cn("min-h-9 rounded-full border px-3 text-xs font-medium cursor-pointer", channel === value ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 text-zinc-600")}>
              {value === "EMAIL" ? t("email") : t("byPhone")}
            </button>
          ))}
        </div>
      )}
      {!codeSent ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input required type={channel === "EMAIL" ? "email" : "tel"} autoComplete={channel === "EMAIL" ? "email" : "tel"} value={contact} onChange={(event) => setContact(event.target.value)} placeholder={channel === "EMAIL" ? t("email") : "0300 1234567"} aria-label={channel === "EMAIL" ? t("email") : t("phone")} className={INPUT} />
          <Button type="submit" isLoading={busy}>{t("sendCode")}</Button>
        </div>
      ) : (
        <>
          <p role="status" className="break-words text-xs text-zinc-600">{t("codeSent")} <b>{contact}</b></p>
          <div className="flex gap-2">
            <input required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder={t("code")} aria-label={t("code")} className={cn(INPUT, "font-mono tracking-widest")} />
            <Button type="submit" isLoading={busy} disabled={code.length !== 6}>{t("confirmCode")}</Button>
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-xs text-zinc-700">
            <input type="checkbox" className="mt-0.5 accent-amber-600" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            <span><b>{t("rememberMe")}</b> {t("rememberHint")}</span>
          </label>
          <button type="button" className="min-h-9 text-xs font-semibold text-zinc-600 underline cursor-pointer" onClick={() => { setCodeSent(false); setCode(""); }}>{t("changeContact")}</button>
        </>
      )}
    </form>
  );
}
