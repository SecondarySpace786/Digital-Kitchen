"use client";

import { useSecretMatch } from "@/components/ui/useSecretMatch";
import { PasswordRules } from "@/components/ui/PasswordRules";
import { isStrongPassword } from "@/lib/credentials";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useToast } from "@/components/ui/ToastProvider";

export function ResetPasswordForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const match = useSecretMatch(password, confirm);
  const ready = isStrongPassword(password) && match.matches;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: window.location.hash.slice(1), password }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      toast({ variant: "success", title: "Password changed", description: "Sign in with your new password." });
      router.replace("/login");
      return;
    }
    const json = await res?.json();
    const fieldError = json?.error?.details?.password?.[0];
    setError(fieldError ?? json?.error?.message ?? "Could not change the password. Please try again.");
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}
      <PasswordInput
        label="New password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      <PasswordRules value={password} />
      <div>
      <PasswordInput
        label="Repeat new password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        required
        {...match.inputProps}
      />
        {match.message}
      </div>
      <Button type="submit" size="lg" className="w-full" isLoading={busy} disabled={!ready}>
        Change password
      </Button>
    </form>
  );
}
