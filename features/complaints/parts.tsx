"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";
import { complaintStatusLabel, isOpenComplaint } from "@/lib/cx/complaints";
import { SERVICE_ATTENTION_META, type ServiceAttentionState } from "@/lib/cx/recognition";

export const CARD = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5";
export const FIELD = "min-h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-amber-500 aria-invalid:border-rose-400";
const PILL = "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold";

const PRIORITY: Record<string, string> = {
  LOW: "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300",
  MEDIUM: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300",
  HIGH: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300",
  CRITICAL: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300",
};

export const PriorityPill = ({ value }: { value: string }) => <span className={cn(PILL, PRIORITY[value])}>{complaintStatusLabel(value)}</span>;

export const StatusPill = ({ value }: { value: string }) => (
  <span key={value} className={cn(PILL, "motion-pop", isOpenComplaint(value) ? "border-sky-200 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300" : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300")}>
    {complaintStatusLabel(value)}
  </span>
);

export const StatePill = ({ value }: { value: ServiceAttentionState }) => <span className={cn(PILL, SERVICE_ATTENTION_META[value].badgeClass)}>{SERVICE_ATTENTION_META[value].label}</span>;

export const Tag = ({ children }: { children: React.ReactNode }) => <span className={cn(PILL, "border-zinc-200 bg-zinc-100 font-medium text-zinc-700")}>{children}</span>;

/** A visible label, its control, and any problem with it. */
export function Field({ label, required, error, hint, className, children }: {
  label: string; required?: boolean; error?: string; hint?: string; className?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <label htmlFor={id} className="block text-xs font-semibold text-zinc-700">{label}{required && <span className="ml-0.5 text-rose-600" aria-hidden>*</span>}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} role={error ? "alert" : undefined} className={cn("text-[11px]", error ? "font-semibold text-rose-700" : "text-zinc-500")}>{note}</p>}
    </div>
  );
}

export const Section = ({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) => (
  <section className={cn("space-y-3 border-t border-zinc-100 pt-4 first:border-0 first:pt-0", className)}>
    <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">{title}</h3>
    {children}
  </section>
);

export const Blank = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">{children}</p>;

export const Loading = () => <div className="space-y-2" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-zinc-100" />)}</div>;

export const Problem = ({ text, retry }: { text: string; retry: () => unknown }) => (
  <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">{text} <button type="button" className="ml-1 underline cursor-pointer" onClick={() => void retry()}>Try again</button></p>
);

export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.ceil(total / size);
  if (pages < 2) return null;
  const button = "min-h-9 rounded-lg border border-zinc-200 px-3 font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer";
  return (
    <div className="flex items-center justify-between gap-2 pt-2 text-xs text-zinc-500">
      <span>Page {page} of {pages} · {total} in total</span>
      <span className="flex gap-1.5"><button type="button" className={button} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><button type="button" className={button} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></span>
    </div>
  );
}

export const when = (date: string) => new Date(date).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const onDay = (date: string) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function duration(minutes: number | null) {
  if (minutes === null) return "–";
  if (minutes < 60) return `${minutes} min`;
  return minutes < 2880 ? `${Math.round(minutes / 6) / 10} h` : `${Math.round(minutes / 144) / 10} days`;
}

export const SOURCE_LABEL: Record<string, string> = { QR_FORM: "Guest's phone", GUEST_REVIEW: "Guest review", IN_PERSON: "In person", PHONE: "Phone", WHATSAPP: "WhatsApp", EMAIL: "Email", DELIVERY: "Delivery", POS: "Counter (POS)", MANAGER_OBSERVATION: "Manager observation", OTHER: "Other" };
export const CHANNEL_LABEL: Record<string, string> = { QR_TABLE: "Table QR", GROUP: "Group order", ONLINE_DELIVERY: "Delivery", TAKEAWAY: "Takeaway", POS: "Counter (POS)", BOOKING: "Booking", WAITLIST: "Waitlist", CHECK_IN: "Checked in" };
