"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { SecretFields } from "@/features/staff/CredentialFields";
import { requestJson } from "@/features/staff/request";

/** Lets an employee choose their own PIN and/or password. */
export function SetCredentialForm({ token, needs }: { token?: string; needs: { pin: boolean; password: boolean } }) {
  const { toast } = useToast();
  const [pin, setPin] = useState(["", ""]);
  const [password, setPassword] = useState(["", ""]);
  const [saving, setSaving] = useState(false);
  // An invitation may set either method; a forced change must replace what exists.
  const optional = !!token;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const filled = [pin, password].filter(([value]) => value);
    if (!filled.length || filled.some(([value, confirm]) => value !== confirm)) {
      return toast({ variant: "error", title: "Enter each new value twice, the same both times" });
    }
    setSaving(true);
    try {
      const body = { token, pin: pin[0] || null, password: password[0] || null };
      const reply = await requestJson<{ restaurantSlug?: string }>(token ? "/api/auth/activate" : "/api/auth/credential", "POST", body);
      toast({ variant: "success", title: "Your sign-in details are saved" });
      window.location.assign(token ? `/staff/${reply.restaurantSlug}` : "/dashboard");
    } catch (error) {
      toast({ variant: "error", title: (error as Error).message });
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {needs.pin && <SecretFields kind="pin" value={pin[0]} confirm={pin[1]} onChange={(a, b) => setPin([a, b])} />}
      {needs.password && <SecretFields kind="password" value={password[0]} confirm={password[1]} onChange={(a, b) => setPassword([a, b])} />}
      {optional && <p className="text-xs text-zinc-500">Set a PIN, a password, or both.</p>}
      <Button type="submit" variant="secondary" size="lg" className="w-full" isLoading={saving}>Save and continue</Button>
    </form>
  );
}
