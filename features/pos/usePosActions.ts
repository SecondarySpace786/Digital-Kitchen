"use client";

import { useRef, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { RequestError, requestJson } from "@/features/staff/request";
import { readStored, writeStored } from "./storage";

/** The server answered and said no, or it never answered. */
export type Outcome<T> = { ok: true; reply: T } | { ok: false; unconfirmed: boolean };

/**
 * Sends POS actions one at a time. A sale keeps the same request id until the server
 * answers for it, even across a refresh, so retrying can never charge or cook twice.
 */
export function usePosActions(restaurantId: string, refresh: () => Promise<unknown>) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const running = useRef(false);
  const key = `pos-pending:${restaurantId}`;

  const send = async <T,>(body: Record<string, unknown>, success?: string): Promise<Outcome<T>> => {
    if (running.current) return { ok: false, unconfirmed: false };
    running.current = true;
    setBusy(true);
    try {
      const reply = await requestJson<T>("/api/pos", "POST", body);
      setUnconfirmed(false);
      if (success) toast({ variant: "success", title: success });
      // The till is free as soon as the server confirms; the lists catch up behind it.
      void refresh();
      return { ok: true, reply };
    } catch (failure) {
      // A server or gateway fault may arrive after the sale was saved, so it counts as unanswered.
      const lost = !(failure instanceof RequestError && failure.status < 500);
      setUnconfirmed(lost);
      toast({
        variant: "error",
        title: lost ? "Not confirmed: check the connection" : (failure as Error).message,
        description: lost ? "Try again. It will not be done twice." : undefined,
      });
      if (!lost) void refresh();
      return { ok: false, unconfirmed: lost };
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const submit = async (sale: Record<string, unknown>, success: string) => {
    const signature = JSON.stringify(sale);
    const pending = readStored<{ signature: string; id: string } | null>(key, null);
    const requestId = pending?.signature === signature ? pending.id : crypto.randomUUID();
    writeStored(key, { signature, id: requestId });
    const outcome = await send<{ orderIds: string[] }>({ action: "submit", requestId, ...sale }, success);
    // A refusal is final, so the next attempt is a new request. A lost reply keeps the id.
    if (outcome.ok || !outcome.unconfirmed) writeStored(key, null);
    return outcome;
  };

  return { busy, unconfirmed, send, submit };
}
