"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Archive, Paperclip, Star } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { COMPLAINT_PRIORITIES, complaintStatusLabel, FOLLOW_UP_OUTCOMES, isOpenComplaint, nextStatuses, RECOVERY_ACTIONS, recoveryAction } from "@/lib/cx/complaints";
import { TOPICS } from "@/lib/realtime/topics";
import { formatCurrency } from "@/lib/utils";
import type { complaintDetail, listComplaints } from "@/services/cx/complaint.service";
import { call, messageOf, useFetched, type Wire } from "./request";
import { Field, FIELD, Loading, onDay, PriorityPill, Problem, Section, SOURCE_LABEL, StatusPill, Tag, when } from "./parts";

type Detail = Wire<Awaited<ReturnType<typeof complaintDetail>>>;
type Listing = Awaited<ReturnType<typeof listComplaints>>;
type Run = (work: () => Promise<unknown>, done: string) => Promise<boolean>;
type Change = (body: object, done: string) => Promise<boolean>;

const EVENT_LABEL: Record<string, string> = { CREATED: "Recorded", NOTE: "Internal note", STATUS: "Status", ASSIGNED: "Assigned", RESPONSE: "Reply to customer", EDITED: "Edited", CUSTOMER: "Customer", RECOVERY: "Recovery", FOLLOW_UP: "Follow-up", ATTACHMENT: "File", ESCALATED: "Escalated", ARCHIVED: "Archive", ACTIVATED: "Activated", BRANCH: "Other branch" };
const DETECTED: Record<string, string> = { RATING: "Low star rating", LOCAL: "Wording rules", GEMINI: "Google Gemini", STAFF: "A manager" };

function Facts({ detail, currency }: { detail: Detail; currency: string }) {
  const { order } = detail;
  const rows: [string, React.ReactNode][] = [
    ["Customer", detail.customer ? <Link key="c" className="underline underline-offset-2" href={`/dashboard/customers?customer=${detail.customer.id}`}>{detail.customer.name ?? "No name"} · {detail.customerCode}</Link> : `${detail.contactName ?? ""} Unidentified Guest`.trim()],
    ["Contact", [detail.contactPhone, detail.contactEmail].filter(Boolean).join(" · ")],
    ["Source", SOURCE_LABEL[detail.source] ?? detail.source],
    ["Order", order && `${order.orderNumber} · ${complaintStatusLabel(order.orderType)} · ${formatCurrency(order.totalAmount, currency)}`],
    ["Dishes ordered", order?.items.map((i) => `${i.quantity}× ${i.nameSnapshot}`).join(", ")],
    ["Affected dish", detail.dishName],
    ["Table", detail.tableNumber], ["Waiter", detail.waiterName], ["Kitchen station", detail.stationName], ["Delivery", detail.deliveryCode],
    ["Booking", detail.booking && `${detail.booking.guestName}${detail.booking.reservedFor ? ` · ${when(detail.booking.reservedFor)}` : ""}`],
    ["Received", when(detail.createdAt)], ["Resolve by", isOpenComplaint(detail.status) && detail.dueAt && when(detail.dueAt)],
    ["Resolved", detail.resolvedAt && when(detail.resolvedAt)], ["Satisfaction", detail.satisfaction && complaintStatusLabel(detail.satisfaction)],
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-xl bg-zinc-50 p-3 min-[400px]:grid-cols-2 sm:grid-cols-3">
      {rows.filter((row) => row[1]).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[10px] text-zinc-500">{label}</dt><dd className="break-words font-semibold text-zinc-800">{value}</dd></div>)}
    </dl>
  );
}

function OriginalReview({ detail, change }: { detail: Detail; change: () => Promise<unknown> }) {
  if (!detail.reviewId) return null;
  const { review } = detail;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="flex flex-wrap items-center gap-1.5 font-bold text-zinc-900"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />Original review: {review?.rating ?? detail.reviewRating} of 5 · {onDay(review?.createdAt ?? detail.createdAt)}</p>
      <p className="mt-1 break-words text-zinc-700">{review ? (review.text ?? "No written comment") : detail.reviewRemoved ? "The review was removed. This complaint keeps its history." : null}</p>
      <p className="mt-1 text-[11px] text-zinc-500">Detected by: {DETECTED[detail.detectedBy ?? ""] ?? "Not recorded"}{(detail.alsoCategories as string[]).length > 0 && ` · Also: ${(detail.alsoCategories as string[]).join(", ")}`}</p>
      {review && <Link href={`/dashboard/reviews?check=${review.id}`} className="mt-1 inline-block font-semibold text-amber-800 underline">View original review</Link>}
      {review?.reassess && detail.can.manage && <p className="mt-2 rounded-lg bg-white p-2 font-semibold text-orange-800">The customer changed this review. Check that the complaint is still right. <button type="button" className="underline cursor-pointer" onClick={() => void change()}>I have checked it</button></p>}
    </div>
  );
}

function Workflow({ detail, staff, categories, change }: { detail: Detail; staff: Listing["staff"]; categories: Listing["categories"]; change: Change }) {
  const [note, setNote] = useState("");
  const [assignedToId, setAssigned] = useState(detail.assignedToId ?? "");
  const [managerId, setManager] = useState(detail.managerId ?? "");
  const person = (label: string, value: string, set: (id: string) => void) => (
    <Field label={label}>{(p) => <select {...p} value={value} onChange={(event) => set(event.target.value)} className={FIELD}><option value="">Nobody</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({complaintStatusLabel(s.role)})</option>)}</select>}</Field>
  );
  return (
    <>
      <Section title="Status">
        <Field label="Note for this change">{(p) => <input {...p} value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} className={FIELD} />}</Field>
        <div className="flex flex-wrap gap-1.5">
          {nextStatuses(detail.status).map((status) => (
            <button key={status} type="button" onClick={async () => { if (await change({ action: "status", status, note: note || undefined }, `Now ${complaintStatusLabel(status).toLowerCase()}`)) setNote(""); }} className="min-h-9 rounded-lg border border-zinc-200 px-2.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer">{complaintStatusLabel(status)}</button>
          ))}
        </div>
      </Section>
      <Section title="People and priority">
        <div className="grid gap-3 sm:grid-cols-2">
          {person("Assigned to", assignedToId, setAssigned)}
          {person("Manager in charge", managerId, setManager)}
          <Field label="Priority">{(p) => <select {...p} value={detail.priority} onChange={(event) => void change({ action: "edit", priority: event.target.value }, "Priority changed")} className={FIELD}>{COMPLAINT_PRIORITIES.map((v) => <option key={v} value={v}>{complaintStatusLabel(v)}</option>)}</select>}</Field>
          <Field label="Category">{(p) => <select {...p} value={detail.category} onChange={(event) => void change({ action: "edit", category: event.target.value }, "Category changed")} className={FIELD}>{!categories.some((g) => g.items.includes(detail.category)) && <option>{detail.category}</option>}{categories.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((c) => <option key={c}>{c}</option>)}</optgroup>)}</select>}</Field>
        </div>
        <Button size="sm" variant="outline" disabled={assignedToId === (detail.assignedToId ?? "") && managerId === (detail.managerId ?? "")} onClick={() => void change({ action: "assign", assignedToId: assignedToId || null, managerId: managerId || null }, "People saved")}>Save people</Button>
      </Section>
      <Reply detail={detail} change={change} />
    </>
  );
}

function Reply({ detail, change }: { detail: Detail; change: Change }) {
  const [text, setText] = useState(detail.publicResponse ?? "");
  return (
    <Section title="Reply to the customer">
      <Field label="Public reply" hint="The customer can read this on their own phone. Never put internal notes here.">{(p) => <textarea {...p} rows={2} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} className={FIELD} />}</Field>
      <Button size="sm" variant="outline" disabled={!text.trim() || text === detail.publicResponse} onClick={() => void change({ action: "respond", message: text }, "Reply saved")}>Save reply</Button>
    </Section>
  );
}

const RECOVERY_BLANK = { type: "APOLOGY", reason: "", menuItemId: "", quantity: "1", amount: "", percent: "", paymentId: "" };

function Recovery({ detail, currency, limit, run }: { detail: Detail; currency: string; limit: number; run: Run }) {
  const [form, setForm] = useState(RECOVERY_BLANK);
  const [rejecting, setRejecting] = useState<{ id: string; note: string } | null>(null);
  const effect = recoveryAction(form.type)!.effect;
  const dishes = useFetched<{ dishes: { id: string; name: string; category: string; price: number }[] }>(effect === "FREE_ITEM" ? "/api/cx/complaints/related?find=dishes" : null, TOPICS.menu);
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }) });
  const payments = detail.order?.payments.filter((p) => p.refundable > 0) ?? [];
  const review = (id: string, action: string, note = "") => run(() => call(`/api/cx/recoveries/${id}`, "PATCH", { action, note }), { approve: "Approved", reject: "Rejected", complete: "Completed" }[action]!);

  const request = async (event: React.FormEvent) => {
    event.preventDefault();
    const sent = await run(() => call(`/api/cx/complaints/${detail.id}/recoveries`, "POST", {
      type: form.type, reason: form.reason, menuItemId: form.menuItemId || null, quantity: Number(form.quantity) || 1,
      amount: Number(form.amount) || null, percent: Number(form.percent) || null, paymentId: form.paymentId || null,
    }), "Recovery requested");
    if (sent) setForm(RECOVERY_BLANK);
  };

  return (
    <Section title="Service recovery">
      {detail.recoveries.map((r) => (
        <div key={r.id} className="rounded-xl border border-zinc-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-zinc-900">{recoveryAction(r.type)?.label ?? r.type}{r.value > 0 && ` · ${formatCurrency(r.value, currency)}`}</p>
            <Tag>{complaintStatusLabel(r.status)}</Tag>
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-500">{r.reason} · asked by {r.requestedByName}{r.reviewedByName && ` · reviewed by ${r.reviewedByName}`}{r.reviewNote && ` · ${r.reviewNote}`}</p>
          {r.status === "PENDING" && detail.can.approve && (rejecting?.id === r.id ? (
            <div className="mt-2 flex gap-2"><input autoFocus aria-label="Reason for rejecting" placeholder="Why?" value={rejecting.note} onChange={(event) => setRejecting({ id: r.id, note: event.target.value })} className={FIELD} /><Button size="sm" disabled={rejecting.note.trim().length < 3} onClick={async () => { if (await review(r.id, "reject", rejecting.note)) setRejecting(null); }}>Reject</Button></div>
          ) : (
            <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => void review(r.id, "approve")}>Approve</Button><Button size="sm" variant="outline" onClick={() => setRejecting({ id: r.id, note: "" })}>Reject</Button></div>
          ))}
          {r.status === "APPROVED" && !r.resultOrderId && detail.can.manage && <Button size="sm" variant="outline" className="mt-2" onClick={() => void review(r.id, "complete")}>Mark as done</Button>}
          {r.resultOrderId && r.status === "APPROVED" && <p className="mt-1 text-[11px] text-zinc-500">Sent to the kitchen. This finishes when the dish is served.</p>}
        </div>
      ))}
      <form className="space-y-3 rounded-xl bg-zinc-50 p-3" onSubmit={(event) => void request(event)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Offer" hint={effect === "NONE" ? undefined : `Compensation above ${formatCurrency(limit, currency)} needs the owner.`}>{(p) => <select {...p} {...field("type")} className={FIELD}>{RECOVERY_ACTIONS.map((a) => <option key={a.type} value={a.type}>{a.label}</option>)}</select>}</Field>
          {effect === "FREE_ITEM" && (
            <>
              <Field label="Free dish" required>{(p) => <select {...p} required {...field("menuItemId")} className={FIELD}><option value="">Choose…</option>{dishes.data?.dishes.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.category}, {formatCurrency(d.price, currency)})</option>)}</select>}</Field>
              <Field label="How many">{(p) => <input {...p} type="number" min={1} max={10} {...field("quantity")} className={FIELD} />}</Field>
            </>
          )}
          {form.type === "PERCENT_DISCOUNT" && <Field label="Discount %" required>{(p) => <input {...p} required type="number" min={1} max={100} {...field("percent")} className={FIELD} />}</Field>}
          {["FIXED_DISCOUNT", "PARTIAL_REFUND"].includes(form.type) && <Field label={`Amount (${currency})`} required>{(p) => <input {...p} required type="number" min="0.01" step="0.01" {...field("amount")} className={FIELD} />}</Field>}
          {effect === "REFUND" && <Field label="Payment to refund" hint="The refund is recorded here. Return the money yourself.">{(p) => <select {...p} {...field("paymentId")} className={FIELD}><option value="">{payments.length ? "Choose…" : "Nothing left to refund"}</option>{payments.map((x) => <option key={x.id} value={x.id}>{complaintStatusLabel(x.method)} · up to {formatCurrency(x.refundable, currency)}</option>)}</select>}</Field>}
        </div>
        <Field label="Reason" required>{(p) => <input {...p} required minLength={3} maxLength={500} {...field("reason")} className={FIELD} />}</Field>
        <Button size="sm" type="submit">Request recovery</Button>
      </form>
    </Section>
  );
}

function FollowUps({ detail, staff, change }: { detail: Detail; staff: Listing["staff"]; change: Change }) {
  const [outcome, setOutcome] = useState("");
  const [note, setNote] = useState("");
  const [dueAt, setDueAt] = useState("");
  const nameOf = (id: string | null) => staff.find((s) => s.id === id)?.name;
  const open = detail.followUps.find((f) => !f.completedAt);
  return (
    <Section title="Follow-up with the customer">
      {detail.followUps.map((f) => (
        <p key={f.id} className="rounded-xl bg-zinc-50 px-3 py-2">
          <b>{f.completedAt ? (FOLLOW_UP_OUTCOMES.find((o) => o.value === f.outcome)?.label ?? "Finished") : `Due ${when(f.dueAt)}`}</b>
          <span className="text-zinc-500">{f.completedAt ? ` · ${when(f.completedAt)} by ${f.completedBy ?? "staff"}` : nameOf(f.assignedToId) ? ` · ${nameOf(f.assignedToId)}` : ""}{f.outcomeNote ? ` · ${f.outcomeNote}` : ""}</span>
        </p>
      ))}
      {open ? (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => { event.preventDefault(); if (await change({ action: "completeFollowUp", followUpId: open.id, outcome, note: note || undefined }, "Follow-up finished")) { setOutcome(""); setNote(""); } }}>
          <Field label="How did it go?" required>{(p) => <select {...p} required value={outcome} onChange={(event) => setOutcome(event.target.value)} className={FIELD}><option value="">Choose…</option>{FOLLOW_UP_OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}</Field>
          <Field label="Note">{(p) => <input {...p} value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} className={FIELD} />}</Field>
          <Button size="sm" type="submit" className="justify-self-start">Complete follow-up</Button>
        </form>
      ) : detail.can.manage && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => { event.preventDefault(); if (await change({ action: "followUp", dueAt: new Date(dueAt).toISOString(), assignedToId: detail.assignedToId }, "Follow-up scheduled")) setDueAt(""); }}>
          <Field label="Plan a follow-up" className="flex-1">{(p) => <input {...p} required type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className={FIELD} />}</Field>
          <Button size="sm" type="submit" variant="outline" className="h-10">Schedule</Button>
        </form>
      )}
    </Section>
  );
}

function History({ detail, change, run }: { detail: Detail; change: Change; run: Run }) {
  const [note, setNote] = useState("");
  return (
    <Section title="Internal notes and history">
      <form className="flex items-end gap-2" onSubmit={async (event) => { event.preventDefault(); if (await change({ action: "note", message: note }, "Note added")) setNote(""); }}>
        <Field label="Add an internal note" className="flex-1">{(p) => <input {...p} required value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} className={FIELD} />}</Field>
        <Button size="sm" type="submit" variant="outline" className="h-10">Add</Button>
      </form>
      <div className="flex flex-wrap items-center gap-1.5">
        {detail.attachments.map((file) => <a key={file.id} href={`/api/cx/complaints/${detail.id}/attachments/${file.id}`} target="_blank" rel="noopener" className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-zinc-100 px-2 text-[11px] text-zinc-700 underline"><Paperclip className="h-3 w-3" />{file.fileName}</a>)}
        <label className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-dashed border-zinc-300 px-2 text-[11px] font-semibold text-zinc-600 focus-within:border-amber-500">
          <Paperclip className="h-3 w-3" />Add file
          <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const data = new FormData();
            data.append("file", file);
            void run(() => call(`/api/cx/complaints/${detail.id}/attachments`, "POST", data), "File added");
          }} />
        </label>
      </div>
      <ol className="space-y-2 border-l-2 border-amber-200 pl-3">
        {[...detail.events].reverse().map((e) => (
          <li key={e.id}><p className="break-words text-zinc-800"><b>{EVENT_LABEL[e.kind] ?? complaintStatusLabel(e.kind)}:</b> {e.message}</p><p className="text-[10px] text-zinc-500">{when(e.createdAt)} · {e.actorName}</p></li>
        ))}
      </ol>
      {detail.otherComplaints.length > 0 && (
        <div><p className="font-semibold text-zinc-700">Earlier complaints from this customer</p>{detail.otherComplaints.map((c) => <Link key={c.id} href={`/dashboard/customers/complaints?open=${c.id}`} className="mt-1 block underline">{c.reference} · {c.title} · {complaintStatusLabel(c.status)}</Link>)}</div>
      )}
    </Section>
  );
}

export function ComplaintDetail({ id, currency, staff, categories, limit, onClose }: Pick<Listing, "staff" | "categories"> & { id: string; currency: string; limit: number; onClose: () => void }) {
  const { toast } = useToast();
  const url = `/api/cx/complaints/${id}`;
  const { data: detail, error, refresh } = useFetched<Detail>(url, TOPICS.complaints);
  const [busy, setBusy] = useState(false);

  const run: Run = async (work, done) => {
    if (busy) return false;
    setBusy(true);
    try {
      await work();
      toast({ variant: "success", title: done });
      return true;
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
      return false;
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const change: Change = (body, done) => run(() => call(url, "PATCH", { ...body, version: detail?.version }), done);

  return (
    <Modal open size="lg" onClose={onClose} title={detail ? `${detail.reference} · ${detail.title}` : "Complaint"}>
      {error && !detail && <Problem text={error} retry={refresh} />}
      {!detail && !error && <Loading />}
      {detail && (
        <div className="space-y-4 text-xs" aria-busy={busy}>
          <div className="flex flex-wrap items-center gap-1.5"><StatusPill value={detail.status} /><PriorityPill value={detail.priority} /><Tag>{detail.category}</Tag>{detail.escalation !== "NONE" && <Tag>Escalated to {detail.escalation.toLowerCase()}</Tag>}</div>
          {detail.onHold && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sky-900">
              <p>Imported from an earlier review. It has no deadline, alerts or customer flag until you activate it.</p>
              {detail.can.manage && <Button size="sm" className="mt-2" onClick={() => void change({ action: "activate" }, "Complaint activated")}>Activate complaint</Button>}
            </div>
          )}
          <p className="whitespace-pre-wrap break-words text-sm text-zinc-800">{detail.description}</p>
          <OriginalReview detail={detail} change={() => run(() => call(`/api/cx/reviews/${detail.reviewId}`, "POST", { action: "reassessed" }), "Marked as checked")} />
          <Facts detail={detail} currency={currency} />
          {detail.can.manage && <Workflow key={`${detail.assignedToId}:${detail.managerId}`} detail={detail} staff={staff} categories={categories} change={change} />}
          <Recovery detail={detail} currency={currency} limit={limit} run={run} />
          <FollowUps detail={detail} staff={staff} change={change} />
          <History detail={detail} change={change} run={run} />
          {detail.can.manage && !isOpenComplaint(detail.status) && <Button size="sm" variant="outline" onClick={() => void change({ action: "archive", archived: !detail.archivedAt }, detail.archivedAt ? "Restored" : "Archived")}><Archive className="h-3.5 w-3.5" />{detail.archivedAt ? "Restore from archive" : "Archive"}</Button>}
        </div>
      )}
    </Modal>
  );
}
