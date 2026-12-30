"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ClipboardCheck, ScanSearch, Star } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { Blank, CARD, Field, FIELD, Loading, onDay, PriorityPill, Problem } from "@/features/complaints/parts";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import type { ReviewState, reviewBoard, scanReviews } from "@/services/cx/review-complaint.service";
import { PublicReviewsPage } from "./PublicReviewsPage";

type Board = Awaited<ReturnType<typeof reviewBoard>>;
type Scan = Awaited<ReturnType<typeof scanReviews>>;
type Decide = (id: string, body: object, done: string) => Promise<void>;

const BADGE: Record<ReviewState["state"], [string, BadgeProps["variant"]]> = {
  NORMAL: ["Normal Review", "success"], DETECTED: ["Complaint Detected", "danger"], NEEDS_REVIEW: ["Needs Review", "warning"], REGISTERED: ["Complaint Registered", "info"],
  RESOLVED: ["Complaint Resolved", "success"], PENDING: ["Checking…", "neutral"], UNCHECKED: ["Not checked", "neutral"], DISMISSED: ["Not a Complaint", "neutral"],
};

function StaffActions({ id, state, mayManage, busy, decide, choose }: { id: string; state: ReviewState; mayManage: boolean; busy: boolean; decide: Decide; choose: (id: string) => void }) {
  const [label, variant] = BADGE[state.state];
  const text = "min-h-8 text-[11px] font-semibold text-amber-800 underline underline-offset-2 disabled:opacity-50 cursor-pointer";
  return (
    <div className="space-y-1.5 border-t border-dashed border-zinc-200 pt-2.5">
      <p className="flex flex-wrap items-center gap-1.5"><Badge variant={variant} className="text-[10px]">{label}</Badge>{state.reassess && <Badge variant="warning" className="text-[10px]">Edited: check again</Badge>}{state.categories.slice(0, 3).map((c) => <span key={c} className="text-[11px] text-zinc-500">{c}</span>)}</p>
      <div className="flex flex-wrap gap-x-3">
        {state.complaint && <Link className={cn(text, "inline-flex items-center")} href={`/dashboard/customers/complaints?open=${state.complaint.id}`}>View Complaint {state.complaint.reference}</Link>}
        {mayManage && !state.complaint && ["DETECTED", "NEEDS_REVIEW"].includes(state.state) && <button type="button" disabled={busy} className={text} onClick={() => void decide(id, { action: "convert" }, "Complaint registered")}>Confirm Complaint</button>}
        {mayManage && !state.complaint && <button type="button" disabled={busy} className={text} onClick={() => choose(id)}>Convert to Complaint</button>}
        {mayManage && !state.complaint && ["DETECTED", "NEEDS_REVIEW"].includes(state.state) && <button type="button" disabled={busy} className={text} onClick={() => void decide(id, { action: "dismiss" }, "Marked as not a complaint")}>Mark as Not a Complaint</button>}
        {mayManage && state.reassess && <button type="button" disabled={busy} className={text} onClick={() => void decide(id, { action: "reassessed" }, "Marked as checked")}>I have checked the edit</button>}
        {state.orderNumber && <Link className={cn(text, "inline-flex items-center")} href={`/dashboard/orders?q=${encodeURIComponent(state.orderNumber)}`}>View Related Order</Link>}
        {state.customerId && <Link className={cn(text, "inline-flex items-center")} href={`/dashboard/customers?customer=${state.customerId}`}>View Customer Profile</Link>}
      </div>
    </div>
  );
}

function ConvertDialog({ id, board, onClose, decide }: { id: string; board: Board; onClose: () => void; decide: Decide }) {
  const suggested = board.states[id]?.categories[0] ?? "";
  const [category, setCategory] = useState(suggested);
  const [title, setTitle] = useState(suggested);
  return (
    <Modal open onClose={onClose} title="Convert to Complaint" description="The review, order, dish, table and customer are linked for you.">
      <form className="space-y-3" onSubmit={async (event) => { event.preventDefault(); await decide(id, { action: "convert", category, title }, "Complaint registered"); onClose(); }}>
        <Field label="Category" required>{(p) => <select {...p} required value={category} onChange={(event) => { setCategory(event.target.value); if (!title) setTitle(event.target.value); }} className={FIELD}><option value="">Choose…</option>{board.categories.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((c) => <option key={c}>{c}</option>)}</optgroup>)}</select>}</Field>
        <Field label="Title" required>{(p) => <input {...p} required minLength={3} maxLength={140} value={title} onChange={(event) => setTitle(event.target.value)} className={FIELD} />}</Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit">Register Complaint</Button></div>
      </form>
    </Modal>
  );
}

function ScanDialog({ onClose, onDone }: { onClose: () => void; onDone: () => unknown }) {
  const { toast } = useToast();
  const { data, error, refresh } = useFetched<Scan>("/api/cx/reviews/scan", []);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = chosen ?? data?.found.filter((r) => r.certain).map((r) => r.id) ?? [];
  const counts: [string, number][] = data ? [["Reviews scanned", data.counts.scanned], ["Potential complaints", data.counts.potential], ["Already registered", data.counts.registered], ["Ready to import", data.counts.available], ["Need a decision", data.counts.needsReview], ["Marked not a complaint", data.counts.dismissed], ["Normal reviews", data.counts.normal]] : [];

  const run = async () => {
    setBusy(true);
    try {
      const { imported } = await call<{ imported: number }>("/api/cx/reviews/scan", "POST", { reviewIds: picked.slice(0, 200) });
      toast({ variant: "success", title: `${imported} earlier ${imported === 1 ? "review" : "reviews"} imported` });
      await onDone();
      onClose();
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
      setBusy(false);
    }
  };
  return (
    <Modal open size="lg" onClose={onClose} title="Scan Previous Reviews" description="This is a preview. Nothing is saved until you import.">
      {error && !data && <Problem text={error} retry={refresh} />}
      {!data ? !error && <Loading /> : (
        <div className="space-y-4 text-xs">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{counts.map(([label, value]) => <div key={label} className="rounded-xl bg-zinc-50 p-2.5"><dt className="text-[10px] text-zinc-500">{label}</dt><dd className="text-base font-bold text-zinc-900">{value}</dd></div>)}</dl>
          {data.counts.notScanned > 0 && <p className="text-zinc-500">The {data.counts.notScanned} oldest reviews were not scanned.</p>}
          <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sky-900">Imported complaints keep the date of the review. They send no alerts, have no deadline and do not flag the customer until you activate them.</p>
          {!data.found.length ? <Blank>No earlier review needs importing.</Blank> : (
            <>
              <label className="flex min-h-8 cursor-pointer items-center gap-2 font-semibold text-zinc-700"><input type="checkbox" className="accent-amber-600" checked={picked.length === data.found.length} onChange={(event) => setChosen(event.target.checked ? data.found.map((r) => r.id) : [])} />Select all {data.found.length}</label>
              <ul className="max-h-80 space-y-2 overflow-y-auto">
                {data.found.map((r) => (
                  <li key={r.id}><label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-200 p-3">
                    <input type="checkbox" className="mt-0.5 accent-amber-600" checked={picked.includes(r.id)} onChange={(event) => setChosen(event.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} />
                    <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-1.5 font-semibold text-zinc-900">{r.rating} of 5 · {onDay(r.createdAt)}{r.orderNumber && ` · ${r.orderNumber}`}{!r.certain && <Badge variant="warning" className="text-[10px]">Not certain</Badge>}<PriorityPill value={r.priority} /></span><span className="mt-0.5 block break-words text-zinc-600">{r.text ?? "No written comment"}</span><span className="text-[11px] text-zinc-500">{r.categories.join(", ")}</span></span>
                  </label></li>
                ))}
              </ul>
            </>
          )}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Skip</Button><Button isLoading={busy} disabled={!picked.length} onClick={() => void run()}>Import {Math.min(picked.length, 200)}</Button></div>
        </div>
      )}
    </Modal>
  );
}

/** The restaurant's reviews with what only staff may see: complaint badges, actions and the queue. */
export function DashboardReviews({ mayManage, mayImport, ...page }: Omit<React.ComponentProps<typeof PublicReviewsPage>, "isDashboard" | "staffNote"> & { mayManage: boolean; mayImport: boolean }) {
  const { toast } = useToast();
  const focused = useSearchParams().get("check");
  const { data: board, refresh } = useFetched<Board>("/api/cx/reviews", TOPICS.complaints);
  const [busy, setBusy] = useState(false);
  const [converting, setConverting] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const decide: Decide = async (id, body, done) => {
    setBusy(true);
    try {
      await call(`/api/cx/reviews/${id}`, "POST", body);
      toast({ variant: "success", title: done });
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
    }
    await refresh();
    setBusy(false);
  };
  const actions = (id: string) => {
    const state = board?.states[id];
    return state && <StaffActions id={id} state={state} mayManage={mayManage} busy={busy} decide={decide} choose={setConverting} />;
  };

  return (
    <div className="space-y-6">
      {board && (
        <section className={cn(CARD, "space-y-3")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-900"><ClipboardCheck className="h-4 w-4 text-amber-600" />Reviews waiting for you ({board.waiting.length})</h2>
            {mayImport && <Button size="sm" variant="outline" onClick={() => setScanning(true)}><ScanSearch className="h-3.5 w-3.5" />Scan Previous Reviews</Button>}
          </div>
          {!board.waiting.length ? <p className="text-xs text-zinc-500">Nothing to decide. Clear complaints are registered for you.</p> : (
            <ul className="grid gap-3 md:grid-cols-2">
              {board.waiting.map((review) => (
                <li key={review.id} className={cn("rounded-xl border p-3 text-xs", focused === review.id ? "border-amber-500 ring-2 ring-amber-200" : "border-zinc-200")}>
                  <p className="flex items-center gap-1 font-semibold text-zinc-900"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />{review.rating} of 5 <span className="font-normal text-zinc-500">{[review.name, onDay(review.createdAt)].filter(Boolean).join(" · ")}</span></p>
                  <p className="my-2 break-words text-zinc-700">{review.text ?? "No written comment"}</p>
                  {actions(review.id)}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <PublicReviewsPage {...page} isDashboard focusedId={focused} staffNote={actions} />
      {converting && board && <ConvertDialog id={converting} board={board} decide={decide} onClose={() => setConverting(null)} />}
      {scanning && <ScanDialog onClose={() => setScanning(false)} onDone={refresh} />}
    </div>
  );
}
