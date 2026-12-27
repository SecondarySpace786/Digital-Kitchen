"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { GuestAccessState } from "@/lib/guest-access";

const CARD = "motion-enter rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 shadow-xs";

/** Explains, and where possible fixes, why this phone cannot order at the table yet. */
export function VisitGate({
  access,
  joinUrl,
  tableNumber,
  onJoined,
}: {
  access: GuestAccessState;
  joinUrl: string;
  tableNumber: string;
  onJoined: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const join = useCallback(
    async (tableCode?: string) => {
      setBusy(true);
      try {
        const res = await fetch(joinUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: tableCode }),
        });
        if (!res.ok) {
          const payload = await res.json();
          toast({ variant: "error", title: "Could not join table", description: payload?.error?.message });
          return;
        }
        await onJoined();
      } finally {
        setBusy(false);
      }
    },
    [joinUrl, onJoined, toast]
  );

  const [requested, setRequested] = useState(false);
  const requestActivation = async () => {
    setBusy(true);
    const res = await fetch(joinUrl.replace(/session$/, "service-requests"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "OTHER", message: "Please activate this table for ordering." }),
    });
    setBusy(false);
    setRequested(res.ok);
    if (!res.ok) toast({ variant: "error", title: "Could not reach staff", description: "Please call a staff member." });
  };

  useEffect(() => {
    // Deferred so that joining does not update state during the effect itself.
    if (access === "JOIN") void Promise.resolve().then(() => join());
    // Joining once per access change is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access]);

  if (access === "MEMBER" || access === "OPEN") return null;

  if (access === "JOIN") {
    return (
      <div className={CARD}>
        <p className="flex items-center gap-2 font-semibold">
          <Loader2 className="h-4 w-4 animate-spin" /> Joining table {tableNumber}…
        </p>
      </div>
    );
  }

  if (access === "CODE") {
    return (
      <form
        className={CARD}
        onSubmit={(event) => {
          event.preventDefault();
          void join(code);
        }}
      >
        <p className="flex items-center gap-2 text-sm font-bold">
          <KeyRound className="h-4 w-4" /> Enter your table code
        </p>
        <p className="mt-1">Ask our staff for the 4-digit code for table {tableNumber}.</p>
        <div className="mt-3 flex gap-2">
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Table code"
            className="w-28 rounded-xl border border-amber-300 bg-white px-3 py-2 text-center font-mono text-base tracking-widest text-zinc-900"
          />
          <Button type="submit" size="sm" isLoading={busy} disabled={code.length !== 4}>
            Join table
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className={CARD}>
      <p className="text-sm font-bold">
        {access === "ENDED" ? "Your visit has ended" : `Table ${tableNumber} is not active yet`}
      </p>
      <p className="mt-1 leading-relaxed">
        {access === "ENDED"
          ? "Your dining session has ended. Please scan the table QR code again or contact a staff member for assistance."
          : "Please ask our staff to start your table, then this page updates by itself."}
      </p>
      {access === "STAFF" && (
        <Button size="sm" className="mt-3" isLoading={busy} disabled={requested} onClick={() => void requestActivation()}>
          {requested ? "Staff notified" : "Request table activation"}
        </Button>
      )}
      {access === "ENDED" && (
        <Button size="sm" className="mt-3" isLoading={busy} onClick={() => void join(code || undefined)}>
          Start new visit
        </Button>
      )}
    </div>
  );
}
