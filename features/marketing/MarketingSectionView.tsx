"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Palette, Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  DESIGN_STYLES,
  MARKETING_TEMPLATES,
  PLATFORM_PRESETS,
  type SavedMarketingDesign,
} from "@/lib/marketing/templates";

const STORAGE_KEY = "tableos_marketing_designs";

export function MarketingSectionView({ section }: { section: string }) {
  const [savedDesigns, setSavedDesigns] = useState<SavedMarketingDesign[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedMarketingDesign[]) : [];
    } catch {
      return [];
    }
  });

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

  if (section === "designs") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">My Saved Designs</h2>
            <p className="text-xs text-zinc-500">
              {savedDesigns.length} draft(s) stored in this browser workspace.
            </p>
          </div>
          <Link
            href="/dashboard/marketing"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            New AI Post
          </Link>
        </div>

        {savedDesigns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center text-xs text-zinc-500">
            No saved designs yet. Create your first poster in Marketing Studio.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedDesigns.map((d) => {
              const st =
                DESIGN_STYLES.find((s) => s.id === d.styleId) ?? DESIGN_STYLES[0];
              return (
                <div
                  key={d.id}
                  className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs"
                >
                  <div
                    className="flex h-32 flex-col justify-between p-4"
                    style={{
                      background: `linear-gradient(135deg, ${st.bgFrom}, ${st.bgTo})`,
                      color: st.textColor,
                    }}
                  >
                    <Badge variant="warning" className="self-start text-[9px]">
                      {d.discountBadge || "POST"}
                    </Badge>
                    <p className="text-sm font-extrabold line-clamp-2">
                      {d.headline}
                    </p>
                  </div>
                  <div className="flex items-center justify-between p-3.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-zinc-900">{d.name}</p>
                      <p className="text-[10px] text-zinc-400">
                        {new Date(d.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = savedDesigns.filter((x) => x.id !== d.id);
                        setSavedDesigns(next);
                        try {
                          window.localStorage.setItem(
                            STORAGE_KEY,
                            JSON.stringify(next)
                          );
                        } catch {
                          // ignore
                        }
                      }}
                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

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
    usage: {
      title: "AI Usage & Cost Guard",
      desc: "Monitor OpenAI and Google Gemini generation usage. Image calls only run when you explicitly click Generate AI Image.",
    },
    settings: {
      title: "Marketing Settings",
      desc: "Configure OPENAI_API_KEY, OPENAI_IMAGE_MODEL, OPENAI_TEXT_MODEL, GEMINI_API_KEY, GEMINI_IMAGE_MODEL, and GEMINI_TEXT_MODEL in your server .env file.",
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
