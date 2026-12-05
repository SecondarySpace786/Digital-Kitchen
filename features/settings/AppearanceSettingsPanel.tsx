"use client";

import React from "react";
import { CheckCircle2, Monitor, Moon, Palette, Sun } from "lucide-react";
import {
  useTheme,
  type ThemePreference,
} from "@/components/providers/ThemeProvider";
import { cn } from "@/lib/utils";

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  previewBg: string;
  previewCard: string;
  previewText: string;
}> = [
  {
    id: "light",
    title: "Light Mode",
    description: "Warm ivory canvas with crisp daytime contrast.",
    icon: Sun,
    previewBg: "bg-[#f8f7f4] border-zinc-200",
    previewCard: "bg-white border-zinc-200",
    previewText: "bg-zinc-800",
  },
  {
    id: "dark",
    title: "Dark Mode",
    description: "Low-glare charcoal theme ideal for evening shifts & KDS.",
    icon: Moon,
    previewBg: "bg-zinc-950 border-zinc-800",
    previewCard: "bg-zinc-900 border-zinc-700",
    previewText: "bg-zinc-200",
  },
  {
    id: "system",
    title: "System Auto",
    description: "Automatically follows your device OS appearance.",
    icon: Monitor,
    previewBg: "bg-gradient-to-r from-[#f8f7f4] to-zinc-950 border-zinc-300",
    previewCard: "bg-white/80 border-zinc-300",
    previewText: "bg-amber-500",
  },
];

export function AppearanceSettingsPanel() {
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
            <Palette className="h-4.5 w-4.5 text-amber-600" />
            Appearance &amp; Dark Mode
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Customize your workspace theme. Your preference is saved locally and
            applies instantly across Dashboard, Kitchen Display, Floor Map, and
            Guest screens.
          </p>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 transition-colors cursor-pointer"
        >
          {resolvedTheme === "dark" ? (
            <>
              <Sun className="h-3.5 w-3.5 text-amber-500" />
              Switch to Light
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 text-zinc-700" />
              Switch to Dark
            </>
          )}
        </button>
      </div>

      {/* Theme Mode Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {THEME_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTheme(opt.id)}
              className={cn(
                "flex flex-col justify-between rounded-2xl border p-4 text-left transition-all cursor-pointer",
                active
                  ? "border-amber-600 ring-2 ring-amber-500/20 bg-amber-50/40"
                  : "border-zinc-200 bg-white hover:border-zinc-300"
              )}
            >
              <div>
                {/* Mini Theme Preview */}
                <div
                  className={cn(
                    "mb-3 h-16 w-full rounded-xl border p-2.5 flex flex-col justify-between",
                    opt.previewBg
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="h-2 w-8 rounded-full bg-amber-500" />
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  </div>
                  <div
                    className={cn(
                      "h-6 w-full rounded-lg border px-2 flex items-center gap-1.5",
                      opt.previewCard
                    )}
                  >
                    <span className={cn("h-1.5 w-10 rounded-full", opt.previewText)} />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-900">
                    <Icon className="h-3.5 w-3.5 text-amber-600" />
                    {opt.title}
                  </span>
                  {active && (
                    <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
                  {opt.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Status Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-100 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600">
        <span>
          Active Theme:{" "}
          <strong className="text-zinc-900 uppercase">{theme}</strong>{" "}
          {theme === "system" ? `(currently ${resolvedTheme})` : ""}
        </span>
        <span className="text-[11px] text-zinc-500">
          Tip: You can also toggle Dark Mode anytime from the top header.
        </span>
      </div>
    </div>
  );
}
