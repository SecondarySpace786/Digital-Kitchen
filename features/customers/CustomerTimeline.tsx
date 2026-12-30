"use client";

import React from "react";
import Link from "next/link";
import { Loading, Problem, StatePill, Tag, when } from "@/features/complaints/parts";
import { useFetched, type Wire } from "@/features/complaints/request";
import { complaintStatusLabel } from "@/lib/cx/complaints";
import { TOPICS } from "@/lib/realtime/topics";
import { formatCurrency } from "@/lib/utils";
import type { customerTimeline } from "@/services/cx/timeline.service";

type Timeline = Wire<Awaited<ReturnType<typeof customerTimeline>>>;

const KIND: Record<string, string> = { ORDER: "Order", REVIEW: "Review", COMPLAINT: "Complaint", RECOVERY: "Recovery", RETURNED: "Visit" };

/** Orders, reviews, complaints, recovery and return visits in one list. The server decides who sees what. */
export function CustomerTimeline({ customerId, currency }: { customerId: string; currency: string }) {
  const { data, error, refresh } = useFetched<Timeline>(`/api/cx/customers/${customerId}`, TOPICS.complaints);
  if (error && !data) return <Problem text={error} retry={refresh} />;
  if (!data) return <Loading />;
  const allergies = (data.preference?.allergies as string[] | undefined) ?? [];
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2"><span className="font-mono font-bold text-zinc-900">{data.customer.code}</span>{data.state && data.state !== "NORMAL" && <StatePill value={data.state} />}{allergies.length > 0 && <span className="font-semibold text-rose-700">Allergies: {allergies.join(", ")}</span>}</p>
      {data.openComplaints.map((c) => <Link key={c.id} href={`/dashboard/customers/complaints?open=${c.id}`} className="block rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 font-semibold text-amber-900 underline">{c.reference} · {c.title} · {complaintStatusLabel(c.status)}</Link>)}
      <p className="font-bold text-zinc-900">Timeline</p>
      {!data.events.length ? <p className="text-zinc-500">Nothing recorded yet.</p> : (
        <ol className="max-h-80 space-y-2.5 overflow-y-auto border-l-2 border-amber-200 pl-3">
          {data.events.map((e) => (
            <li key={`${e.kind}:${e.id}`}>
              <p className="flex flex-wrap items-center gap-1.5 text-zinc-900"><Tag>{KIND[e.kind] ?? e.kind}</Tag><span className="min-w-0 break-words font-semibold">{e.title}</span>{e.amount !== null && e.amount > 0 && <span className="text-zinc-600">{formatCurrency(e.amount, currency)}</span>}</p>
              <p className="break-words text-[11px] text-zinc-500">{when(e.at)}{e.detail && ` · ${e.detail.replaceAll("_", " ")}`}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
