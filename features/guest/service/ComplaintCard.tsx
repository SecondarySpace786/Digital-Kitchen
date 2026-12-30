"use client";

import React, { useCallback, useEffect, useState } from "react";
import { MessageSquareWarning } from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { TextKey } from "@/lib/cx/i18n";
import { TOPICS } from "@/lib/realtime/topics";
import type { listGuestComplaints } from "@/services/cx/guest-complaint.service";
import { useGuest } from "../guest-context";
import { CARD, FIELD } from "../parts";
import { Sheet } from "../Sheet";
import { useSendId } from "../useCart";

type Loaded = Awaited<ReturnType<typeof listGuestComplaints>>;

function ComplaintForm({ categories, name, onClose, onSent }: { categories: Loaded["categories"]; name: string; onClose: () => void; onSent: () => Promise<void> }) {
  const { t, api, attempt, data, clock } = useGuest();
  const { toast } = useToast();
  const send = useSendId("complaint");
  const [form, setForm] = useState({ category: "", description: "", orderId: "", orderItemId: "", name, phone: "" });
  const [busy, setBusy] = useState(false);
  const orders = [...data.activeOrders.filter((o) => o.mine), ...data.pastOrders];
  const order = orders.find((o) => o.id === form.orderId);
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }) });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const body = Object.fromEntries(Object.entries(form).filter(([, value]) => value.trim()));
    await attempt(async () => {
      const { reference } = await api<{ reference: string }>("/complaints", "POST", { ...body, requestId: send.idFor(body) });
      send.clear();
      toast({ variant: "success", title: t("complaintSent", { n: reference }) });
      await onSent();
      onClose();
    });
    setBusy(false);
  };

  return (
    <Sheet title={t("complaintNew")} onClose={onClose}>
      <form className="space-y-3 text-xs font-semibold text-zinc-700" onSubmit={(event) => void submit(event)}>
        <p className="font-normal text-zinc-500">{t("complaintText")}</p>
        <label className="block">{t("complaintCategory")}
          <select required {...field("category")} className={`${FIELD} mt-1 font-normal`}>
            <option value="" />
            {categories.map((group) => <optgroup key={group.group} label={group.group}>{group.items.map((item) => <option key={item}>{item}</option>)}</optgroup>)}
          </select>
        </label>
        <label className="block">{t("complaintWhat")}
          <textarea required minLength={5} maxLength={2000} rows={4} {...field("description")} className={`${FIELD} mt-1 font-normal`} />
        </label>
        {orders.length > 0 && (
          <label className="block">{t("complaintOrder")}
            <select value={form.orderId} onChange={(event) => setForm({ ...form, orderId: event.target.value, orderItemId: "" })} className={`${FIELD} mt-1 font-normal`}>
              <option value="" />
              {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNumber} · {clock(o.createdAt)}</option>)}
            </select>
          </label>
        )}
        {order && (
          <label className="block">{t("complaintDish")}
            <select {...field("orderItemId")} className={`${FIELD} mt-1 font-normal`}>
              <option value="" />
              {order.items.map((item) => <option key={item.id} value={item.id}>{item.nameSnapshot}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input maxLength={80} {...field("name")} placeholder={`${t("yourName")} (${t("optional")})`} aria-label={t("yourName")} className={`${FIELD} font-normal`} />
          <input type="tel" {...field("phone")} placeholder={t("phoneOptional")} aria-label={t("phoneOptional")} className={`${FIELD} font-normal`} />
        </div>
        <Button type="submit" className="w-full" isLoading={busy}>{t("send")}</Button>
      </form>
    </Sheet>
  );
}

export function ComplaintCard({ name }: { name: string }) {
  const { t, api, data, clock } = useGuest();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [open, setOpen] = useState(false);
  const { complaintsEnabled } = data.cx;

  const load = useCallback(async () => {
    if (!complaintsEnabled) return;
    const fresh = await api<Loaded>("/complaints").catch(() => null);
    if (fresh) setLoaded(fresh);
  }, [api, complaintsEnabled]);
  useLiveData(TOPICS.guestTable, load);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, data.identity]);

  const waiting = !!loaded?.complaints.some((c) => c.stage !== "RESOLVED");
  useEffect(() => {
    if (!waiting) return;
    // Complaint changes are confidential, so they are not announced on the table's live channel.
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [load, waiting]);

  if (!complaintsEnabled || !loaded) return null;
  return (
    <section className={CARD}>
      <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900"><MessageSquareWarning className="h-4 w-4 text-amber-600" />{t("complaintTitle")}</h2>
      <p className="mt-0.5 text-xs text-zinc-500">{t("complaintText")}</p>
      <Button size="sm" variant="outline" className="mt-3 h-10" onClick={() => setOpen(true)}>{t("complaintNew")}</Button>
      {loaded.complaints.length > 0 && <h3 className="mt-4 text-xs font-bold uppercase tracking-wider text-zinc-500">{t("complaintsMine")}</h3>}
      <ul className="mt-2 space-y-2">
        {loaded.complaints.map((complaint) => (
          <li key={complaint.id} className="rounded-xl bg-zinc-50 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-zinc-800">{complaint.category} <span className="font-mono font-normal text-zinc-500">{complaint.reference}</span></p>
              <span key={complaint.stage} className="motion-pop rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">{t(`cs_${complaint.stage}` as TextKey)}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">{clock(complaint.createdAt)}</p>
            {complaint.response && <p className="mt-1.5 text-zinc-700"><b>{t("reply")}:</b> {complaint.response}</p>}
            {complaint.resolutions.length > 0 && <p className="mt-1 font-semibold text-emerald-800">{complaint.resolutions.join(", ")}</p>}
          </li>
        ))}
      </ul>
      {open && <ComplaintForm categories={loaded.categories} name={name} onClose={() => setOpen(false)} onSent={load} />}
    </section>
  );
}
