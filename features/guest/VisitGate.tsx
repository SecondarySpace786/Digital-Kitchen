"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useGuest } from "./guest-context";

const CARD = "motion-enter rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 shadow-xs";

/** Explains, and where possible fixes, why this phone cannot order at the table yet. */
export function VisitGate() {
  const { t, data, api, joinVisit, attempt, refresh } = useGuest();
  const { access, table } = data;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);

  const join = useCallback(
    async (tableCode?: string) => {
      setBusy(true);
      if (await attempt(() => joinVisit(tableCode))) await refresh();
      setBusy(false);
    },
    [joinVisit, attempt, refresh],
  );

  useEffect(() => {
    // Deferred so that joining does not update state during the effect itself.
    if (access === "JOIN") void Promise.resolve().then(() => join());
    // Joining once per access change is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access]);

  if (access === "OPEN" && table.status === "RESERVED") return <div className={CARD}><p className="text-sm font-bold">{t("tableReserved", { n: table.tableNumber })}</p></div>;
  if (access === "MEMBER" || access === "OPEN") return null;
  if (access === "JOIN") {
    return <div className={CARD}><p className="flex items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 animate-spin" />{t("joining", { n: table.tableNumber })}</p></div>;
  }

  if (access === "CODE") {
    return (
      <form className={CARD} onSubmit={(event) => { event.preventDefault(); void join(code); }}>
        <p className="flex items-center gap-2 text-sm font-bold"><KeyRound className="h-4 w-4" />{t("enterCode")}</p>
        <p className="mt-1">{t("askCode")}</p>
        <div className="mt-3 flex gap-2">
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label={t("tableCode")}
            className="w-28 rounded-xl border border-amber-300 bg-white px-3 py-2 text-center font-mono text-base tracking-widest text-zinc-900"
          />
          <Button type="submit" isLoading={busy} disabled={code.length !== 4}>{t("joinTable")}</Button>
        </div>
      </form>
    );
  }

  const ended = access === "ENDED";
  const activate = async () => {
    setBusy(true);
    setRequested(!!(await attempt(() => api("/service-requests", "POST", { type: "OTHER", message: "Please activate this table for ordering." }))));
    setBusy(false);
  };
  return (
    <div className={CARD}>
      <p className="text-sm font-bold">{ended ? t("visitEnded") : t("tableInactive", { n: table.tableNumber })}</p>
      <p className="mt-1 leading-relaxed">{ended ? t("visitEndedText") : t("tableInactiveText")}</p>
      {ended
        ? <Button size="sm" className="mt-3 h-10" isLoading={busy} onClick={() => void join(code || undefined)}>{t("startVisit")}</Button>
        : <Button size="sm" className="mt-3 h-10" isLoading={busy} disabled={requested} onClick={() => void activate()}>{requested ? t("staffNotified") : t("requestActivation")}</Button>}
    </div>
  );
}
