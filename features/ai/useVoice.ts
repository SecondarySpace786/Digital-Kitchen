"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: ((event: { error: string }) => void) | null;
  start: () => void; stop: () => void; abort: () => void;
}
type VoiceWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export const VOICE_LANGUAGES = [["en-US", "English"], ["ur-PK", "اردو"]] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number][0];

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The browser blocked the microphone. Allow it in the address bar, or type your question.",
  "service-not-allowed": "This browser does not allow speech input here. Type your question.",
  "audio-capture": "No microphone was found. Type your question.",
  "no-speech": "Nothing was heard. Try again closer to the microphone.",
  network: "The speech service could not be reached. Type your question.",
  "language-not-supported": "This browser cannot listen in that language. Choose the other one or type.",
};

/** Listening and reading aloud with what the browser offers. Both start only from a button and end when the chat closes. */
export function useVoice(onWords: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const spoken = useRef<string | null>(null);

  const quiet = useCallback(() => {
    spoken.current = null;
    setSpeaking(null);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);
  const silence = useCallback(() => {
    recognition.current?.abort();
    recognition.current = null;
    setListening(false);
    quiet();
  }, [quiet]);
  useEffect(() => silence, [silence]);

  const listen = (language: VoiceLanguage) => {
    const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as VoiceWindow;
    const Engine = SpeechRecognition ?? webkitSpeechRecognition;
    quiet();
    if (!Engine) return setProblem("This browser cannot turn speech into text. Chrome, Edge and Safari can. Typing always works.");
    const engine = new Engine();
    engine.lang = language;
    engine.interimResults = true;
    engine.continuous = false;
    engine.onresult = (event) => onWords(Array.from(event.results, (r) => r[0].transcript).join(" ").trim());
    engine.onerror = ({ error }) => { if (error !== "aborted") setProblem(PROBLEMS[error] ?? "Speech input stopped. Try again or type."); };
    engine.onend = () => { if (recognition.current === engine) { recognition.current = null; setListening(false); } };
    recognition.current = engine;
    setProblem(null);
    setListening(true);
    try { engine.start(); } catch { recognition.current = null; setListening(false); setProblem("The microphone is already in use. Try again."); }
  };

  const speak = (key: string, text: string, urdu: boolean) => {
    if (!("speechSynthesis" in window)) return setProblem("This browser cannot read aloud.");
    quiet();
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(urdu ? "ur" : "en"));
    if (urdu && !voice) return setProblem("This device has no Urdu voice. Add one in its speech settings to hear Urdu answers.");
    const words = new SpeechSynthesisUtterance(text);
    words.lang = urdu ? "ur-PK" : "en-US";
    if (voice) words.voice = voice;
    words.onend = words.onerror = () => { if (spoken.current === key) { spoken.current = null; setSpeaking(null); } };
    spoken.current = key;
    setProblem(null);
    setSpeaking(key);
    window.speechSynthesis.speak(words);
  };

  return { listening, speaking, problem, listen, stopListening: () => recognition.current?.stop(), speak, quiet, silence, clearProblem: () => setProblem(null) };
}
