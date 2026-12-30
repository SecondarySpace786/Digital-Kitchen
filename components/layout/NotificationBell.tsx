"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellRing,
  CheckCheck,
  CreditCard,
  HeartHandshake,
  MessageCircle,
  Utensils,
  Volume2,
  VolumeX,
} from "lucide-react";
import { exitMotion } from "@/components/motion/exitMotion";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { motionOn } from "@/components/motion/motionStore";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { playNotificationChime } from "@/lib/sound";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp-link";
import { cn } from "@/lib/utils";
import type { LiveNotificationItem } from "@/app/api/notifications/route";

const READ_STORAGE_KEY = "tableos_read_notifications_v1";
const MUTE_STORAGE_KEY = "tableos_mute_notifications_v1";

function loadStoredSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function swing(bell: Element | null) {
  bell?.classList.remove("motion-swing");
  requestAnimationFrame(() => bell?.classList.add("motion-swing"));
}

export function NotificationBell() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<string> | null>(null);

  const [open, setOpen] = useState(false);
  const bellRef = useRef<SVGSVGElement>(null);
  const [items, setItems] = useState<LiveNotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() =>
    loadStoredSet(READ_STORAGE_KEY)
  );
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  });

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications: LiveNotificationItem[];
      };
      const next = data.notifications ?? [];
      setItems(next);

      if (seenIdsRef.current === null) {
        seenIdsRef.current = new Set(next.map((n) => n.id));
        return;
      }

      const arrived = next.filter((n) => !seenIdsRef.current!.has(n.id));
      const brandNew = arrived.filter((n) => n.severity === "urgent");
      // One swing however many arrive together.
      if (arrived.length > 0 && motionOn("notifications")) swing(bellRef.current);
      seenIdsRef.current = new Set(next.map((n) => n.id));

      if (brandNew.length > 0 && !muted) {
        playNotificationChime("alert");
        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          window.Notification.permission === "granted"
        ) {
          const first = brandNew[0];
          new window.Notification(first.title, { body: first.message });
        }
      }
    } catch {
      // Ignore background sync errors
    }
  }, [muted]);

  useLiveData(TOPICS.notifications, fetchNotifications);

  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void fetchNotifications();
    }, 500);
    return () => clearTimeout(initialTimer);
  }, [fetchNotifications]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const persistReadIds = (nextSet: Set<string>) => {
    setReadIds(nextSet);
    try {
      window.localStorage.setItem(
        READ_STORAGE_KEY,
        JSON.stringify(Array.from(nextSet).slice(-100))
      );
    } catch {
      // Ignore storage quota errors
    }
  };

  /** Care alerts are stored on the server, so other devices see that they were read. */
  const tellServer = (ids: string[]) =>
    ids.filter((id) => id.startsWith("alert:")).forEach((id) => void fetch(`/api/cx/alerts/${id.slice(6)}`, { method: "POST" }).catch(() => {}));

  const markAllRead = () => {
    const next = new Set(readIds);
    tellServer(items.map((n) => n.id).filter((id) => !next.has(id)));
    items.forEach((n) => next.add(n.id));
    persistReadIds(next);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  };

  const enableBrowserNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (window.Notification.permission === "default") {
      await window.Notification.requestPermission();
    }
  };

  const unreadCount = items.filter((n) => !readIds.has(n.id)).length;

  return (
    <div ref={containerRef} className="sm:relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Live notifications"
        title="Live notifications"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
      >
        <Bell ref={bellRef} className="h-4 w-4" />
        {unreadCount > 0 && (
          <span key={unreadCount} className="motion-pop absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-xs">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div ref={exitMotion} className="absolute inset-x-3 top-full z-50 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl animate-pop-in sm:inset-x-auto sm:right-0 sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
            <div>
              <p className="text-xs font-bold text-zinc-900">
                Live Alerts ({unreadCount} unread)
              </p>
              <p className="text-[11px] text-zinc-500">
                Orders, waiter calls, payments &amp; guest care
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleMute}
                title={muted ? "Unmute sound alerts" : "Mute sound alerts"}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 cursor-pointer"
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-amber-600" />
                )}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  title="Mark all as read"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50 cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Read all
                </button>
              )}
            </div>
          </div>

          <AnimatedList className="motion-stagger max-h-80 divide-y divide-zinc-100 overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-zinc-500">
                No active alerts right now.
              </div>
            ) : (
              items.map((item) => {
                const isUnread = !readIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const next = new Set(readIds);
                      if (isUnread) tellServer([item.id]);
                      next.add(item.id);
                      persistReadIds(next);
                      setOpen(false);
                      router.push(item.href);
                    }}
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-50 cursor-pointer",
                      isUnread ? "bg-amber-50/40" : "bg-white"
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                        item.kind === "SERVICE_REQUEST"
                          ? "bg-rose-100 text-rose-600"
                          : item.kind === "PAYMENT"
                          ? "bg-emerald-100 text-emerald-600"
                          : "bg-amber-100 text-amber-700"
                      )}
                    >
                      {item.kind === "SERVICE_REQUEST" ? (
                        <BellRing className="h-3.5 w-3.5" />
                      ) : item.kind === "CUSTOMER_CARE" ? (
                        <HeartHandshake className="h-3.5 w-3.5" />
                      ) : item.kind === "PAYMENT" ? (
                        <CreditCard className="h-3.5 w-3.5" />
                      ) : (
                        <Utensils className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-zinc-900">
                          {item.title}
                        </p>
                        {isUnread && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-600 line-clamp-2">
                        {item.message}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-[10px] text-zinc-400">
                          <TimeAgo date={item.createdAt} />
                        </p>
                        {item.kind !== "CUSTOMER_CARE" && <a
                          href={buildWhatsAppShareUrl(
                            `[${item.title}] ${item.message}`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Forward alert to WhatsApp"
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3 w-3" />
                          WhatsApp
                        </a>}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </AnimatedList>

          {typeof window !== "undefined" &&
            "Notification" in window &&
            window.Notification.permission === "default" && (
              <div className="border-t border-zinc-100 bg-zinc-50 px-4 py-2 text-center">
                <button
                  type="button"
                  onClick={() => void enableBrowserNotifications()}
                  className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
                >
                  Enable Desktop Push Alerts
                </button>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
