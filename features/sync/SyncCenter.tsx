"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Printer, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { SlipModal } from "@/features/pos/SlipModal";
import { sumMoney } from "@/lib/finance/money";
import { checkConnection } from "@/lib/offline/connection";
import { storageUse } from "@/lib/offline/db";
import { clearFinished } from "@/lib/offline/queue";
import { isFinished, isWaiting, KEEP_FINISHED_DAYS, mayHandle, type LocalSale, type Scope } from "@/lib/offline/records";
import { post, syncQueue } from "@/lib/offline/sync";
import { deviceId } from "@/lib/offline/till";
import { placeLabel } from "@/lib/order-place";
import { loadJson } from "@/lib/realtime/load";
import { formatCurrency } from "@/lib/utils";
import type { OfflineOverview } from "@/services/offline/offline-sale.service";
import { REACH } from "./ConnectionBadge";
import { InstallCard } from "./InstallCard";
import { ReviewModal } from "./ReviewModal";
import { explainProblem } from "./problems";
import { useConnection, useQueue, useSyncState } from "./hooks";

const STATUS = {
  PENDING: ["Waiting to send", "warning"], FAILED: ["Not sent", "danger"], REVIEW: ["Needs a decision", "danger"], SYNCED: ["Recorded", "success"], DISCARDED: ["Removed", "neutral"],
} as const;
const when = (value: string | number | null) => (value ? new Date(value).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Never");
const megabytes = (bytes: number | null) => (bytes === null ? "Unknown" : `${(bytes / 1_048_576).toFixed(1)} MB`);

const Panel = ({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-sm font-bold text-zinc-900">{title}</h2>{note && <p className="text-xs text-zinc-500">{note}</p>}</div>
      {action}
    </div>
    {children}
  </section>
);

/** `scope` is who is signed in. Without one, as on the offline page, sales can be seen but not decided. */
export function SyncCenter({ scope, signedIn, currency }: { scope: Scope | null; signedIn: boolean; currency: string }) {
  const { toast } = useToast();
  const connection = useConnection();
  const sync = useSyncState();
  const queue = useQueue();
  const [overview, setOverview] = useState<OfflineOverview | null>(null);
  const [overviewFailed, setOverviewFailed] = useState(false);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageUse>> | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const [slip, setSlip] = useState<LocalSale | null>(null);
  const money = (value: number) => formatCurrency(value, currency);
  const { reachable } = connection;

  const load = useCallback(async () => {
    void storageUse().then(setStorage);
    if (!signedIn || !reachable) return;
    await loadJson<OfflineOverview>("/api/pos/offline").then((found) => { setOverview(found); setOverviewFailed(false); }, () => setOverviewFailed(true));
  }, [signedIn, reachable]);
  // The server's list changes exactly when this device has sent something.
  const finished = queue.sales.filter(isFinished).length;
  useEffect(() => void Promise.resolve().then(load), [load, finished]);

  const mine = scope ? queue.sales.filter((s) => mayHandle(s, scope)) : [];
  const waiting = mine.filter(isWaiting);
  const others = queue.sales.filter((s) => isWaiting(s) && !mine.includes(s)).length;
  const reviewed = waiting.find((s) => s.id === review);
  const canSend = signedIn && reachable && !sync.running;

  const send = async (only?: string) => {
    if (!scope) return;
    await checkConnection();
    await syncQueue(scope, { force: true, only });
    await load();
  };
  const sendAll = async () => {
    await send();
    for (const sale of waiting) if (scope && sale.userId !== scope.userId && sale.status !== "REVIEW") await send(sale.id);
  };
  const clear = async () => {
    if (!scope) return;
    const removed = await clearFinished(0, Date.now(), scope.restaurantId).catch(() => 0);
    toast({ variant: "success", title: `${removed} finished ${removed === 1 ? "sale" : "sales"} cleared from this device`, description: "The server keeps its own records." });
  };
  const closeRemote = async (row: OfflineOverview["rows"][number]) => {
    const reason = window.prompt(`${row.localReference} is still on another device. Remove it only if that device is lost. Why?`)?.trim();
    if (!reason || !scope) return;
    const answer = await post({ action: "discard", reason, operation: { id: row.id, restaurantId: scope.restaurantId, takenById: row.takenById, takenByName: row.takenBy, localReference: row.localReference, deviceId: row.deviceId, takenAt: row.takenAt, sentAt: new Date().toISOString(), total: row.total, cash: row.cash } });
    toast(answer.kind === "reply" ? { variant: "success", title: "Removed. The reason is on file." } : { variant: "error", title: answer.kind === "refused" ? answer.message : "The server did not answer" });
    await load();
  };

  const facts: [string, string, string?][] = [
    ["Connection", REACH[connection.reach].label, REACH[connection.reach].help],
    ["Last answer from the server", connection.lastOkAt ? when(connection.lastOkAt) : reachable ? "Just now" : "Not since this page opened"],
    ["Waiting on this device", String(waiting.length), waiting.length ? `${money(waiting.reduce((sum, s) => sumMoney([sum, s.cash]), 0))} provisional cash` : "Nothing to send"],
    ["Needs a decision", String(waiting.filter((s) => s.status === "REVIEW" || s.status === "FAILED").length)],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Sync Center</h1>
          <p className="mt-1 text-sm text-zinc-500">Sales taken without a connection, and whether the server has them.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void checkConnection().then(load)} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>Check connection</Button>
          {scope && <Button size="sm" variant="secondary" disabled={!canSend || !waiting.length} isLoading={sync.running} onClick={() => void sendAll()}>Send now</Button>}
        </div>
      </div>

      {queue.error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{queue.error}</p>}
      {queue.unreadable > 0 && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{queue.unreadable} saved {queue.unreadable === 1 ? "record" : "records"} cannot be read by this version. Nothing was deleted. Update TableOS, and do not clear this browser&apos;s data.</p>}
      {sync.pause && waiting.length > 0 && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">{sync.pause === "SIGNED_OUT" ? <>Your session ended. <a href="/login" className="underline">Sign in again</a> to send these sales. They are safe here.</> : "These sales belong to another person or restaurant. They must sign in here to send them."}</p>}
      {overview && !overview.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">{overview.supervisor ? "Selling without a connection is switched off until the database is updated with pnpm db:deploy." : "Selling without a connection is not switched on yet. Ask your manager."}</p>}

      <dl className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
        {facts.map(([label, value, help]) => (
          <div key={label} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
            <dt className="text-xs text-zinc-500">{label}</dt>
            <dd className="mt-1 text-lg font-bold text-zinc-900">{value}</dd>
            {help && <dd className="text-[11px] text-zinc-500">{help}</dd>}
          </div>
        ))}
      </dl>

      <Panel title="On this device" note={`Last sent: ${when(sync.lastSyncAt ?? mine.reduce<string | null>((last, s) => (s.status === "SYNCED" && s.syncedAt && (!last || s.syncedAt > last) ? s.syncedAt : last), null))}. Finished sales are cleared after ${KEEP_FINISHED_DAYS} days.`}
        action={mine.some(isFinished) && <Button size="sm" variant="outline" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => void clear()}>Clear finished</Button>}>
        {others > 0 && <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">{others} more {others === 1 ? "sale waits" : "sales wait"} here from another person. They, or a supervisor of their restaurant, must sign in on this device.</p>}
        {!mine.length ? <p className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-500">{queue.loaded ? "No sales are waiting here." : "Reading this device…"}</p> : (
          <ul className="divide-y divide-zinc-100">
            {[...mine].reverse().slice(0, 100).map((sale) => (
              <li key={sale.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2"><span className="font-mono font-bold text-zinc-900">{sale.localReference}</span>{sale.orderNumber && <span className="font-mono text-zinc-500">{sale.orderNumber}</span>}<Badge variant={STATUS[sale.status][1]}>{STATUS[sale.status][0]}</Badge></p>
                  <p className="text-zinc-500">{sale.dependsOn || sale.sale.orderIds.length ? `Payment for ${sale.slip.orderNumber}` : placeLabel(sale.slip.orderType, sale.slip.tableNumber)} · {money(sale.total)}{sale.cash > 0 && ` · ${money(sale.cash)} cash`} · {sale.userName || "Staff"} · {when(sale.takenAt)}</p>
                  {isWaiting(sale) && sale.problem && <p className="font-semibold text-amber-800">{sale.status === "REVIEW" ? explainProblem(sale.problem) : `${sale.problem.message} Tried ${sale.attempts} ${sale.attempts === 1 ? "time" : "times"}.`}</p>}
                </div>
                {isWaiting(sale) && (
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" aria-label={`Print ${sale.localReference}`} onClick={() => setSlip(sale)}><Printer className="h-3.5 w-3.5" /></Button>
                    {signedIn && (sale.status === "REVIEW"
                      ? <Button size="sm" variant="secondary" onClick={() => setReview(sale.id)}>Review</Button>
                      : <Button size="sm" variant="outline" disabled={!canSend} onClick={() => void send(sale.id)}>Send</Button>)}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {signedIn && (
        <Panel title="On the server" note={overview?.supervisor ? "Offline sales of every device in this restaurant." : "Your offline sales."}>
          {!reachable || overviewFailed ? <p className="text-xs text-zinc-500">The server cannot be asked right now.</p> : !overview ? <p className="text-xs text-zinc-500">Loading…</p> : !overview.rows.length ? <p className="text-xs text-zinc-500">No offline sales have reached the server yet.</p> : (
            <ul className="divide-y divide-zinc-100">
              {overview.rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2"><span className="font-mono font-bold text-zinc-900">{row.orderNumber ?? row.localReference}</span>{row.orderNumber && <span className="font-mono text-zinc-500">{row.localReference}</span>}<Badge variant={STATUS[row.status as keyof typeof STATUS][1]}>{STATUS[row.status as keyof typeof STATUS][0]}</Badge></p>
                    <p className="text-zinc-500">{money(row.total)}{row.cash > 0 && ` · ${money(row.cash)} cash`} · taken by {row.takenBy} {when(row.takenAt)}{row.syncedAt && ` · recorded ${when(row.syncedAt)}`}{row.sentBy !== row.takenBy && ` · sent by ${row.sentBy}`}</p>
                    {row.decidedBy && <p className="text-zinc-500">Decided by {row.decidedBy} {when(row.decidedAt)}{row.reason && `: ${row.reason}`}</p>}
                    {row.status === "REVIEW" && <p className="font-semibold text-amber-800">{explainProblem({ code: row.problem ?? "", message: row.message ?? "" })}</p>}
                  </div>
                  {row.status === "REVIEW" && overview.supervisor && !mine.some((s) => s.id === row.id) && <Button size="sm" variant="outline" onClick={() => void closeRemote(row)}>Device lost</Button>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <Panel title="This device">
        <dl className="grid gap-3 text-xs sm:grid-cols-2 xl:grid-cols-4">
          {([["Device", deviceId()], ["Storage used", storage ? `${megabytes(storage.used)} of ${megabytes(storage.limit)}` : "…"], ["Protected from clean-up", storage?.kept ? "Yes" : "No, the browser may clear it when the disk is full"], ["Version", process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"]] as const).map(([label, value]) => (
            <div key={label}><dt className="text-zinc-500">{label}</dt><dd className="font-semibold text-zinc-900">{value}</dd></div>
          ))}
        </dl>
        {overview?.numbers && <p className={overview.numbers.nearlyUsedUp ? "mt-3 text-xs font-semibold text-rose-700 dark:text-rose-400" : "mt-3 text-xs text-zinc-500"}>{overview.numbers.used.toLocaleString()} of {overview.numbers.total.toLocaleString()} order numbers used ({overview.numbers.percent}%).{overview.numbers.nearlyUsedUp && " Contact support before they run out."}</p>}
        <p className="mt-3 text-xs text-zinc-500">Waiting sales live in this browser only. Clearing its data, or using a private window, deletes them.</p>
      </Panel>

      <InstallCard />
      {reviewed && <ReviewModal key={reviewed.id} sale={reviewed} supervisor={Boolean(scope?.supervisor)} reachable={reachable} onClose={() => setReview(null)} onRetry={() => void send(reviewed.id)} />}
      {slip && <SlipModal slip={slip.slip} width={80} duplicate={false} onClose={() => setSlip(null)} onBlocked={() => toast({ variant: "error", title: "Allow pop-ups to print" })} />}
    </div>
  );
}
