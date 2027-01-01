"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowDown, Bot, Check, Copy, History, Maximize2, Mic, MicOff, Minimize2, Minus, Plus, RotateCcw, Send, Sparkles, Square, Volume2, VolumeX, X } from "lucide-react";
import { AiAssistantLauncher } from "@/components/layout/AiAssistantLauncher";
import { exitMotion } from "@/components/motion/exitMotion";
import { useFetched } from "@/features/complaints/request";
import type { AccessSubject } from "@/lib/access";
import { detectLanguage, type Language } from "@/lib/ai/language";
import type { AiSettingsData } from "@/lib/ai/settings";
import { suggestionsFor } from "@/lib/ai/suggestions";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import { AnswerView, plainAnswer } from "./AnswerView";
import { HistoryPanel } from "./HistoryPanel";
import { useConversation, type Exchange } from "./useConversation";
import { useStickToEnd } from "./useStickToEnd";
import { useVoice, VOICE_LANGUAGES, type VoiceLanguage } from "./useVoice";

interface Setup { aiAssistantEnabled: boolean; voice: boolean; language: AiSettingsData["language"]; explains: boolean; keepsHistory: boolean }

const HEADER_BUTTON = "cursor-pointer rounded-xl p-2 text-zinc-500 hover:bg-zinc-100 sm:p-1.5";
const SMALL_BUTTON = "inline-flex min-h-6 cursor-pointer items-center gap-1 hover:text-zinc-700";
const VOICE_CHOICE = "tableos_ai_voice";
const whenOf = (at: string) => {
  const date = new Date(at);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(undefined, today ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" });
};
const isPhone = () => window.matchMedia("(max-width: 639px)").matches;

/** The floating assistant of the dashboard. */
export function AiAssistant({ restaurantName, viewer }: { restaurantName: string | null; viewer: AccessSubject }) {
  const { data: setup, refresh } = useFetched<Setup>("/api/restaurant/ai-settings", TOPICS.settings);
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    // Earlier versions kept conversations in the browser, where the next person to sign in could read them.
    try { localStorage.removeItem("tableos_ai_conversations_v1"); } catch { /* storage is switched off */ }
    const changed = () => void refresh();
    window.addEventListener("tableos-ai-settings-changed", changed);
    return () => window.removeEventListener("tableos-ai-settings-changed", changed);
  }, [refresh]);

  if (!setup?.aiAssistantEnabled) return null;
  return (
    <>
      {!open && <AiAssistantLauncher onOpen={() => { setOpen(true); setOpened(true); }} />}
      {opened && <Chat open={open} setup={setup} viewer={viewer} restaurantName={restaurantName} onHide={() => { setOpen(false); requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-ai-launcher]")?.focus({ preventScroll: true })); }} />}
    </>
  );
}

/** Stays mounted while it is minimised, so an answer that is being written can finish. */
function Chat({ open, setup, viewer, restaurantName, onHide }: { open: boolean; setup: Setup; viewer: AccessSubject; restaurantName: string | null; onHide: () => void }) {
  const pathname = usePathname();
  const chat = useConversation(pathname);
  const [input, setInput] = useState("");
  const [large, setLarge] = useState(false);
  const [history, setHistory] = useState(false);
  const [voiceNote, setVoiceNote] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguage>("en-US");
  const typed = useRef("");
  const box = useRef<HTMLTextAreaElement>(null);
  const voice = useVoice((words) => setInput([typed.current, words].filter(Boolean).join(" ")));
  const { ref: list, away, toEnd, onScroll } = useStickToEnd(open && !history, chat.exchanges);
  const keyboardHeight = useVisibleHeight(open);

  const last = chat.exchanges.at(-1);
  const language: Language = setup.language !== "auto" ? setup.language : last ? last.answer?.language ?? detectLanguage(last.question) : "en";
  const suggestions = useMemo(() => suggestionsFor(pathname, viewer, language), [pathname, viewer, language]);

  const hide = () => { voice.silence(); onHide(); };
  const close = () => { chat.stop(); hide(); };
  const leave = () => { if (isPhone()) hide(); };
  const startNew = () => { voice.silence(); chat.reset(); setInput(""); setHistory(false); box.current?.focus(); };

  useEffect(() => { if (open) box.current?.focus({ preventScroll: true }); }, [open]);

  const send = (question: string) => {
    if (chat.busy || !question.trim()) return;
    voice.silence();
    setHistory(false);
    setInput("");
    toEnd();
    chat.ask(question);
  };

  const listen = () => {
    typed.current = input.trim();
    setVoiceNote(false);
    try { localStorage.setItem(VOICE_CHOICE, voiceLanguage); } catch { /* storage is switched off */ }
    voice.listen(voiceLanguage);
  };
  const toggleVoice = () => {
    if (voice.listening) return voice.stopListening();
    let chosen: string | null = null;
    try { chosen = localStorage.getItem(VOICE_CHOICE); } catch { /* storage is switched off */ }
    if (!chosen) return setVoiceNote(true);
    typed.current = input.trim();
    setVoiceLanguage(chosen as VoiceLanguage);
    voice.listen(chosen as VoiceLanguage);
  };

  if (!open) return null;
  return (
    <section
      ref={exitMotion} role="dialog" aria-label="TableOS AI Assistant" style={{ "--visible": keyboardHeight } as React.CSSProperties}
      onKeyDown={(event) => { if (event.key === "Escape") close(); }}
      className={cn(
        "motion-enter fixed z-50 flex flex-col overflow-hidden border border-zinc-200 bg-[#f8f7f4] shadow-2xl",
        "inset-x-0 top-0 h-[var(--visible,100dvh)] pt-[env(safe-area-inset-top)] sm:top-auto sm:left-auto sm:pt-0 sm:rounded-3xl",
        large ? "sm:inset-5 sm:h-auto sm:w-auto" : "sm:right-5 sm:bottom-5 sm:h-[min(620px,calc(100dvh-2.5rem))] sm:w-[30rem]"
      )}
    >
      <header className="flex items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400"><Bot className="h-5 w-5" /></div>
          <div className="min-w-0"><p className="truncate text-sm font-bold text-zinc-900">TableOS AI Assistant</p><p className="truncate text-[11px] text-zinc-500">{restaurantName ?? "Smart Restaurant OS"} · EN / UR / Roman</p></div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => send({ en: "Daily briefing", roman: "Aaj ka khulasa", ur: "آج کا خلاصہ" }[language])} disabled={chat.busy} title="Daily Business Briefing" aria-label="Daily briefing" className="mr-0.5 inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2 text-[10px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-60"><Sparkles className="h-3 w-3" /><span className="hidden sm:inline">Briefing</span></button>
          {setup.keepsHistory && <button type="button" onClick={() => setHistory((v) => !v)} aria-pressed={history} title="Conversation History" aria-label="Conversation History" className={cn(HEADER_BUTTON, history && "bg-zinc-100 text-zinc-900")}><History className="h-4 w-4" /></button>}
          <button type="button" onClick={startNew} title="New conversation" aria-label="New conversation" className={HEADER_BUTTON}><Plus className="h-4 w-4" /></button>
          <button type="button" onClick={() => setLarge((v) => !v)} title={large ? "Compact view" : "Full screen"} aria-label={large ? "Compact view" : "Full screen"} className={cn(HEADER_BUTTON, "hidden sm:inline-flex")}>{large ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
          <button type="button" onClick={hide} title="Minimise" aria-label="Minimise" className={HEADER_BUTTON}><Minus className="h-4 w-4" /></button>
          <button type="button" onClick={close} title="Close" aria-label="Close AI Assistant" className={HEADER_BUTTON}><X className="h-4 w-4" /></button>
        </div>
      </header>

      {history ? <HistoryPanel onOpen={async (id) => { voice.silence(); await chat.open(id); setHistory(false); toEnd(); }} onDeleted={chat.forget} /> : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={list} onScroll={onScroll} role="log" aria-live="polite" aria-busy={chat.busy} tabIndex={0} className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 outline-none [scrollbar-width:thin]">
            <div className={cn("space-y-4", large && "mx-auto max-w-3xl")}>
              {!chat.exchanges.length && <p className="max-w-[92%] rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-800 shadow-2xs">Assalam-o-Alaikum! Ask about your restaurant in English, Urdu or Roman Urdu, for example &quot;Aaj kitni sale hui?&quot;. I answer from your own records and show where each figure comes from.</p>}
              {chat.exchanges.map((exchange) => (
                <Turn key={exchange.key} exchange={exchange} isLast={exchange === last} busy={chat.busy} voice={setup.voice ? voice : null} onRetry={() => chat.retry(exchange.key)} onNavigate={leave} onDraft={(draft) => chat.setDraft(exchange.key, draft)} onExplain={setup.explains && exchange.answer?.ask && exchange.answer.cards?.length && exchange.answer.origin === "records" ? () => { toEnd(); chat.ask({ en: "Explain this answer", roman: "Is jawab ki wazahat karo", ur: "اس جواب کی وضاحت کریں" }[exchange.answer!.language], exchange.answer!.ask); } : undefined} />
              ))}
            </div>
          </div>
          {away && <button type="button" onClick={toEnd} className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-700 shadow-lg hover:bg-zinc-50"><ArrowDown className="h-3 w-3" />Latest</button>}
        </div>
      )}

      {!!suggestions.length && !history && (
        <div dir={language === "ur" ? "rtl" : "ltr"} className="flex gap-1.5 overflow-x-auto border-t border-zinc-200 bg-white px-3 py-2 [scrollbar-width:thin]">
          {suggestions.map((question) => <button key={question} type="button" disabled={chat.busy} onClick={() => send(question)} className="motion-button shrink-0 cursor-pointer rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:border-amber-300 hover:bg-amber-50 disabled:opacity-60 sm:py-1">{question}</button>)}
        </div>
      )}

      {(voice.listening || voice.problem || voiceNote) && (
        <div role="status" className="border-t border-zinc-200 bg-white px-3 pt-2.5 text-[11px] text-zinc-600">
          {voiceNote ? (
            <div className="space-y-2">
              <p>Your browser turns speech into text. Chrome, Edge and Safari may send the recording to their own speech service. TableOS does not store it. You can edit the text before you send it.</p>
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Language you speak" value={voiceLanguage} onChange={(e) => setVoiceLanguage(e.target.value as VoiceLanguage)} className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-base sm:text-xs">{VOICE_LANGUAGES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
                <button type="button" onClick={listen} className="h-9 cursor-pointer rounded-lg bg-amber-600 px-3 font-semibold text-white hover:bg-amber-700">Start listening</button>
                <button type="button" onClick={() => setVoiceNote(false)} className="h-9 cursor-pointer rounded-lg border border-zinc-200 px-3 font-semibold text-zinc-700 hover:bg-zinc-50">Not now</button>
              </div>
            </div>
          ) : voice.listening ? <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 font-semibold text-rose-600"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-rose-600 motion-reduce:animate-none" />Listening in {VOICE_LANGUAGES.find(([id]) => id === voiceLanguage)![1]}</span><button type="button" onClick={() => { voice.silence(); setVoiceNote(true); }} className="cursor-pointer font-semibold underline underline-offset-2">Change language</button></p>
            : <p role="alert" className="flex items-center justify-between gap-2 text-rose-700">{voice.problem}<button type="button" aria-label="Hide this message" onClick={voice.clearProblem} className="cursor-pointer p-1"><X className="h-3 w-3" /></button></p>}
        </div>
      )}

      <form onSubmit={(event) => { event.preventDefault(); send(input); }} className="flex items-end gap-2 border-t border-zinc-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
        {setup.voice && <button type="button" onClick={toggleVoice} aria-pressed={voice.listening} aria-label={voice.listening ? "Stop voice input" : "Start voice input"} title={voice.listening ? "Stop listening" : "Voice input"} className={cn("inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors", voice.listening ? "border-rose-300 bg-rose-50 text-rose-600" : "border-zinc-200 bg-zinc-50 text-zinc-500 hover:text-zinc-900")}>{voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</button>}
        <textarea
          ref={box} rows={1} dir="auto" maxLength={500} value={input} onChange={(event) => setInput(event.target.value)} aria-label="Your question" placeholder="Ask in English or Urdu..."
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(input); } }}
          className="field-sizing-content max-h-28 min-h-10 min-w-0 flex-1 resize-none rounded-xl border border-zinc-200 px-3 py-2 text-base outline-none focus:border-amber-500 sm:py-2.5 sm:text-xs"
        />
        {chat.busy
          ? <button type="button" onClick={chat.stop} aria-label="Stop generating" className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-zinc-900 text-white hover:bg-zinc-800"><Square className="h-3.5 w-3.5 fill-current" /></button>
          : <button type="submit" disabled={!input.trim()} aria-label="Send question" className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"><Send className="h-4 w-4" /></button>}
      </form>
    </section>
  );
}

function Turn({ exchange, isLast, busy, voice, onRetry, onNavigate, onDraft, onExplain }: { exchange: Exchange; isLast: boolean; busy: boolean; voice: ReturnType<typeof useVoice> | null; onRetry: () => void; onNavigate: () => void; onDraft: React.ComponentProps<typeof AnswerView>["onDraft"]; onExplain?: () => void }) {
  const { answer, draftText, problem, key } = exchange;
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const copy = async () => {
    const ok = await navigator.clipboard?.writeText(plainAnswer(answer!)).then(() => true, () => false);
    setCopied(ok ? "yes" : "no");
    setTimeout(() => setCopied(null), 1500);
  };
  const reading = voice?.speaking === key;
  const text = answer?.text ?? draftText;
  return (
    <div className="space-y-2">
      <div className="motion-enter flex justify-end"><p dir="auto" className="max-w-[82%] rounded-2xl rounded-br-sm bg-zinc-900 px-3.5 py-2 text-xs font-medium break-words whitespace-pre-wrap text-white shadow-xs">{exchange.question}</p></div>
      {text ? (
        <div className="motion-enter flex flex-col items-start gap-2">
          <div dir="auto" className="max-w-[92%] rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium break-words whitespace-pre-line text-zinc-800 shadow-2xs rtl:leading-6">{text}</div>
          {answer && <AnswerView answer={answer} onNavigate={onNavigate} onDraft={onDraft} />}
          {answer && (
            <div className="flex flex-wrap items-center gap-x-3 text-[10px] text-zinc-500">
              <time dateTime={exchange.at}>{whenOf(exchange.at)}</time>
              <button type="button" onClick={() => void copy()} className={SMALL_BUTTON}>{copied === "yes" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}{copied === "yes" ? "Copied" : copied === "no" ? "Copying is blocked" : "Copy"}</button>
              {isLast && !answer.draft && <button type="button" disabled={busy} onClick={onRetry} className={SMALL_BUTTON}><RotateCcw className="h-3 w-3" />Regenerate</button>}
              {voice && <button type="button" onClick={() => (reading ? voice.quiet() : voice.speak(key, answer.text, answer.language === "ur"))} className={SMALL_BUTTON}>{reading ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}{reading ? "Stop reading" : "Read aloud"}</button>}
              {onExplain && <button type="button" disabled={busy} onClick={onExplain} title="Sends these totals to Google Gemini, without names" className={SMALL_BUTTON}><Sparkles className="h-3 w-3" />Explain with Gemini</button>}
            </div>
          )}
        </div>
      ) : problem ? (
        <div role="alert" className="max-w-[92%] rounded-2xl rounded-bl-sm border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">{problem}{isLast && <button type="button" disabled={busy} onClick={onRetry} className="mt-1.5 flex cursor-pointer items-center gap-1 font-bold underline underline-offset-2"><RotateCcw className="h-3 w-3" />Try again</button>}</div>
      ) : (
        <p className="motion-enter flex items-center gap-2 text-[11px] font-medium text-zinc-500"><span className="motion-dots text-amber-600" aria-hidden><i /><i /><i /></span>{exchange.explains ? "Asking Google Gemini..." : "Checking live restaurant data..."}</p>
      )}
    </div>
  );
}

/** The height left above an on-screen keyboard, which a phone does not take out of the page height itself. */
function useVisibleHeight(active: boolean) {
  const [height, setHeight] = useState<string | undefined>();
  useEffect(() => {
    const view = window.visualViewport;
    if (!active || !view) return;
    const measure = () => setHeight(`${view.height}px`);
    measure();
    view.addEventListener("resize", measure);
    return () => view.removeEventListener("resize", measure);
  }, [active]);
  return height;
}
