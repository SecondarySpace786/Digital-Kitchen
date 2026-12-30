"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { Button } from "@/components/ui/Button";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import type { TextKey } from "@/lib/cx/i18n";
import type { SplitMode } from "@/lib/cx/split-bill";
import { resolveEmail } from "@/lib/email-address";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import type { getSplitBill } from "@/services/cx/split.service";
import { GuestApiError, useGuest } from "../guest-context";
import { Chip, FIELD, Row, Stepper } from "../parts";
import { Sheet } from "../Sheet";
import { useSendId } from "../useCart";

type Bill = Awaited<ReturnType<typeof getSplitBill>>;
type Quote = { state: "loading" | "missing" } | { state: "ready"; amount: number };

function AccountDetails({ method }: { method: string }) {
  const { t, data } = useGuest();
  const info = data.restaurant.paymentInfo;
  const number = { EASYPAISA: info.easypaisaNumber, JAZZCASH: info.jazzcashNumber, BANK_TRANSFER: info.bankIban }[method];
  if (!number) return null;
  return (
    <div className="mt-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-950">
      {info.bankAccountTitle && <p>{t("accountTitle")}: <b>{info.bankAccountTitle}</b></p>}
      <p dir="ltr" className="break-all text-start font-mono text-sm font-bold">{number}</p>
    </div>
  );
}

/** The whole table's bill, with every way of sharing it. The server works out each amount. */
export function BillSheet({ onClose, onPaid }: { onClose: () => void; onPaid: () => Promise<unknown> }) {
  const { t, money, api, attempt, data } = useGuest();
  const send = useSendId("pay");
  const [bill, setBill] = useState<Bill | null>(null);
  const [mode, setMode] = useState<SplitMode>("FULL");
  const [ways, setWays] = useState(2);
  const [itemIds, setItemIds] = useState<string[]>([]);
  const [forId, setForId] = useState("");
  const [custom, setCustom] = useState("");
  const [quote, setQuote] = useState<Quote>({ state: "loading" });
  const [method, setMethod] = useState("");
  const [tip, setTip] = useState("");
  const [email, setEmail] = useState(data.identity?.channel === "EMAIL" ? data.identity.contact : "");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<number | null>(null);

  const load = useCallback(async () => {
    const fresh = await attempt(() => api<Bill>("/bill"));
    if (fresh) setBill(fresh);
  }, [api, attempt]);
  useLiveData(TOPICS.guestGroup, load);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const missing = (mode === "SELECTED_ITEMS" && !itemIds.length) || (mode === "FOR_GUEST" && !forId) || (mode === "CUSTOM" && !(Number(custom) > 0));
  const request = JSON.stringify({
    mode, ...(mode === "EQUAL" ? { ways } : {}), ...(mode === "SELECTED_ITEMS" ? { itemIds } : {}), ...(mode === "FOR_GUEST" ? { participantId: forId } : {}), ...(mode === "CUSTOM" ? { amount: Number(custom) } : {}),
  });
  const latest = useRef("");
  useEffect(() => {
    if (!bill) return;
    latest.current = request;
    const timer = setTimeout(async () => {
      if (missing) return setQuote({ state: "missing" });
      setQuote({ state: "loading" });
      const answer = await api<{ amount: number }>("/bill/quote", "POST", JSON.parse(request)).catch(() => ({ amount: 0 }));
      // A slower answer for an earlier choice is ignored.
      if (latest.current === request) setQuote({ state: "ready", amount: answer.amount });
    }, 250);
    return () => clearTimeout(timer);
  }, [api, bill, missing, request]);

  const amount = quote.state === "ready" ? quote.amount : 0;
  const tipAmount = Math.max(0, Number(tip) || 0);

  const pay = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    const body = { ...JSON.parse(request), expected: amount, tipAmount, method, payerEmail: resolveEmail(email) };
    await attempt(async () => {
      try {
        await api("/bill", "POST", { ...body, requestId: send.idFor(body) });
        send.clear();
        setSent(amount + tipAmount);
        await onPaid();
      } catch (error) {
        const next = error instanceof GuestApiError ? (error.details as { amount?: number } | undefined)?.amount : undefined;
        if (next === undefined) {
          await load();
          throw error;
        }
        setNotice(t("billChanged", { amount: money(next) }));
        setQuote({ state: "ready", amount: next });
        await load();
      }
    });
    setBusy(false);
  };

  if (sent !== null) {
    return (
      <Sheet title={t("paymentSent")} onClose={onClose} footer={<Button className="w-full" onClick={onClose}>{t("done")}</Button>}>
        <div className="py-6 text-center">
          <CheckCircle2 className="motion-pop mx-auto h-12 w-12 text-emerald-600" />
          <p className="mt-3 text-2xl font-black text-zinc-900">{money(sent)}</p>
          <p className="mt-2 text-sm text-zinc-600">{t("paymentSentText")}</p>
        </div>
      </Sheet>
    );
  }

  const label = "text-xs font-bold uppercase tracking-wider text-zinc-500";
  return (
    <Sheet title={t("billTitle")} eyebrow={t("table", { n: data.table.tableNumber })} onClose={onClose}>
      {!bill ? <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-amber-600" /> : (
        <form onSubmit={(event) => void pay(event)} className="space-y-4">
          <div className="space-y-1.5 rounded-xl bg-zinc-50 p-3">
            <Row label={t("billTotal")} value={money(bill.total)} />
            {bill.confirmed > 0 && <Row label={t("paid")} value={money(bill.confirmed)} className="text-emerald-700" />}
            {bill.awaitingStaff > 0 && <p className="text-xs font-semibold text-sky-800">{t("waitingConfirm", { amount: money(bill.awaitingStaff) })}</p>}
            <Row strong label={t("billRemaining")} value={money(bill.remaining)} className="border-t border-zinc-200 pt-1.5" />
            {bill.ordersAwaitingApproval > 0 && <p className="text-[11px] text-amber-800">{t("awaitingApproval", { n: bill.ordersAwaitingApproval })}</p>}
          </div>
          {bill.participants.length > 0 && (
            <div>
              <p className={label}>{t("perPerson")}</p>
              <div className="mt-1.5 space-y-1">{bill.participants.map((p) => <Row key={p.id} label={p.id === bill.me ? `${p.name} (${t("you")})` : p.name} value={money(p.total)} />)}</div>
            </div>
          )}

          {bill.remaining <= 0 ? <p className="rounded-xl bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-800">{t("nothingLeft")}</p> : (
            <>
              <div>
                <p className={label}>{t("howToPay")}</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {bill.modes.map((m) => (
                    <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={cn("min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer", mode === m ? "border-amber-600 bg-amber-50 text-amber-900" : "border-zinc-200 text-zinc-700")}>{t(`m_${m}` as TextKey)}</button>
                  ))}
                </div>
              </div>
              {mode === "EQUAL" && <div className="flex items-center justify-between text-sm text-zinc-700"><span>{t("ways")}</span><Stepper value={ways} min={2} onChange={setWays} /></div>}
              {mode === "CUSTOM" && <input type="number" inputMode="decimal" min="0.01" step="0.01" max={bill.remaining} value={custom} onChange={(event) => setCustom(event.target.value)} placeholder={t("m_CUSTOM")} aria-label={t("m_CUSTOM")} className={FIELD} />}
              {mode === "FOR_GUEST" && (
                <div>
                  <p className="text-sm text-zinc-700">{t("whoFor")}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{bill.participants.filter((p) => p.id !== bill.me).map((p) => <Chip key={p.id} active={forId === p.id} onClick={() => setForId(p.id)}>{p.name}</Chip>)}</div>
                </div>
              )}
              {mode === "SELECTED_ITEMS" && (
                <div className="space-y-1.5">
                  <p className="text-sm text-zinc-700">{t("chooseItems")}</p>
                  {bill.items.map((item) => (
                    <label key={item.id} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 px-3 py-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <input type="checkbox" className="accent-amber-600" checked={itemIds.includes(item.id)} onChange={(event) => setItemIds(event.target.checked ? [...itemIds, item.id] : itemIds.filter((id) => id !== item.id))} />
                        <span className="break-words">{item.quantity}× {item.name}{item.paid > 0 && <span className="text-emerald-700"> · {t("paid")} {money(item.paid)}</span>}</span>
                      </span>
                      <span className="shrink-0">{money(item.price)}</span>
                    </label>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3" aria-live="polite">
                <Row strong label={t("yourShare")} value={quote.state === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : quote.state === "missing" ? "–" : money(amount)} />
                {quote.state === "ready" && amount <= 0 && <p className="mt-1 text-xs text-zinc-600">{t("nothingLeft")}</p>}
                {notice && <p role="alert" className="mt-1 text-xs font-semibold text-rose-700">{notice}</p>}
              </div>

              <div>
                <p className={label}>{t("payMethod")}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">{bill.methods.map((m) => <Chip key={m} active={method === m} onClick={() => setMethod(m)}>{t(`pay_${m}` as TextKey)}</Chip>)}</div>
                <AccountDetails method={method} />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input type="number" inputMode="decimal" min={0} step="0.01" value={tip} onChange={(event) => setTip(event.target.value)} placeholder={`${t("tip")} (${t("optional")})`} aria-label={t("tip")} className={FIELD} />
                <SmartEmailInput value={email} onChange={setEmail} placeholder={t("receiptEmail")} />
              </div>
              <Button type="submit" size="lg" className="h-auto min-h-12 w-full whitespace-normal py-2" isLoading={busy} disabled={!method || amount <= 0}>{t("reportPayment", { amount: money(amount + tipAmount) })}</Button>
            </>
          )}
        </form>
      )}
    </Sheet>
  );
}
