"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (opts: Omit<ToastItem, "id">) => void;
}

const TOAST_DURATION_MS = 4500;

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLE: Record<
  ToastVariant,
  { icon: React.ComponentType<{ className?: string }>; iconClass: string; bar: string }
> = {
  success: { icon: CheckCircle2, iconClass: "text-emerald-500", bar: "bg-emerald-500" },
  error: { icon: XCircle, iconClass: "text-rose-500", bar: "bg-rose-500" },
  warning: { icon: AlertTriangle, iconClass: "text-orange-500", bar: "bg-orange-500" },
  info: { icon: Info, iconClass: "text-sky-500", bar: "bg-sky-500" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, variant }: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => dismiss(id), TOAST_DURATION_MS);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-4 sm:items-end"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLE[item.variant] ?? VARIANT_STYLE.info;
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              role={item.variant === "error" ? "alert" : "status"}
              className="pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-3.5 pr-3 shadow-xl animate-toast-in"
            >
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", style.iconClass)} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-900">{item.title}</p>
                {item.description && (
                  <p className="mt-0.5 text-[13px] leading-snug text-zinc-600">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <span
                aria-hidden="true"
                className={cn("absolute bottom-0 left-0 h-0.5 w-full origin-left opacity-60", style.bar)}
                style={{ animation: `toast-timer ${TOAST_DURATION_MS}ms linear both` }}
              />
            </div>
          );
        })}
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
