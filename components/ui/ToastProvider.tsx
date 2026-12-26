"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import { exitMotion } from "@/components/motion/exitMotion";
import { markActionDone, trackActions } from "@/components/motion/saveFeedback";
import { cn } from "@/lib/utils";

type ToastVariant = "success" | "warning" | "error" | "info";

const LIFETIME_MS = 4500;

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (opts: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(trackActions, []);

  const toast = useCallback(
    ({ title, description, variant }: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (variant === "success") markActionDone();
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => dismiss(id), LIFETIME_MS);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            ref={exitMotion}
            className={cn(
              "motion-toast pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl border bg-white p-4 shadow-lg",
              item.variant === "success" && "border-emerald-200",
              item.variant === "warning" && "border-amber-200",
              item.variant === "error" && "motion-shake border-rose-200",
              item.variant === "info" && "border-zinc-200"
            )}
          >
            {item.variant === "success" && (
              <CheckCircle2 className="motion-pop h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            {item.variant === "warning" && (
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            {item.variant === "error" && (
              <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            {item.variant === "info" && (
              <Info className="h-5 w-5 text-sky-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-zinc-900">{item.title}</p>
              {item.description && (
                <p className="mt-0.5 text-xs text-zinc-600">{item.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <span
              aria-hidden
              className={cn(
                "motion-countdown absolute inset-x-0 bottom-0 h-0.5 opacity-60",
                item.variant === "success" && "bg-emerald-500",
                item.variant === "warning" && "bg-amber-500",
                item.variant === "error" && "bg-rose-500",
                item.variant === "info" && "bg-sky-500"
              )}
              style={{ animationDuration: `${LIFETIME_MS}ms` }}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
