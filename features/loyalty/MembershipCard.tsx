"use client";

import React, { useEffect, useRef, useState } from "react";
import { Award, Crown, Download, Gem, Medal, Shield, type LucideIcon } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/Button";

const ICONS: Record<string, LucideIcon> = { medal: Medal, shield: Shield, award: Award, gem: Gem, crown: Crown };
export const LEVEL_ICONS = Object.keys(ICONS);
export const LevelIcon = ({ name, className }: { name?: string; className?: string }) => { const Icon = ICONS[name ?? ""] ?? Medal; return <Icon className={className} />; };

export interface CardData {
  restaurant: string;
  name: string;
  number: string;
  cardToken: string;
  points: number;
  level: { name: string; color: string; icon?: string } | null;
  next: { name: string; percent: number } | null;
}
export interface CardWords { points: string; to: (level: string) => string; top: string; member: string; save: string; hint: string }
const ENGLISH: CardWords = { points: "Points", to: (level) => `${level} next`, top: "Top level", member: "Member", save: "Save card", hint: "Show this code to our staff" };

/** The code opens nothing by itself: staff must be signed in for it to find the member. */
export const cardLink = (token: string) => `${window.location.origin}/dashboard/loyalty?tab=members&card=${token}`;

const fit = (ctx: CanvasRenderingContext2D, text: string, width: number) => {
  let out = text;
  while (out.length > 1 && ctx.measureText(out).width > width) out = `${out.slice(0, -2)}…`;
  return out;
};

async function draw(card: CardData, words: CardWords) {
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 600;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#18181b";
  ctx.fillRect(0, 0, 1000, 600);
  ctx.fillStyle = card.level?.color ?? "#d97706";
  ctx.fillRect(0, 0, 1000, 14);
  const text = (value: string, x: number, y: number, size: number, color = "#ffffff", weight = 700, width = 560) => { ctx.font = `${weight} ${size}px system-ui, sans-serif`; ctx.fillStyle = color; ctx.fillText(fit(ctx, value, width), x, y); };
  text(card.restaurant, 60, 100, 36, "#fbbf24");
  text(card.name, 60, 190, 52);
  text(card.number, 60, 240, 30, "#d4d4d8", 500);
  text(card.level?.name ?? words.member, 60, 340, 38);
  text(card.points.toLocaleString(), 60, 480, 88, "#fbbf24");
  text(words.points, 60, 530, 28, "#d4d4d8", 500);
  const code = document.createElement("canvas");
  await QRCode.toCanvas(code, cardLink(card.cardToken), { width: 280, margin: 3, errorCorrectionLevel: "M" });
  ctx.drawImage(code, 660, 170);
  return canvas;
}

export function MembershipCard({ card, words = ENGLISH }: { card: CardData; words?: CardWords }) {
  const code = useRef<HTMLCanvasElement>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (code.current) void QRCode.toCanvas(code.current, cardLink(card.cardToken), { width: 112, margin: 3, errorCorrectionLevel: "M" }).catch(() => {}); }, [card.cardToken]);

  const save = async () => {
    setSaving(true);
    try {
      const canvas = await draw(card, words);
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `${card.number}.png`;
      link.click();
    } finally { setSaving(false); }
  };
  const color = card.level?.color ?? "#d97706";
  return (
    <div className="space-y-2">
      <div data-membership-card className="overflow-hidden rounded-2xl border border-[#3f3f46] bg-[#18181b] text-[#fafafa] shadow-lg">
        <div className="h-1.5" style={{ background: color }} />
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold break-words text-[#fbbf24]">{card.restaurant}</p>
            <p className="mt-1.5 text-lg leading-tight font-bold break-words">{card.name}</p>
            <p dir="ltr" className="mt-0.5 font-mono text-xs text-[#d4d4d8] rtl:text-right">{card.number}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold"><span className="grid h-6 w-6 place-items-center rounded-full text-white" style={{ background: color }}><LevelIcon name={card.level?.icon} className="h-3.5 w-3.5" /></span>{card.level?.name ?? words.member}</p>
          </div>
          <canvas ref={code} width={112} height={112} role="img" aria-label={words.hint} className="h-28 w-28 shrink-0 rounded-lg bg-white" />
        </div>
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <p className="text-3xl font-extrabold text-[#fbbf24] tabular-nums">{card.points.toLocaleString()} <span className="text-xs font-medium text-[#d4d4d8]">{words.points}</span></p>
          <div className="mt-3 flex justify-between gap-2 text-[11px] text-[#d4d4d8]"><span>{card.next ? words.to(card.next.name) : words.top}</span>{card.next && <span className="tabular-nums">{card.next.percent}%</span>}</div>
          {card.next && <div role="progressbar" aria-valuenow={card.next.percent} aria-valuemin={0} aria-valuemax={100} aria-label={words.to(card.next.name)} className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#3f3f46]"><div className="h-full rounded-full bg-[#fbbf24] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${card.next.percent}%` }} /></div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500"><span>{words.hint}</span><Button size="sm" variant="outline" isLoading={saving} onClick={() => void save()} leftIcon={<Download className="h-3.5 w-3.5" />}>{words.save}</Button></div>
    </div>
  );
}
