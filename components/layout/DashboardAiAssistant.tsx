"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bot, Send, Sparkles, X } from "lucide-react";

interface AssistantMetric {
  label: string;
  value: string;
}

interface AssistantDetail {
  title: string;
  badge: string;
  subtitle: string;
}

interface AssistantMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  metrics?: AssistantMetric[];
  details?: AssistantDetail[];
  qrDataUrl?: string;
  qrLink?: string;
  qrLabel?: string;
  action?: { label: string; href: string };
}

const QUICK_QUESTIONS = [
  "Today's sales",
  "Pending orders",
  "Team & roles",
  "Tables & QR",
  "Top dishes",
  "Customers & visits",
];

const WELCOME_MESSAGE: AssistantMessage = {
  id: "welcome",
  sender: "bot",
  text: "Assalam-o-Alaikum! I am your digital assistant. Tell me, how can I help you today?",
};

export function DashboardAiAssistant({
  restaurantName,
}: {
  restaurantName: string | null;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(true);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([WELCOME_MESSAGE]);

  const scrollRef = useRef<HTMLDivElement>(null);

  const closeChat = () => {
    setOpen(false);
    setMessages([WELCOME_MESSAGE]);
    setInput("");
  };

  useEffect(() => {
    let active = true;
    fetch("/api/restaurant/ai-settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.aiAssistantEnabled === "boolean") {
          setEnabled(data.aiAssistantEnabled);
        }
      })
      .catch(() => {});

    const onSettingsChanged = (e: Event) => {
      const custom = e as CustomEvent<{ aiAssistantEnabled?: boolean }>;
      if (typeof custom.detail?.aiAssistantEnabled === "boolean") {
        setEnabled(custom.detail.aiAssistantEnabled);
        if (!custom.detail.aiAssistantEnabled) closeChat();
      }
    };

    window.addEventListener("tableos-ai-settings-changed", onSettingsChanged);
    return () => {
      active = false;
      window.removeEventListener(
        "tableos-ai-settings-changed",
        onSettingsChanged
      );
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeChat();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!enabled) return null;

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: "user", text: question },
    ]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            sender: "bot",
            text:
              data?.error?.message ??
              "Unable to load workspace data right now. Please try again.",
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: data.reply,
          metrics: data.metrics,
          details: data.details,
          qrDataUrl: data.qrDataUrl,
          qrLink: data.qrLink,
          qrLabel: data.qrLabel,
          action: data.action,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: "Network error — could not connect to the server.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Dashboard AI Assistant"
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-zinc-800 lg:right-5 lg:bottom-5"
      >
        <Sparkles className="h-4 w-4" />
        AI Assistant
      </button>

      {open && (
        <div
          onClick={closeChat}
          className="fixed inset-0 z-50 flex items-end justify-end bg-zinc-950/45 p-3 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[64vh] max-h-[500px] sm:h-[480px] w-full max-w-md flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-zinc-200 bg-canvas shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-zinc-900">
                    TableOS AI Assistant
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {restaurantName ?? "Smart Restaurant OS"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeChat}
                aria-label="Close AI Assistant"
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              className="flex-1 space-y-3 overflow-y-auto p-4"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.sender === "user"
                      ? "flex justify-end"
                      : "flex flex-col items-start gap-2"
                  }
                >
                  <div
                    className={
                      msg.sender === "user"
                        ? "max-w-[82%] rounded-2xl rounded-br-sm bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white shadow-xs"
                        : "max-w-[90%] whitespace-pre-line rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-800 shadow-2xs"
                    }
                  >
                    {msg.text}
                  </div>

                  {msg.metrics && msg.metrics.length > 0 && (
                    <div className="grid w-full grid-cols-2 gap-2">
                      {msg.metrics.map((m) => (
                        <div
                          key={m.label}
                          className="rounded-xl border border-zinc-200 bg-white p-2.5 text-xs"
                        >
                          <p className="truncate text-[10px] font-medium text-zinc-500">
                            {m.label}
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-zinc-900">
                            {m.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.details && msg.details.length > 0 && (
                    <div className="w-full max-h-48 overflow-y-auto rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
                      {msg.details.map((d, idx) => (
                        <div
                          key={`${d.title}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-zinc-900">
                              {d.title}
                            </p>
                            <p className="truncate text-[10px] text-zinc-500">
                              {d.subtitle}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            {d.badge}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.qrDataUrl && (
                    <div className="flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={msg.qrDataUrl}
                        alt={msg.qrLabel || "QR Code"}
                        className="h-20 w-20 shrink-0 rounded-lg border border-zinc-200 bg-white p-1"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5 text-[11px]">
                        <p className="font-bold text-zinc-900">
                          {msg.qrLabel || "Direct QR Code"}
                        </p>
                        {msg.qrLink && (
                          <p className="truncate font-mono text-[10px] text-zinc-500">
                            {msg.qrLink}
                          </p>
                        )}
                        {msg.qrLink && (
                          <div className="flex flex-wrap gap-1.5">
                            <a
                              href={msg.qrLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center rounded-lg bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-white hover:bg-zinc-800"
                            >
                              Open Link
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(msg.qrLink!);
                              }}
                              className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                            >
                              Copy Link
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.action && (
                    <button
                      type="button"
                      onClick={() => {
                        closeChat();
                        router.push(msg.action!.href);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
                    >
                      {msg.action.label}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
              {loading && (
                <p className="text-[11px] font-medium text-zinc-500">
                  Checking live restaurant data...
                </p>
              )}
            </div>

            {/* Quick Prompts */}
            <div className="flex gap-1.5 overflow-x-auto border-t border-zinc-200 bg-white px-3 py-2">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendQuestion(q)}
                  className="shrink-0 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:border-amber-300 hover:bg-amber-50 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuestion(input);
              }}
              className="flex items-center gap-2 border-t border-zinc-200 bg-white p-3"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask or search: ORD-..., name, phone, email, sales..."
                className="h-10 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={loading}
                aria-label="Send question"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
