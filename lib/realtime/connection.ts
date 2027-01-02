import { withBranch } from "@/lib/organization/tab-branch";
import type { Topic } from "@/lib/realtime/topics";

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "offline";

export type LiveSignal = { type: "change"; topic: Topic } | { type: "resync" };

/** Send this when the visitor signs in or out: what they may hear is decided when the stream opens. */
export const LIVE_RESTART = "tableos-live-restart";

const MAX_BACKOFF_MS = 30_000;
const FALLBACK_POLL_MS = 15_000;
/** The server pings every 20 seconds, so silence this long means a dead socket. */
const SILENCE_MS = 45_000;
const HIDDEN_CLOSE_MS = 60_000;
const FAILURES_BEFORE_DISCONNECTED = 4;
/** When the server loses its feed, every screen hears it at the same moment. They return spread over this time. */
const LOST_SPREAD_MS = 3000;

/** One server-sent event stream shared by every subscriber in this browser tab. */
export function createLiveConnection(url: string, { closeWhenHidden = false } = {}) {
  const listeners = new Set<(signal: LiveSignal) => void>();
  const watchers = new Set<() => void>();
  let status: ConnectionStatus = "connecting";
  let source: EventSource | null = null;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let fallback: ReturnType<typeof setInterval> | undefined;
  let hidden: ReturnType<typeof setTimeout> | undefined;
  let shutdown: ReturnType<typeof setTimeout> | undefined;
  let started = false;

  const emit = (signal: LiveSignal) => listeners.forEach((listener) => listener(signal));
  const resync = () => emit({ type: "resync" });

  const setStatus = (next: ConnectionStatus) => {
    if (status === next) return;
    status = next;
    watchers.forEach((watcher) => watcher());
  };

  const close = () => {
    clearTimeout(retry);
    clearTimeout(watchdog);
    source?.close();
    source = null;
  };

  const fail = (spreadMs = 0) => {
    close();
    if (!navigator.onLine) return setStatus("offline");
    failures += 1;
    setStatus(failures < FAILURES_BEFORE_DISCONNECTED ? "reconnecting" : "disconnected");
    const delay = Math.min(1000 * 2 ** (failures - 1), MAX_BACKOFF_MS);
    retry = setTimeout(open, delay * (0.8 + Math.random() * 0.4) + Math.random() * spreadMs);
  };

  const alive = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => fail(), SILENCE_MS);
  };

  function open() {
    close();
    if (!navigator.onLine) return setStatus("offline");
    source = new EventSource(withBranch(url));
    alive();

    source.addEventListener("ready", () => {
      alive();
      failures = 0;
      setStatus("connected");
      resync();
    });
    source.addEventListener("ping", alive);
    source.addEventListener("change", (event) => {
      alive();
      emit({ type: "change", topic: (event as MessageEvent<Topic>).data });
    });
    // A planned end of stream: reconnect straight away without flagging a problem.
    source.addEventListener("bye", open);
    source.addEventListener("revoked", () => fail());
    source.addEventListener("lost", () => fail(LOST_SPREAD_MS));
    source.addEventListener("unavailable", () => fail(LOST_SPREAD_MS));
    source.onerror = () => fail();
  }

  const onOnline = () => {
    failures = 0;
    setStatus("reconnecting");
    open();
  };
  const onOffline = () => {
    close();
    setStatus("offline");
  };
  const onVisibility = () => {
    clearTimeout(hidden);
    if (document.visibilityState === "hidden") {
      if (closeWhenHidden) hidden = setTimeout(close, HIDDEN_CLOSE_MS);
      return;
    }
    if (status !== "connected" || !source) {
      failures = 0;
      open();
    }
    resync();
  };

  const start = () => {
    clearTimeout(shutdown);
    if (started) return;
    started = true;
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("tableos-live-sync", resync);
    window.addEventListener(LIVE_RESTART, open);
    document.addEventListener("visibilitychange", onVisibility);
    fallback = setInterval(() => {
      if (status !== "connected" && document.visibilityState === "visible") resync();
    }, FALLBACK_POLL_MS);
    open();
  };

  // Delayed so a page navigation keeps the same stream.
  const stopWhenUnused = () => {
    if (listeners.size || watchers.size) return;
    shutdown = setTimeout(() => {
      started = false;
      close();
      clearInterval(fallback);
      clearTimeout(hidden);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("tableos-live-sync", resync);
      window.removeEventListener(LIVE_RESTART, open);
      document.removeEventListener("visibilitychange", onVisibility);
      status = "connecting";
    }, 2000);
  };

  const add = <T>(set: Set<T>, item: T) => {
    set.add(item);
    start();
    return () => {
      set.delete(item);
      stopWhenUnused();
    };
  };

  return {
    subscribe: (listener: (signal: LiveSignal) => void) => add(listeners, listener),
    watchStatus: (watcher: () => void) => add(watchers, watcher),
    getStatus: () => status,
  };
}

export type LiveConnection = ReturnType<typeof createLiveConnection>;
