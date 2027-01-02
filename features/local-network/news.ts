"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newsBetween, type News } from "@/lib/local-hub/board";
import { useToast } from "@/components/ui/ToastProvider";
import { readStored, writeStored } from "@/features/pos/storage";
import { useHub } from "./hooks";

/** A sound needs a tap first in every browser, so it is switched on by the person and starts with that tap. */
function beep(context: AudioContext, pitch: number) {
  const tone = context.createOscillator();
  tone.frequency.value = pitch;
  tone.connect(context.destination);
  tone.start();
  tone.stop(context.currentTime + 0.25);
}

/** Tells a person once about each thing that concerns them, also about what happened while this device was away. */
export function useNews(kinds: News["kind"][]) {
  const { link } = useHub();
  const { toast } = useToast();
  const before = useRef<typeof link.board>(null);
  const told = useRef(new Set<string>());
  const audio = useRef<AudioContext | null>(null);
  const [sound, setSound] = useState(false);
  const wanted = kinds.join();
  const { board } = link;
  useEffect(() => {
    if (!board) return;
    const last = before.current;
    before.current = board;
    if (!last) return;
    const fresh = newsBetween(last, board).filter((n) => wanted.split(",").includes(n.kind) && !told.current.has(n.key));
    if (!fresh.length) return;
    for (const item of fresh) told.current.add(item.key);
    if (audio.current) beep(audio.current, fresh.some((n) => n.kind === "ready" || n.kind === "request") ? 660 : 880);
    if (fresh.length > 3) toast({ variant: "info", title: `${fresh.length} changes since this device was last connected` });
    else for (const item of fresh) toast({ variant: item.kind === "cancelled" ? "error" : "info", title: item.title, description: item.text });
  }, [board, wanted, toast]);
  const toggleSound = useCallback(() => {
    setSound((on) => {
      if (on) { void audio.current?.close(); audio.current = null; } else audio.current = new AudioContext();
      return !on;
    });
  }, []);
  return { sound, toggleSound };
}

const SEEN = "local-seen";
/** "I saw it" belongs to this device only. It changes nothing for anybody else. */
export function useSeen() {
  const [seen, setSeen] = useState<string[]>(() => readStored(SEEN, []));
  const markSeen = (key: string) => setSeen((current) => { const next = [...current.filter((k) => k !== key), key].slice(-200); writeStored(SEEN, next); return next; });
  return { seen: new Set(seen), markSeen };
}
