"use client";

import React, { useState } from "react";
import { BookOpen, Globe, X } from "lucide-react";
import type { GuideDefinition } from "@/config/system-guides";
import { cn } from "@/lib/utils";

export function BilingualGuideModal({
  open,
  onClose,
  guide,
}: {
  open: boolean;
  onClose: () => void;
  guide: GuideDefinition;
}) {
  const [lang, setLang] = useState<"en" | "ro">("en");

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 bg-zinc-900 px-6 py-4 text-white">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
              <BookOpen className="h-3.5 w-3.5" />
              {lang === "en" ? "Interactive System Guide" : "Mukammal Guide"}
            </p>
            <h2 className="mt-0.5 text-lg font-extrabold tracking-tight">
              {lang === "en" ? guide.titleEn : guide.titleRo}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-300">
              {lang === "en" ? guide.subtitleEn : guide.subtitleRo}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* English / Roman Urdu Toggle */}
            <div className="inline-flex items-center rounded-xl border border-white/15 bg-white/10 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLang("en")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                  lang === "en"
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-200 hover:text-white"
                )}
              >
                <Globe className="h-3 w-3" />
                English
              </button>
              <button
                type="button"
                onClick={() => setLang("ro")}
                className={cn(
                  "rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                  lang === "ro"
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-200 hover:text-white"
                )}
              >
                Roman Urdu
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close guide"
              className="rounded-xl p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Sections */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#f8f7f4]">
          {guide.sections.map((sec, idx) => {
            const title = lang === "en" ? sec.titleEn : sec.titleRo;
            const summary = lang === "en" ? sec.summaryEn : sec.summaryRo;
            const points = lang === "en" ? sec.pointsEn : sec.pointsRo;
            return (
              <div
                key={`${title}-${idx}`}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-2"
              >
                <h3 className="text-sm font-bold text-zinc-900">{title}</h3>
                <p className="text-xs leading-relaxed text-zinc-600">
                  {summary}
                </p>
                {points.length > 0 && (
                  <ul className="space-y-1 pt-1 text-xs text-zinc-700">
                    {points.map((pt, pIdx) => (
                      <li key={pIdx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-200 bg-white px-6 py-3 text-xs">
          <span className="text-zinc-500">
            {lang === "en"
              ? "Switch to Roman Urdu anytime using the toggle above."
              : "Uper diye gaye toggle se kisi bhi waqt English mein parh sakte hain."}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer"
          >
            {lang === "en" ? "Got It" : "Samajh Aa Gaya"}
          </button>
        </div>
      </div>
    </div>
  );
}
