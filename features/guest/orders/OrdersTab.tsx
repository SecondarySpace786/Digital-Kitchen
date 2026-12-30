"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, CreditCard, FileDown, Mail, Printer, RefreshCw, Share2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { useToast } from "@/components/ui/ToastProvider";
import type { TextKey } from "@/lib/cx/i18n";
import { resolveEmail } from "@/lib/email-address";
import { lineTotal } from "@/lib/pos/totals";
import { cn } from "@/lib/utils";
import { useGuest, type GuestOrder } from "../guest-context";
import { CARD, Empty, Row } from "../parts";

const STAGES = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "SERVED"];
const TONE: Record<string, string> = {
  PENDING_APPROVAL: "bg-amber-100 text-amber-800 border-amber-200",
  APPROVED: "bg-blue-100 text-blue-800 border-blue-200",
  PREPARING: "bg-orange-100 text-orange-800 border-orange-200",
  READY: "bg-emerald-100 text-emerald-800 border-emerald-200",
  CANCELLED: "bg-rose-100 text-rose-800 border-rose-200",
};
const ITEM_TONE: Record<string, string> = { PREPARING: "text-orange-700", READY: "text-emerald-700", SERVED: "text-zinc-500", CANCELLED: "text-rose-700 line-through" };

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/** Moments the restaurant really recorded. Nothing here is guessed. */
function History({ order }: { order: GuestOrder }) {
  const { t, clock } = useGuest();
  const steps: [string, string | null][] = [
    [t("sentAt"), order.createdAt], [t("st_APPROVED"), order.approvedAt], [t("st_READY"), order.readyAt], [t("st_SERVED"), order.servedAt],
  ];
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer font-semibold text-zinc-600">{t("history")}</summary>
      <ol className="mt-1.5 space-y-1 border-s-2 border-amber-200 ps-3">
        {steps.flatMap(([label, time]) => (time ? [<li key={label} className="flex justify-between text-zinc-600"><span>{label}</span><time dateTime={time}>{clock(time)}</time></li>] : []))}
      </ol>
    </details>
  );
}

function Progress({ order }: { order: GuestOrder }) {
  const { t, clock } = useGuest();
  const now = useNow(!!order.estimatedReadyAt);
  if (order.status === "CANCELLED") {
    return <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800"><XCircle className="h-4 w-4" />{order.approvedAt ? t("st_CANCELLED") : t("st_REJECTED")}</p>;
  }
  const at = STAGES.indexOf(order.status);
  const live = order.items.filter((item) => item.status !== "CANCELLED");
  const ready = live.filter((item) => ["READY", "SERVED"].includes(item.status)).length;
  const late = order.estimatedReadyAt && now > new Date(order.estimatedReadyAt).getTime() + 5 * 60_000;
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-zinc-100 bg-zinc-50/80 p-3 text-xs">
      <div className="grid grid-cols-5 gap-1.5" role="img" aria-label={t(`st_${order.status}` as TextKey)}>
        {STAGES.map((stage, i) => <div key={stage} className="h-1.5 overflow-hidden rounded-full bg-zinc-200">{i <= at && <div className="motion-fill h-full bg-amber-500" />}</div>)}
      </div>
      {ready > 0 && ready < live.length && <p className="flex items-center gap-1.5 font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{t("itemsReady", { n: ready, m: live.length })}</p>}
      {order.estimatedReadyAt && !late && <p className="flex items-center gap-1.5 font-semibold text-amber-800"><Clock className="h-3.5 w-3.5" />{t("aboutReady", { time: clock(order.estimatedReadyAt) })}</p>}
      {late && <p className="flex items-center gap-1.5 font-semibold text-rose-700"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{t("delayed")}</p>}
    </div>
  );
}

function Receipt({ receipt }: { receipt: { id: string; receiptNumber: string } }) {
  const { t, slug, token, api, attempt, data } = useGuest();
  const { toast } = useToast();
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/public/r/${slug}/t/${token}/receipts/${receipt.id}`;
  const link = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer";

  // The page behind the link needs this phone's pass, so the file itself is shared.
  const share = async () => {
    const pdf = await fetch(`${url}?format=pdf`).then((r) => (r.status === 200 ? r.blob() : null)).catch(() => null);
    if (!pdf) return void toast({ variant: "error", title: t("err") });
    const file = new File([pdf], `${receipt.receiptNumber}.pdf`, { type: "application/pdf" });
    await navigator.share({ files: [file], title: receipt.receiptNumber }).catch(() => {});
  };
  const canShare = typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [new File([], "a.pdf", { type: "application/pdf" })] });

  return (
    <div className="mt-3 rounded-xl border border-zinc-200 p-3">
      <p className="text-xs font-bold text-zinc-900">{t("receipt")} <span className="font-mono font-normal">{receipt.receiptNumber}</span></p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <a className={link} href={url} target="_blank" rel="noopener"><Printer className="h-3.5 w-3.5" />{t("print")}</a>
        <a className={link} href={`${url}?format=pdf`} download><FileDown className="h-3.5 w-3.5" />{t("savePdf")}</a>
        {canShare && <button type="button" className={link} onClick={() => void share()}><Share2 className="h-3.5 w-3.5" />{t("share")}</button>}
        <button type="button" className={link} onClick={() => setEmail(email === null ? (data.identity?.channel === "EMAIL" ? data.identity.contact : "") : null)}><Mail className="h-3.5 w-3.5" />{t("emailReceipt")}</button>
      </div>
      {email !== null && (
        <form
          className="motion-enter mt-2 flex gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            const result = await attempt(() => api<{ status: string }>(`/receipts/${receipt.id}`, "POST", { email: resolveEmail(email) }));
            setBusy(false);
            if (!result) return;
            const delivered = result.status === "ACCEPTED";
            toast(delivered ? { variant: "success", title: t("receiptSent") } : { variant: "warning", title: t("receiptFailed") });
            if (delivered) setEmail(null);
          }}
        >
          <div className="min-w-0 flex-1"><SmartEmailInput value={email} onChange={setEmail} placeholder={t("email")} /></div>
          <Button type="submit" isLoading={busy} disabled={!email.trim()}>{t("send")}</Button>
        </form>
      )}
    </div>
  );
}

function OrderCard({ order, owner, onReorder, children }: { order: GuestOrder; owner: string; onReorder?: () => void; children?: React.ReactNode }) {
  const { t, money, clock } = useGuest();
  return (
    <article className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs font-bold text-zinc-900">{order.orderNumber}</p>
          <p className="text-[11px] text-zinc-500">{clock(order.createdAt)} · {owner}</p>
        </div>
        <span key={order.status} className={cn("motion-pop rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", TONE[order.status] ?? "border-zinc-200 bg-zinc-100 text-zinc-800")}>{t(`st_${order.status}` as TextKey)}</span>
      </div>
      {order.status !== "COMPLETED" && <Progress order={order} />}
      <ul className="mt-3 divide-y divide-zinc-100 border-t border-zinc-100">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-3 py-2 text-xs">
            <div className="min-w-0">
              <span className="break-words font-semibold text-zinc-800">{item.quantity}× {item.nameSnapshot}</span>
              {item.notes && <p className="break-words text-[11px] text-zinc-500">{t("note")}: {item.notes}</p>}
              {order.approvedAt && order.status !== "COMPLETED" && <p className={cn("text-[11px] font-semibold", ITEM_TONE[item.status] ?? "text-zinc-500")}>{t(`it_${item.status}` as TextKey)}</p>}
            </div>
            <span className="shrink-0 font-medium text-zinc-700">{money(lineTotal(item.unitPrice, item.quantity))}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 space-y-1 border-t border-zinc-100 pt-2">
        {order.discountAmount > 0 && <Row label={t("discount")} value={`-${money(order.discountAmount)}`} className="text-emerald-700" />}
        <Row strong label={t("total")} value={money(order.totalAmount)} />
        {order.paidAmount > 0 && <Row label={t("paid")} value={money(order.paidAmount)} className="text-emerald-700" />}
        {"pendingAmount" in order && order.pendingAmount > 0 && <p className="text-xs font-semibold text-sky-800">{t("waitingConfirm", { amount: money(order.pendingAmount) })}</p>}
      </div>
      <History order={order} />
      {order.receipts.map((receipt) => <Receipt key={receipt.id} receipt={receipt} />)}
      {children}
      {onReorder && <Button size="sm" variant="outline" className="mt-3" onClick={onReorder}><RefreshCw className="h-3.5 w-3.5" />{t("orderAgain")}</Button>}
    </article>
  );
}

export function OrdersTab({ onPay, onBrowse, onReorder, above }: { onPay: () => void; onBrowse: () => void; onReorder: (order: GuestOrder) => void; above?: React.ReactNode }) {
  const { t, money, data, refresh } = useGuest();
  const [busy, setBusy] = useState(false);
  const { activeOrders, pastOrders } = data;
  const due = activeOrders.filter((o) => o.status !== "PENDING_APPROVAL").reduce((sum, o) => sum + Math.max(0, o.remainingAmount - o.pendingAmount), 0);
  const reorder = (order: GuestOrder) => (data.cx.reorderEnabled && data.cx.guestOrderingEnabled ? () => onReorder(order) : undefined);
  return (
    <div className="space-y-3">
      {above}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-zinc-900">{t("liveOrders")}</h2>
        <Button size="sm" variant="outline" isLoading={busy} onClick={async () => { setBusy(true); await refresh(); setBusy(false); }}><RefreshCw className="h-3.5 w-3.5" />{t("refresh")}</Button>
      </div>
      {data.access === "MEMBER" && data.tableTotal > 0 && (
        <div className={cn(CARD, "flex flex-wrap items-center justify-between gap-3")}>
          <div className="text-xs">
            <p className="font-semibold text-zinc-800">{t("wholeTable")}: {money(data.tableTotal)}</p>
            {due > 0 && <p className="text-amber-800">{t("due")}: {money(due)}</p>}
          </div>
          <Button size="sm" className="h-10" onClick={onPay}><CreditCard className="h-4 w-4" />{t("payOrSplit")}</Button>
        </div>
      )}
      {!activeOrders.length && <Empty title={t("noOrders")}><Button size="sm" className="mt-4" onClick={onBrowse}>{t("browseMenu")}</Button></Empty>}
      {activeOrders.map((order) => <OrderCard key={order.id} order={order} owner={order.mine ? t("yourOrder") : (order.guestName ?? t("tableOrder"))} onReorder={order.mine ? reorder(order) : undefined} />)}
      {pastOrders.length > 0 && <h2 className="pt-2 text-sm font-bold text-zinc-900">{t("pastOrders")}</h2>}
      {pastOrders.map((order) => <OrderCard key={order.id} order={order} owner={t("yourOrder")} onReorder={reorder(order)} />)}
    </div>
  );
}
