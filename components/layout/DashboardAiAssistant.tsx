"use client";

import { exitMotion } from "@/components/motion/exitMotion";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  History,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { AiAssistantLauncher } from "@/components/layout/AiAssistantLauncher";
import { getSuggestedQuestionsForPath } from "@/lib/ai/assistant-core";
import { cn } from "@/lib/utils";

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

interface SavedConversation {
  id: string;
  title: string;
  updatedAt: string;
  messages: AssistantMessage[];
}

const HISTORY_KEY = "tableos_ai_conversations_v1";
const MAX_CONVERSATIONS = 20;

const WELCOME_MESSAGE: AssistantMessage = {
  id: "welcome",
  sender: "bot",
  text: "Assalam-o-Alaikum! I am your TableOS AI Assistant. Ask in English, Urdu, or Roman Urdu — e.g. \"Aaj kitni sale hui?\" or tap Briefing.",
};

function loadSavedConversations(): SavedConversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as SavedConversation[]).slice(0, MAX_CONVERSATIONS) : [];
  } catch {
    return [];
  }
}

export function DashboardAiAssistant({
  restaurantName,
}: {
  restaurantName: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(true);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [conversations, setConversations] = useState<SavedConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([WELCOME_MESSAGE]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const quickQuestions = useMemo(
    () => getSuggestedQuestionsForPath(pathname),
    [pathname]
  );

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, historyQuery]);

  const persistConversation = (convId: string, nextMessages: AssistantMessage[]) => {
    const firstUser = nextMessages.find((m) => m.sender === "user");
    if (!firstUser) return;
    const title = firstUser.text.slice(0, 48);
    setConversations((prev) => {
      const rest = prev.filter((c) => c.id !== convId);
      const next: SavedConversation[] = [
        { id: convId, title, updatedAt: new Date().toISOString(), messages: nextMessages.slice(-40) },
        ...rest,
      ].slice(0, MAX_CONVERSATIONS);
      try {
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const stopGenerating = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const startNewChat = () => {
    stopGenerating();
    setActiveConvId(null);
    setMessages([WELCOME_MESSAGE]);
    setInput("");
    setShowHistory(false);
  };

  const closeChat = () => {
    stopGenerating();
    recognitionRef.current?.stop();
    setListening(false);
    setOpen(false);
    setShowHistory(false);
  };

  useEffect(() => {
    setConversations(loadSavedConversations());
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
      window.removeEventListener("tableos-ai-settings-changed", onSettingsChanged);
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

    const convId = activeConvId ?? `conv-${Date.now()}`;
    if (!activeConvId) setActiveConvId(convId);

    const userMsg: AssistantMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: question,
    };
    const nextWithUser = [...messages, userMsg];
    setMessages(nextWithUser);
    setInput("");
    setLoading(true);
    setShowHistory(false);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const isBriefing = /\b(daily\s*briefing|briefing|subah\s*ka\s*khulasa)\b/i.test(question);
      const res = isBriefing
        ? await fetch("/api/ai-assistant/briefing", { signal: controller.signal })
        : await fetch("/api/ai-assistant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question }),
            signal: controller.signal,
          });
      const data = await res.json();
      const botMsg: AssistantMessage = !res.ok
        ? {
            id: `b-${Date.now()}`,
            sender: "bot",
            text:
              data?.error?.message ??
              "Unable to load workspace data right now. Please try again.",
          }
        : {
            id: `b-${Date.now()}`,
            sender: "bot",
            text: data.reply,
            metrics: data.metrics,
            details: data.details,
            qrDataUrl: data.qrDataUrl,
            qrLink: data.qrLink,
            qrLabel: data.qrLabel,
            action: data.action,
          };

      const finalMsgs = [...nextWithUser, botMsg];
      setMessages(finalMsgs);
      persistConversation(convId, finalMsgs);
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: "Network error — could not connect to the server.",
        },
      ]);
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  };

  const regenerateLast = () => {
    const lastUser = [...messages].reverse().find((m) => m.sender === "user");
    if (lastUser) void sendQuestion(lastUser.text);
  };

  const copyMessage = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const deleteConversation = (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      try {
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    if (activeConvId === id) startNewChat();
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: "Voice input is not supported in this browser. Please type your question.",
        },
      ]);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <>
      {!open && <AiAssistantLauncher onOpen={() => setOpen(true)} />}

      {open && (
        <div
          onClick={closeChat}
          ref={exitMotion}
          className="motion-overlay fixed inset-0 z-50 flex items-end justify-end bg-zinc-950/45 p-3 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-zinc-200 bg-[#f8f7f4] shadow-2xl transition-all duration-200",
              expanded
                ? "h-[88vh] w-full max-w-3xl"
                : "h-[68vh] max-h-[540px] sm:h-[520px] w-full max-w-md"
            )}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-zinc-900">
                    TableOS AI Assistant
                  </p>
                  <p className="truncate text-[11px] text-zinc-500">
                    {restaurantName ?? "Smart Restaurant OS"} · EN / UR / Roman
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void sendQuestion("Daily briefing")}
                  title="Daily Business Briefing"
                  className="inline-flex h-8 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2 text-[10px] font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  <span className="hidden sm:inline">Briefing</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  title="Conversation History"
                  aria-label="Conversation History"
                  className={cn(
                    "rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer",
                    showHistory && "bg-zinc-100 text-zinc-900"
                  )}
                >
                  <History className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={startNewChat}
                  title="New conversation"
                  aria-label="New conversation"
                  className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? "Compact view" : "Expand view"}
                  aria-label={expanded ? "Compact view" : "Expand view"}
                  className="hidden sm:inline-flex rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
                >
                  {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={closeChat}
                  aria-label="Close AI Assistant"
                  className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* History Drawer */}
            {showHistory ? (
              <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Search saved conversations..."
                  className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500"
                />
                {filteredHistory.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    No saved conversations yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredHistory.map((conv) => (
                      <div
                        key={conv.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConvId(conv.id);
                            setMessages(conv.messages);
                            setShowHistory(false);
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="truncate font-semibold text-zinc-900">{conv.title}</p>
                          <p className="text-[10px] text-zinc-500">
                            {new Date(conv.updatedAt).toLocaleString()}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteConversation(conv.id)}
                          aria-label="Delete conversation"
                          className="rounded-lg p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Messages */
              <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={
                      msg.sender === "user"
                        ? "motion-enter flex justify-end"
                        : "motion-enter flex flex-col items-start gap-2"
                    }
                  >
                    <div
                      className={
                        msg.sender === "user"
                          ? "max-w-[82%] rounded-2xl rounded-br-sm bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white shadow-xs"
                          : "group relative max-w-[92%] whitespace-pre-line rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-800 shadow-2xs"
                      }
                    >
                      {msg.text}
                      {msg.sender === "bot" && msg.id !== "welcome" && (
                        <div className="mt-1.5 flex items-center gap-2 border-t border-zinc-100 pt-1 text-[10px] text-zinc-400">
                          <button
                            type="button"
                            onClick={() => copyMessage(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 hover:text-zinc-700 cursor-pointer"
                          >
                            {copiedId === msg.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                            {copiedId === msg.id ? "Copied" : "Copy"}
                          </button>
                          <button
                            type="button"
                            onClick={regenerateLast}
                            className="inline-flex items-center gap-1 hover:text-zinc-700 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </button>
                        </div>
                      )}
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
                                onClick={() => void navigator.clipboard.writeText(msg.qrLink!)}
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
                  <p className="motion-enter flex items-center gap-2 text-[11px] font-medium text-zinc-500">
                    <span className="motion-dots text-amber-600" aria-hidden>
                      <i />
                      <i />
                      <i />
                    </span>
                    Checking live restaurant data...
                  </p>
                )}
              </div>
            )}

            {/* Context-Aware Quick Prompts */}
            <div className="flex gap-1.5 overflow-x-auto border-t border-zinc-200 bg-white px-3 py-2">
              {quickQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendQuestion(q)}
                  className="motion-button shrink-0 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:border-amber-300 hover:bg-amber-50 cursor-pointer"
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
              <button
                type="button"
                onClick={toggleVoice}
                aria-label={listening ? "Stop voice input" : "Start voice input"}
                title={listening ? "Listening... tap to stop" : "Voice input"}
                className={cn(
                  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer",
                  listening
                    ? "border-rose-300 bg-rose-50 text-rose-600"
                    : "border-zinc-200 bg-zinc-50 text-zinc-500 hover:text-zinc-900"
                )}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask in English, Urdu, or Roman Urdu..."
                className="h-10 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
              {loading ? (
                <button
                  type="button"
                  onClick={stopGenerating}
                  aria-label="Stop generating"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  aria-label="Send question"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
