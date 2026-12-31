"use client";

import React, { useState } from "react";
import { Send } from "lucide-react";
import { FIELD, Problem, when } from "@/features/complaints/parts";
import { call, useFetched } from "@/features/complaints/request";
import { useAction } from "@/features/loyalty/shared";
import type { Topic } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";

interface Message { id: string; senderType: string; senderName: string; message: string; createdAt: string }
const TOPIC: Topic[] = ["DeliveryMessage"];

/** The conversation of one delivery. */
export function Chat({ url, me, placeholder = "Write a message", label = "Messages", send = "Send" }: { url: string; me: string; placeholder?: string; label?: string; send?: string }) {
  const { data, error, refresh } = useFetched<{ messages: Message[] }>(url, TOPIC);
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
      {error && <Problem text={error} retry={refresh} />}
      <ul aria-label={label} aria-live="polite" className="max-h-60 space-y-1.5 overflow-y-auto">{data?.messages.map((m) => <li key={m.id} className={cn("w-fit max-w-[85%] rounded-xl px-3 py-2 break-words", m.senderType === me ? "ms-auto bg-zinc-900 text-white" : "bg-white text-zinc-800")}><span className="block text-[10px] opacity-70">{m.senderName} · {when(m.createdAt).split(", ").at(-1)}</span>{m.message}</li>)}</ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void run(async () => { await call(url, "POST", { message: text }); setText(""); await refresh(); }); }}><input aria-label={placeholder} placeholder={placeholder} value={text} maxLength={400} onChange={(e) => setText(e.target.value)} className={FIELD} /><button type="submit" disabled={busy || !text.trim()} aria-label={send} className="flex h-10 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-zinc-900 text-white disabled:opacity-40"><Send className="h-4 w-4 rtl:-scale-x-100" /></button></form>
    </div>
  );
}
