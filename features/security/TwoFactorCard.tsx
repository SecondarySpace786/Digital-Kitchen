"use client";

import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useToast } from "@/components/ui/ToastProvider";

export function TwoFactorCard({ enabled, onChanged }: { enabled: boolean; onChanged: () => Promise<void> }) {
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (body: object) => {
    setBusy(true);
    try {
      const res = await fetch("/api/account/two-factor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.ok) return json;
      toast({ variant: "error", title: "Two-factor sign-in", description: json?.error?.message });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (enabled) {
      if (!(await send({ action: "disable", password }))) return;
      toast({ variant: "success", title: "Two-factor sign-in turned off" });
      setRecoveryCodes(null);
      await onChanged();
    } else if (!setup) {
      setSetup(await send({ action: "setup", password }));
    } else {
      const result = await send({ action: "enable", code });
      if (!result) return;
      setRecoveryCodes(result.recoveryCodes);
      setSetup(null);
      await onChanged();
    }
    setPassword("");
    setCode("");
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
      <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
        <ShieldCheck className="h-4 w-4 text-amber-600" />
        Two-Factor Sign-in · {enabled ? "On" : "Off"}
      </h2>
      <p className="mt-1 text-xs text-zinc-500">
        Ask for a code from an authenticator app, in addition to your password.
      </p>

      {recoveryCodes && (
        <div className="motion-enter mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs">
          <p className="font-bold text-amber-950">Save these recovery codes now. Each works once.</p>
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-amber-950">
            {recoveryCodes.map((value) => (
              <li key={value}>{value}</li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={submit} className="mt-3 max-w-sm space-y-3">
        {setup ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="Scan with your authenticator app" width={220} height={220} />
            <p className="break-all font-mono text-[11px] text-zinc-500">Or type: {setup.secret}</p>
            <Input label="6-digit code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required />
          </>
        ) : (
          <PasswordInput
            label="Current password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        )}
        <Button type="submit" size="sm" variant={enabled ? "outline" : "primary"} isLoading={busy}>
          {enabled ? "Turn off" : setup ? "Turn on" : "Set up"}
        </Button>
      </form>
    </section>
  );
}
