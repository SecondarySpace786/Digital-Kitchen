"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { call, messageOf } from "@/features/complaints/request";
import type { Answer, Draft } from "@/lib/ai/answer";
import type { Ask } from "@/lib/ai/ask";
import { readLines } from "@/lib/ai/lines";

/** One question with what came back for it. */
export interface Exchange { key: string; id?: string; question: string; at: string; answer?: Answer; draftText?: string; problem?: string; explains?: Ask }
type Line = { type: "text"; piece: string } | { type: "answer"; answer: Answer } | { type: "done"; conversationId?: string; messageId?: string } | { type: "error"; message: string };

const SILENCE_MS = 45_000;
const STOPPED = "Stopped. Try again when you are ready.";

/** The open conversation: asking, stopping, trying again and opening a saved one. Nothing is kept in the browser. */
export function useConversation(path: string) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const conversationId = useRef<string | null>(null);
  const running = useRef<AbortController | null>(null);

  const change = useCallback((key: string, next: Partial<Exchange>) => setExchanges((all) => all.map((e) => (e.key === key ? { ...e, ...next } : e))), []);
  const stop = useCallback(() => running.current?.abort(), []);
  useEffect(() => stop, [stop]);

  const run = async (exchange: Exchange, before: Exchange[]) => {
    if (running.current) return;
    const mine = (running.current = new AbortController());
    let silent = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waitAgain = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { silent = true; mine.abort(); }, SILENCE_MS);
    };
    setExchanges([...before, { ...exchange, answer: undefined, problem: undefined, draftText: undefined }]);
    setBusy(true);
    waitAgain();
    const previous = exchange.explains ?? before.findLast((e) => e.answer?.ask)?.answer?.ask ?? null;
    let text = "", finished = false;
    try {
      const response = await fetch("/api/ai-assistant", {
        method: "POST", cache: "no-store", signal: mine.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: exchange.question, previous, conversationId: conversationId.current, replaces: exchange.id, path, explain: !!exchange.explains }),
      });
      if (!response.ok || !response.body) throw new Error(response.status === 401 ? "Your session has ended. Sign in again to continue." : (await response.json().catch(() => null))?.error?.message);
      await readLines<Line>(response.body, (line) => {
        if (mine.signal.aborted) return;
        waitAgain();
        if (line.type === "text") change(exchange.key, { draftText: (text += line.piece) });
        else if (line.type === "answer") { finished = true; change(exchange.key, { answer: line.answer, draftText: undefined, at: new Date().toISOString() }); }
        else if (line.type === "error") { finished = true; change(exchange.key, { problem: line.message, draftText: undefined }); }
        else if (line.conversationId) { conversationId.current = line.conversationId; change(exchange.key, { id: line.messageId }); }
      });
      if (!finished) throw new Error("The connection was interrupted before the answer was complete. Try again.");
    } catch (error) {
      if (!finished) change(exchange.key, { draftText: undefined, problem: silent ? "The answer took too long. Try again." : mine.signal.aborted ? STOPPED : error instanceof TypeError ? "The server could not be reached. Check your connection and try again." : messageOf(error) || "That did not work. Try again." });
    } finally {
      clearTimeout(timer);
      if (running.current === mine) { running.current = null; setBusy(false); }
    }
  };

  const reset = () => {
    running.current?.abort();
    running.current = null;
    conversationId.current = null;
    setBusy(false);
    setExchanges([]);
  };

  return {
    exchanges, busy, stop, reset,
    ask: (question: string, explains?: Ask) => {
      const text = question.trim();
      if (text) void run({ key: crypto.randomUUID(), question: text, at: new Date().toISOString(), explains }, exchanges);
    },
    /** Asks the same question again in its own place, so no copy appears. Later answers may depend on it and are kept as they are. */
    retry: (key: string) => {
      const at = exchanges.findIndex((e) => e.key === key);
      if (at === exchanges.length - 1 && at >= 0) void run(exchanges[at], exchanges.slice(0, at));
    },
    open: async (id: string) => {
      const saved = await call<{ messages: { id: string; question: string; at: string; answer: Answer }[] }>(`/api/ai-assistant/conversations/${encodeURIComponent(id)}`);
      reset();
      conversationId.current = id;
      setExchanges(saved.messages.map((m) => ({ key: m.id, ...m })));
    },
    forget: (id?: string) => { if (!id || conversationId.current === id) reset(); },
    setDraft: (key: string, draft: Draft) => setExchanges((all) => all.map((e) => (e.key === key && e.answer ? { ...e, answer: { ...e.answer, draft } } : e))),
  };
}
