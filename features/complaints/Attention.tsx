"use client";

import React, { createContext, useContext, useMemo, useState } from "react";
import Link from "next/link";
import { HeartHandshake } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { can, type AccessSubject } from "@/lib/access";
import { complaintStatusLabel, FOLLOW_UP_OUTCOMES, recoveryAction } from "@/lib/cx/complaints";
import { SERVICE_ATTENTION_META } from "@/lib/cx/recognition";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import type { listComplaints } from "@/services/cx/complaint.service";
import type { AttentionView, lookupCustomer } from "@/services/cx/recognition.service";
import { call, messageOf, useFetched, type Wire } from "./request";
import { Field, FIELD, onDay } from "./parts";

type Row = Wire<AttentionView>;
interface Place { tableId?: string; orderId?: string; deliveryId?: string; bookingId?: string; customerId?: string }

const AttentionContext = createContext<{ rows: Row[]; mayManage: boolean; refresh: () => Promise<unknown> }>({ rows: [], mayManage: false, refresh: async () => {} });

/** Loads, once for the whole dashboard, what this team member may know about guests who are here now. */
export function AttentionProvider({ viewer, children }: { viewer: AccessSubject; children: React.ReactNode }) {
  const { data, refresh } = useFetched<{ rows: Row[] }>("/api/cx/attention", TOPICS.attention);
  const mayManage = can(viewer, "complaints.manage");
  const value = useMemo(() => ({ rows: data?.rows ?? [], mayManage, refresh }), [data, mayManage, refresh]);
  return <AttentionContext value={value}>{children}</AttentionContext>;
}

const rowsAt = (rows: Row[], place: Place) =>
  rows.filter((r) =>
    (place.tableId && r.tableIds.includes(place.tableId)) || (place.orderId && r.orderIds.includes(place.orderId)) ||
    (place.deliveryId && r.deliveryId === place.deliveryId) || (place.bookingId && r.bookingId === place.bookingId) ||
    (place.customerId && r.customerId === place.customerId));

const labelOf = (row: Row) => (row.uncertain ? "Check who this is" : SERVICE_ATTENTION_META[row.state].label);
const classOf = (row: Row) => (row.uncertain ? "border-dashed border-orange-300 bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300" : SERVICE_ATTENTION_META[row.state].badgeClass);

/** A mark on a table, order, delivery, booking or customer. Shows nothing when there is nothing to know. */
export function AttentionBadge({ className, ...place }: Place & { className?: string }) {
  const { rows } = useContext(AttentionContext);
  const [open, setOpen] = useState<string | null>(null);
  const found = rowsAt(rows, place);
  const shown = rows.find((r) => r.id === open);
  return (
    <>
      {found.map((row) => (
        <button key={row.id} type="button" onClick={(event) => { event.stopPropagation(); setOpen(row.id); }}
          className={cn("motion-pop inline-flex min-h-6 items-center gap-1 rounded-full border px-2 text-[10px] font-bold cursor-pointer", classOf(row), row.acknowledged && "opacity-70", className)}>
          <HeartHandshake className="h-3 w-3" aria-hidden />{labelOf(row)}
        </button>
      ))}
      {shown && <AttentionDialog row={shown} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Everyone here now who needs extra care, for the top of a team's home screen. */
export function AttentionPanel() {
  const { rows } = useContext(AttentionContext);
  const [open, setOpen] = useState<string | null>(null);
  const shown = rows.find((r) => r.id === open);
  if (!rows.length) return null;
  return (
    <section aria-label="Guests who need extra care" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-xs">
      <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900"><HeartHandshake className="h-4 w-4" />Returning customer: service attention ({rows.length})</h2>
      <ul className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => (
          <li key={row.id}>
            <button type="button" onClick={() => setOpen(row.id)} className={cn("w-full rounded-xl border border-zinc-200 bg-white p-3 text-left text-xs hover:border-amber-400 cursor-pointer", row.acknowledged && "opacity-70")}>
              <span className="flex flex-wrap items-center justify-between gap-1.5"><b className="text-zinc-900">{row.name ?? "Guest"}</b><span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", classOf(row))}>{labelOf(row)}</span></span>
              <span className="mt-1 line-clamp-2 text-zinc-600">{row.steps[0] ?? (row.uncertain ? "The contact details match an earlier customer. Nobody has confirmed it yet." : SERVICE_ATTENTION_META[row.state].guidance)}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown && <AttentionDialog row={shown} onClose={() => setOpen(null)} />}
    </section>
  );
}

function AttentionDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const { mayManage, refresh } = useContext(AttentionContext);
  const { toast } = useToast();
  const [form, setForm] = useState<"assign" | "note" | "followUp" | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const { history } = row;
  // A complaint of another branch stays with that branch.
  const manage = mayManage && history && !history.branch;
  const staff = useFetched<Wire<Awaited<ReturnType<typeof listComplaints>>>>(manage ? "/api/cx/complaints?size=1" : null, []);

  const act = async (url: string, body: object, done: string) => {
    setBusy(true);
    try {
      await call(url, "PATCH", body);
      toast({ variant: "success", title: done });
      setForm(null);
      setValue("");
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
    }
    await refresh();
    setBusy(false);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!history) return;
    const { id, version } = history.complaint;
    const change = {
      assign: [{ action: "assign", assignedToId: undefined, managerId: value }, "Manager assigned"],
      note: [{ action: "note", message: value }, "Note added"],
      followUp: [{ action: "completeFollowUp", followUpId: history.followUpId, outcome: value }, "Follow-up finished"],
    }[form!] as [object, string];
    void act(`/api/cx/complaints/${id}`, { ...change[0], version }, change[1]);
  };
  const pick = (next: typeof form) => { setForm(form === next ? null : next); setValue(""); };
  const link = "inline-flex min-h-9 items-center rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50";

  return (
    <Modal open onClose={onClose} title={row.uncertain ? "Check who this is" : "Returning customer: service attention"} description="For staff only. Never mention this to the guest.">
      <div className="space-y-4 text-xs" aria-busy={busy}>
        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-zinc-900">{row.name ?? "Guest"}<span className={cn("rounded-full border px-2 py-0.5 text-[10px]", classOf(row))}>{labelOf(row)}</span></p>
        {row.uncertain && <p className="text-zinc-600">The contact details match an earlier customer, but nobody has confirmed it. Treat the guest as you would anyone else.</p>}
        {history && (
          <dl className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-50 p-3">
            <div><dt className="text-[10px] text-zinc-500">Previous complaints</dt><dd className="font-bold text-zinc-900">{history.previousComplaints}</dd></div>
            <div><dt className="text-[10px] text-zinc-500">Last complaint</dt><dd className="font-bold text-zinc-900">{onDay(history.lastComplaintAt)}</dd></div>
            <div className="col-span-2"><dt className="text-[10px] text-zinc-500">Previous issue</dt><dd className="break-words font-bold text-zinc-900">{history.complaint.title}{row.issues?.length ? ` (${row.issues.join(", ")})` : ""}</dd></div>
            {history.branch && <div className="col-span-2"><dt className="text-[10px] text-zinc-500">Where it happened</dt><dd className="break-words font-bold text-zinc-900">{history.branch}</dd></div>}
          </dl>
        )}
        {(row.steps.length > 0 || row.checklist) && (
          <div><p className="font-semibold text-zinc-700">What to do</p><ul className="mt-1 list-disc space-y-1 pl-4 text-zinc-700">{[...row.steps, ...(row.checklist ?? [])].map((step) => <li key={step}>{step}</li>)}</ul></div>
        )}
        {!!row.compensation?.length && <p className="text-zinc-600">Already given: {row.compensation.map((c) => `${recoveryAction(c.type)?.label ?? c.type} (${complaintStatusLabel(c.status)})`).join(", ")}</p>}
        <div className="flex flex-wrap gap-1.5">
          {!row.acknowledged && <Button size="sm" className="min-h-9" disabled={busy} onClick={() => void act(`/api/cx/recognition/${row.id}`, { action: "acknowledge" }, "Acknowledged")}>Acknowledge</Button>}
          {row.customerId && <Link className={link} href={`/dashboard/customers?customer=${row.customerId}`} onClick={onClose}>View History</Link>}
          {history && !history.branch && <Link className={link} href={`/dashboard/customers/complaints?open=${history.complaint.id}`} onClick={onClose}>View Related Complaint</Link>}
          {row.uncertain && mayManage && <Link className={link} href="/dashboard/customers/complaints?tab=returning" onClick={onClose}>Confirm who this is</Link>}
          {manage && <button type="button" className={cn(link, "cursor-pointer")} aria-expanded={form === "assign"} onClick={() => pick("assign")}>Assign Manager</button>}
          {manage && <button type="button" className={cn(link, "cursor-pointer")} aria-expanded={form === "note"} onClick={() => pick("note")}>Add Internal Note</button>}
          {manage && history.followUpId && <button type="button" className={cn(link, "cursor-pointer")} aria-expanded={form === "followUp"} onClick={() => pick("followUp")}>Complete Follow-up</button>}
        </div>
        {form && (
          <form onSubmit={submit} className="flex items-end gap-2">
            <Field className="flex-1" required label={{ assign: "Manager", note: "Internal note", followUp: "How did it go?" }[form]}>
              {(p) => form === "note"
                ? <input {...p} autoFocus required maxLength={2000} value={value} onChange={(event) => setValue(event.target.value)} className={FIELD} />
                : (
                  <select {...p} autoFocus required value={value} onChange={(event) => setValue(event.target.value)} className={FIELD}>
                    <option value="">Choose…</option>
                    {form === "assign" ? staff.data?.staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({complaintStatusLabel(s.role)})</option>) : FOLLOW_UP_OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                )}
            </Field>
            <Button type="submit" size="sm" className="h-10" isLoading={busy}>Save</Button>
          </form>
        )}
      </div>
    </Modal>
  );
}

/** At the counter: what to do for the customer the cashier picked. */
export function CustomerCare({ customerId }: { customerId: string }) {
  const { data } = useFetched<Awaited<ReturnType<typeof lookupCustomer>>>(`/api/cx/recognition?${new URLSearchParams({ customerId })}`, TOPICS.attention);
  const customer = data?.customers[0];
  if (!customer || customer.state === "NORMAL" || !customer.steps.length) return null;
  return (
    <div className={cn("rounded-xl border px-3 py-2 text-[11px]", SERVICE_ATTENTION_META[customer.state].badgeClass)}>
      <p className="font-bold">{SERVICE_ATTENTION_META[customer.state].label}</p>
      <p>{customer.steps.join(" ")}</p>
    </div>
  );
}
