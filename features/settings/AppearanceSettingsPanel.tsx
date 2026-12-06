"use client";

import React from "react";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import {
  useTheme,
  type ThemePreference,
} from "@/components/providers/ThemeProvider";
import { COLOR_THEMES } from "@/config/themes";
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
    description: "Crisp daytime contrast across all screens.",
    icon: Sun,
    previewBg: "bg-[#f8f7f4] border-zinc-200",
    previewCard: "bg-white border-zinc-200",
    previewText: "bg-zinc-800",
  },
  {
    id: "dark",
    title: "Dark Mode",
    description: "Low-glare charcoal theme for evening shifts & KDS.",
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
  const {
    theme,
    resolvedTheme,
    colorTheme,
    setTheme,
    setColorTheme,
    toggleTheme,
  } = useTheme();

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
            <Palette className="h-4.5 w-4.5 text-amber-600" />
            Appearance &amp; Themes
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Customize the look and feel of your TableOS workspace. Changes apply
            immediately across every page without needing to save.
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

      {/* Six Curated Color Themes */}
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
          Workspace Color Theme (6 Curated Palettes)
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLOR_THEMES.map((t) => {
            const active = colorTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setColorTheme(t.id)}
                className={cn(
                  "group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all cursor-pointer",
                  active
                    ? "border-amber-600 ring-2 ring-amber-500/25 bg-amber-50/30"
                    : "border-zinc-200 bg-white hover:border-zinc-300 hover:shadow-2xs"
                )}
              >
                <div>
                  {/* Mini Combination Preview */}
                  <div
                    className="mb-3 h-16 w-full rounded-xl border p-2.5 flex flex-col justify-between transition-colors"
                    style={{
                      backgroundColor: t.swatches.background,
                      borderColor: t.swatches.border,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="h-2 w-10 rounded-full"
                        style={{ backgroundColor: t.swatches.primary }}
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: t.swatches.accent }}
                      />
                    </div>
                    <div
                      className="h-6 w-full rounded-lg border px-2 flex items-center justify-between"
                      style={{
                        backgroundColor: t.swatches.surface,
                        borderColor: t.swatches.border,
                      }}
                    >
                      <span
                        className="h-1.5 w-14 rounded-full opacity-75"
                        style={{ backgroundColor: t.swatches.text }}
                      />
                      <span
                        className="h-3 w-7 rounded-md"
                        style={{ backgroundColor: t.swatches.secondary }}
                      />
                    </div>
                  </div>

                  {/* Theme Name & Description */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-900">
                      {t.name}
                    </span>
                    {active && (
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-600 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500">
                    {t.description}
                  </p>
                </div>

                {/* Aligned Color Swatches */}
                <div className="mt-3 flex items-center gap-1.5 border-t border-zinc-100 pt-2.5">
                  {[
                    { label: "Bg", color: t.swatches.background },
                    { label: "Card", color: t.swatches.surface },
                    { label: "Primary", color: t.swatches.primary },
                    { label: "Accent", color: t.swatches.accent },
                  ].map((sw) => (
                    <span
                      key={sw.label}
                      title={`${sw.label}: ${sw.color}`}
                      className="h-4 w-4 rounded-full border border-zinc-300/80 shadow-2xs"
                      style={{ backgroundColor: sw.color }}
                    />
                  ))}
                  <span className="ml-auto text-[10px] font-semibold text-zinc-500">
                    {active ? "Active" : "Select"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Light / Dark / System Mode Cards */}
      <div className="space-y-3 border-t border-zinc-100 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
          Brightness Mode
        </p>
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
                  <div
                    className={cn(
                      "mb-3 h-12 w-full rounded-xl border p-2 flex flex-col justify-between",
                      opt.previewBg
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="h-1.5 w-8 rounded-full bg-amber-500" />
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    </div>
                    <div
                      className={cn(
                        "h-4 w-full rounded-md border px-1.5 flex items-center",
                        opt.previewCard
                      )}
                    >
                      <span
                        className={cn("h-1 w-10 rounded-full", opt.previewText)}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-900">
                      <Icon className="h-3.5 w-3.5 text-amber-600" />
                      {opt.title}
                    </span>
                    {active && (
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-600 text-white">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {opt.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
