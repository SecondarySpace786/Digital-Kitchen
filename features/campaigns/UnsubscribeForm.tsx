"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { call, messageOf } from "@/features/complaints/request";

/** Asks first, because mail scanners open every link in a message. */
export function UnsubscribeForm({ token }: { token: string }) {
  const [state, setState] = useState<{ busy: boolean; done: { restaurant: string; channel: string } | null; error: string }>({ busy: false, done: null, error: "" });
  const leave = async () => {
    setState({ busy: true, done: null, error: "" });
    try {
      setState({ busy: false, error: "", done: await call(`/api/public/unsubscribe/${encodeURIComponent(decodeURIComponent(token))}`, "POST") });
    } catch (error) { setState({ busy: false, done: null, error: messageOf(error) }); }
  };
  return (
    <section className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm" aria-live="polite">
      {state.done ? <><h1 className="text-lg font-bold text-zinc-900">You are unsubscribed</h1><p className="mt-2 text-sm text-zinc-600">{state.done.restaurant} will not send you this any more: {state.done.channel.toLowerCase()}. Your points, rewards and receipts are not affected.</p></>
        : <><h1 className="text-lg font-bold text-zinc-900">Stop these messages?</h1><p className="mt-2 text-sm text-zinc-600">You keep your points and rewards, and still get receipts and updates about your orders.</p>{state.error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{state.error}</p>}<Button className="mt-5 w-full" isLoading={state.busy} onClick={() => void leave()}>Unsubscribe</Button></>}
    </section>
  );
}
