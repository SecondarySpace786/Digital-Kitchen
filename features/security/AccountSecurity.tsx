"use client";

import React, { useCallback, useEffect, useState } from "react";
import { History, MonitorSmartphone, Timer } from "lucide-react";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { TwoFactorCard } from "@/features/security/TwoFactorCard";
import { formatRelativeTime } from "@/lib/utils";
import type { listLogins } from "@/services/login-session.service";

interface Overview {
  twoFactor: { enabled: boolean };
  logins: Awaited<ReturnType<typeof listLogins>>;
  idleLockMinutes: number;
  canSetIdleLock: boolean;
}

const CARD = "rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs";
const TITLE = "flex items-center gap-2 text-sm font-bold text-zinc-900";

export function AccountSecurity() {
  const { toast } = useToast();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetch("/api/account/security", { cache: "no-store" }).then(async (res) => {
        const json = await res.json();
        if (res.ok) setOverview(json);
        else setError(json?.error?.message ?? "Unable to load security settings.");
      }),
    []
  );
  useEffect(() => {
    void load();
  }, [load]);

  const send = async (body: object, done: string) => {
    const res = await fetch("/api/account/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    toast(res.ok ? { variant: "success", title: done } : { variant: "error", title: "Could not save" });
    await load();
  };

  if (error) return <p className={`${CARD} text-xs text-zinc-600`}>{error}</p>;
  if (!overview) return <div className="skeleton h-64 rounded-2xl" />;

  const devices = overview.logins.filter((login) => login.success && login.active);

  return (
    <div className="motion-stagger space-y-4">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      <TwoFactorCard enabled={overview.twoFactor.enabled} onChanged={load} />

      <section className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={TITLE}>
            <MonitorSmartphone className="h-4 w-4 text-amber-600" />
            Active Devices ({devices.length})
          </h2>
          {devices.length > 1 && (
            <Button size="sm" variant="outline" onClick={() => void send({ action: "endOthers" }, "Other devices signed out")}>
              Sign out other devices
            </Button>
          )}
        </div>
        <AnimatedList className="mt-3 divide-y divide-zinc-100">
          {devices.map((login) => (
            <div key={login.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
              <div>
                <span className="font-semibold text-zinc-900">{login.device}</span>{" "}
                {login.current && <Badge variant="success">This device</Badge>}
                <p className="text-[11px] text-zinc-500">
                  {login.ipAddress} · last used {formatRelativeTime(login.lastSeenAt)}
                </p>
              </div>
              {!login.current && (
                <Button size="sm" variant="outline" onClick={() => void send({ action: "end", id: login.id }, "Device signed out")}>
                  Sign out
                </Button>
              )}
            </div>
          ))}
        </AnimatedList>
      </section>

      {overview.canSetIdleLock && (
        <section className={CARD}>
          <h2 className={TITLE}>
            <Timer className="h-4 w-4 text-amber-600" />
            Automatic Sign-out
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Signs staff out of the dashboard after a quiet period. Leave it off on kitchen displays.
          </p>
          <select
            className="mt-3 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-800"
            aria-label="Sign out after"
            value={overview.idleLockMinutes}
            onChange={(e) => void send({ action: "idleLock", minutes: Number(e.target.value) }, "Saved")}
          >
            {[...new Set([0, 1, 5, 10, 15, 30, 60, overview.idleLockMinutes])].sort((a, b) => a - b).map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes === 0 ? "Off" : `After ${minutes} minutes`}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={480}
            className="ml-2 w-32 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-800"
            placeholder="Custom minutes"
            aria-label="Custom minutes"
            onBlur={(e) => e.target.value && void send({ action: "idleLock", minutes: Number(e.target.value) }, "Saved")}
          />
        </section>
      )}

      <section className={CARD}>
        <h2 className={TITLE}>
          <History className="h-4 w-4 text-amber-600" />
          Sign-in History
        </h2>
        <ul className="mt-3 divide-y divide-zinc-100">
          {overview.logins.map((login) => (
            <li key={login.id} className="flex items-center justify-between gap-2 py-2 text-xs">
              <span className="text-zinc-700">
                {login.device} · {login.ipAddress}
              </span>
              <span className={login.success ? "text-zinc-500" : "font-semibold text-rose-600"}>
                {login.success ? "" : "Failed · "}
                {formatRelativeTime(login.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
