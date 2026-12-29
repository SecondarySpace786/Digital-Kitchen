"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Palette, Sparkles } from "lucide-react";
import {
  DESIGN_STYLES,
  MARKETING_TEMPLATES,
  PLATFORM_PRESETS,
} from "@/lib/marketing/templates";
import { GeminiSettingsPanel } from "./GeminiSettingsPanel";
import { SavedDesigns } from "./SavedDesigns";
import { UsagePanel } from "./UsagePanel";

export function MarketingSectionView({ section }: { section: string }) {
  if (section === "templates") {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">
            Marketing Poster Templates
          </h2>
          <p className="text-xs text-zinc-500">
            Select any template to launch the AI Marketing Studio pre-configured.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MARKETING_TEMPLATES.map((tpl) => {
            const st =
              DESIGN_STYLES.find((s) => s.id === tpl.styleId) ?? DESIGN_STYLES[0];
            const pf =
              PLATFORM_PRESETS.find((p) => p.id === tpl.platformId) ??
              PLATFORM_PRESETS[0];
            return (
              <div
                key={tpl.id}
                className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs"
              >
                <div
                  className="flex h-36 flex-col justify-between p-4"
                  style={{
                    background: `linear-gradient(135deg, ${st.bgFrom}, ${st.bgTo})`,
                    color: st.textColor,
                  }}
                >
                  <span
                    className="self-start rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: st.badgeBg, color: st.badgeText }}
                  >
                    {tpl.discountBadge}
                  </span>
                  <p className="text-lg font-black leading-tight">{tpl.headline}</p>
                </div>
                <div className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-xs font-bold text-zinc-900">{tpl.title}</p>
                    <p className="text-[11px] text-zinc-500">
                      {tpl.category} · {pf.label}
                    </p>
                  </div>
                  <Link
                    href={`/dashboard/marketing?templateId=${tpl.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-xl bg-zinc-900 px-3 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    Use
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (section === "designs") return <SavedDesigns />;
  if (section === "usage") return <UsagePanel />;
  if (section === "settings") return <GeminiSettingsPanel />;

  const meta: Record<string, { title: string; desc: string }> = {
    campaigns: {
      title: "Marketing Campaigns",
      desc: "Group seasonal promotions, Eid/Ramadan deals, and weekend BBQ offers into reusable campaigns.",
    },
    calendar: {
      title: "Content Calendar",
      desc: "Plan upcoming Instagram, Facebook, and WhatsApp Status posts around your peak dining hours.",
    },
    "brand-kit": {
      title: "Brand Kit",
      desc: "Your TableOS logo, amber/orange brand accents, restaurant address, phone, and ordering QR are automatically applied to every poster.",
    },
  };
  const info = meta[section] ?? {
    title: "Marketing Studio",
    desc: "Manage restaurant advertisements and social media promotions.",
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 space-y-3">
      <div className="flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <Palette className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-zinc-900">{info.title}</h2>
          <p className="text-xs text-zinc-500">{info.desc}</p>
        </div>
      </div>
      <Link
        href="/dashboard/marketing"
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
        Open Marketing Studio
      </Link>
    </div>
  );
}
