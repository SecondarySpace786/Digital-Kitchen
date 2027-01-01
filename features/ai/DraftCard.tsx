"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Check, Pencil, X } from "lucide-react";
import { call, messageOf } from "@/features/complaints/request";
import type { Draft, Field } from "@/lib/ai/answer";

const INPUT = "mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-base text-zinc-900 outline-none focus:border-amber-500 sm:text-xs";
const ENDED: Partial<Record<Draft["state"], string>> = { CANCELLED: "Cancelled. Nothing was changed.", EXPIRED: "This draft is older than 15 minutes. Ask again to get a new one. Nothing was changed.", FAILED: "This could not be completed. Check the page before you try again." };

const shown = (field: Field, value: string | number | boolean | undefined) =>
  value === undefined || value === "" ? "" : typeof value === "boolean" ? (value ? "Yes" : "No") : field.options?.find((o) => o.value === String(value))?.label ?? String(value).replace("T", " ");

function Control({ field, value, onChange }: { field: Field; value: string | number | boolean | undefined; onChange: (value: string | number | boolean) => void }) {
  if (field.type === "select") return <select required={field.required} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={INPUT}><option value="">Choose</option>{field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
  if (field.type === "checkbox") return <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="ml-2 h-4 w-4 accent-amber-600" />;
  if (field.type === "textarea") return <textarea required={field.required} rows={2} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={INPUT} />;
  return <input type={{ number: "number", date: "date", datetime: "datetime-local", tel: "tel", text: "text" }[field.type]} step={field.type === "number" ? "any" : undefined} min={field.min} max={field.max} required={field.required} value={String(value ?? "")} onChange={(e) => onChange(field.type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value)} className={INPUT} />;
}

/** What the assistant is about to do, in full. It happens only after Confirm, and only once. */
export function DraftCard({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const [values, setValues] = useState(draft.values);
  const missing = draft.fields.some((f) => f.required && (values[f.key] === "" || values[f.key] === undefined));
  const [editing, setEditing] = useState(missing);
  const [working, setWorking] = useState<"confirm" | "cancel" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);

  if (draft.state !== "DRAFT") return (
    <div className="w-full rounded-xl border border-zinc-200 bg-white p-3 text-xs">
      <p className="font-bold text-zinc-900">{draft.title}</p>
      <p className={`mt-1 ${draft.state === "DONE" ? "text-emerald-700" : "text-zinc-600"}`}>{draft.result?.text ?? ENDED[draft.state]}</p>
      {draft.result?.href && <Link href={draft.result.href} className="mt-2 inline-block font-semibold text-amber-700 underline underline-offset-2">Open it</Link>}
    </div>
  );

  const decide = async (decision: "confirm" | "cancel") => {
    if (busy.current) return;
    busy.current = true;
    setWorking(decision);
    setProblem(null);
    try {
      onChange(await call<Draft>(`/api/ai-assistant/actions/${draft.id}`, "POST", decision === "confirm" ? { decision, values } : { decision }));
    } catch (error) {
      setProblem(messageOf(error));
      setEditing(true);
    }
    busy.current = false;
    setWorking(null);
  };

  return (
    <form onSubmit={(event) => { event.preventDefault(); void decide("confirm"); }} className="w-full rounded-xl border border-amber-200 bg-white p-3 text-xs" aria-label={draft.title}>
      <p className="font-bold text-zinc-900">{draft.title}</p>
      <p className="mt-0.5 text-[11px] text-zinc-500">{draft.note}</p>
      {editing ? (
        <div className="mt-2 grid grid-cols-1 gap-2.5 min-[430px]:grid-cols-2">
          {draft.fields.map((field) => (
            <label key={field.key} className={`font-semibold text-zinc-700 ${field.type === "textarea" ? "min-[430px]:col-span-2" : ""}`}>
              {field.label}{field.required && <span aria-hidden className="text-rose-600"> *</span>}
              <Control field={field} value={values[field.key]} onChange={(value) => setValues((all) => ({ ...all, [field.key]: value }))} />
              {field.hint && <span className="mt-0.5 block text-[10px] font-normal text-zinc-500">{field.hint}</span>}
            </label>
          ))}
        </div>
      ) : (
        <dl className="mt-2 divide-y divide-zinc-100">
          {draft.fields.map((field) => shown(field, values[field.key]) && <div key={field.key} className="flex justify-between gap-3 py-1.5"><dt className="text-zinc-500">{field.label}</dt><dd className="min-w-0 break-words text-right font-semibold text-zinc-900">{shown(field, values[field.key])}</dd></div>)}
        </dl>
      )}
      {problem && <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-rose-700">{problem}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={!!working} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-3 font-semibold text-white hover:bg-amber-700 disabled:opacity-60"><Check className="h-3.5 w-3.5" />{working === "confirm" ? "Saving" : "Confirm"}</button>
        {!editing && <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-3 font-semibold text-zinc-700 hover:bg-zinc-50"><Pencil className="h-3.5 w-3.5" />Edit</button>}
        <button type="button" disabled={!!working} onClick={() => void decide("cancel")} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-3 font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"><X className="h-3.5 w-3.5" />Cancel</button>
      </div>
    </form>
  );
}
