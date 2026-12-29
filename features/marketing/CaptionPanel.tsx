"use client";

import { Copy, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { withContact } from "@/lib/marketing/offline";
import type { Part, Transform } from "@/lib/marketing/prompts";
import { LANGUAGES, type CaptionPack } from "@/lib/marketing/studio";
import { field, label } from "./fields";
import type { Studio, TextField } from "./useStudio";

interface Field {
  id: TextField;
  label: string;
  rows: number;
  /** Social copy is copied with the price, contacts, ordering link and hashtags. */
  social?: boolean;
}

const POSTER_FIELDS: Field[] = [
  { id: "headline", label: "Headline", rows: 1 },
  { id: "description", label: "Subheadline", rows: 2 },
  { id: "cta", label: "Call to action", rows: 1 },
];
const SHARE_FIELDS: Field[] = [
  { id: "whatsapp", label: "WhatsApp message", rows: 4, social: true },
  { id: "facebook", label: "Facebook", rows: 4, social: true },
];
const PARTS: Array<{ id: Part; label: string }> = [
  { id: "headline", label: "Generate Headline" },
  { id: "description", label: "Generate Subheadline" },
  { id: "hashtags", label: "Generate Hashtags" },
];
const CAPTION_ACTIONS: Array<{ id: Transform; label: string }> = [
  { id: "rewrite", label: "Rewrite" },
  { id: "shorten", label: "Make Shorter" },
  { id: "expand", label: "Make Longer" },
];
const ACTIONS: Array<{ id: Transform; label: string }> = [
  { id: "regenerate", label: "Regenerate" },
  ...CAPTION_ACTIONS,
  { id: "translate", label: "Translate" },
];
const SOURCE_LABEL = { gemini: "Written by Gemini", offline: "Offline template", simulated: "Simulated sample", manual: "Your text" };

export function CaptionPanel({ studio }: { studio: Studio }) {
  const { toast } = useToast();
  const { design, patch, busy } = studio;
  const pack = design.caption;

  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).then(
      () => toast({ variant: "success", title: "Copied" }),
      () => toast({ variant: "error", title: "Could not copy. Select the text instead." }),
    );
  };
  const edit = (changes: Partial<CaptionPack>) => pack && patch({ caption: { ...pack, ...changes } });
  const full = (text: string) =>
    withContact(text, {
      priceText: design.priceText, phone: design.phone, address: design.address, orderUrl: design.orderUrl,
      hashtags: pack?.hashtags,
    });

  const textarea = (f: Field, value: string) => (
    <textarea id={`caption-${f.id}`} dir="auto" rows={f.rows} value={value}
      onChange={(e) => edit({ [f.id]: e.target.value })} className={`${field} py-2`} />
  );

  const editor = (f: Field) =>
    pack && (
      <div key={f.id} className="space-y-1">
        <div className="flex items-center justify-between gap-1">
          <label htmlFor={`caption-${f.id}`} className="font-semibold text-zinc-700">{f.label}</label>
          <div className="flex items-center gap-1">
            <select aria-label={`${f.label} actions`} value="" disabled={Boolean(busy)}
              onChange={(e) => void studio.transform(f.id, e.target.value as Transform, pack[f.id])}
              className="h-7 rounded-lg border border-zinc-200 bg-white px-1 text-[11px]">
              <option value="" disabled>{busy.startsWith(`${f.id}:`) ? "Working…" : "AI…"}</option>
              {ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
            <button type="button" aria-label={`Copy ${f.label}`} onClick={() => copy(f.social ? full(pack[f.id]) : pack[f.id])}
              className="cursor-pointer rounded-lg border border-zinc-200 p-1.5 hover:bg-zinc-50">
              <Copy className="h-3 w-3" />
            </button>
          </div>
        </div>
        {textarea(f, pack[f.id])}
      </div>
    );

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className={label}>AI Caption Writer</p>
        <select aria-label="Caption language" value={design.language} onChange={(e) => patch({ language: e.target.value })}
          className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px]">
          {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </div>
      <Button size="sm" variant="secondary" className="w-full" disabled={Boolean(busy)} isLoading={busy === "caption"}
        onClick={() => void studio.generateCaption()} leftIcon={<Sparkles className="h-3.5 w-3.5" />}>
        Generate Caption
      </Button>
      <div className="flex flex-wrap gap-1.5">
        {PARTS.map((part) => (
          <Button key={part.id} size="sm" variant="outline" className="flex-1" disabled={Boolean(busy)}
            isLoading={busy === `part:${part.id}`} onClick={() => void studio.generatePart(part.id)}>
            {part.label}
          </Button>
        ))}
      </div>

      {studio.unverified.length > 0 && (
        <p role="alert" className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800">
          Check before posting: the copy mentions {studio.unverified.join(", ")}, which is not in your product details.
        </p>
      )}

      {pack && (
        <div className="space-y-3">
          <Badge variant={design.captionSource === "gemini" ? "success" : "warning"}>
            {SOURCE_LABEL[design.captionSource]}
            {design.captionSource === "gemini" && design.captionModel ? ` · ${design.captionModel}` : ""}
          </Badge>

          <div className="space-y-1">
            <label htmlFor="caption-instagram" className="font-semibold text-zinc-700">Caption</label>
            {textarea({ id: "instagram", label: "Caption", rows: 5 }, pack.instagram)}
            <div className="flex flex-wrap gap-1.5">
              {CAPTION_ACTIONS.map((action) => (
                <Button key={action.id} size="sm" variant="outline" disabled={Boolean(busy)} isLoading={busy === `instagram:${action.id}`}
                  onClick={() => void studio.transform("instagram", action.id, pack.instagram)}>
                  {action.label}
                </Button>
              ))}
              <Button size="sm" onClick={() => copy(full(pack.instagram))} leftIcon={<Copy className="h-3 w-3" />}>Copy Caption</Button>
            </div>
            <p className="text-[11px] text-zinc-500">Copying adds your price, contacts, ordering link and hashtags.</p>
          </div>

          <div className="space-y-1">
            <label htmlFor="caption-hashtags" className="font-semibold text-zinc-700">Hashtags</label>
            <textarea id="caption-hashtags" dir="auto" rows={2} value={pack.hashtags.join(" ")}
              onChange={(e) => edit({ hashtags: e.target.value.split(" ") })} className={`${field} py-2`} />
          </div>

          {POSTER_FIELDS.map(editor)}
          <Button size="sm" variant="secondary" className="w-full" onClick={studio.applyToPoster}>Apply to Poster</Button>
          {SHARE_FIELDS.map(editor)}

          {([["Slogans", pack.slogans], ["Alternative headlines", pack.alternatives]] as const).map(([title, list]) =>
            list.length ? (
              <div key={title} className="space-y-1">
                <p className="font-semibold text-zinc-700">{title}</p>
                {list.map((line, i) => (
                  <button key={i} type="button" dir="auto" onClick={() => patch({ headline: line.slice(0, 120) })} title="Use as headline"
                    className="block w-full cursor-pointer rounded-lg border border-zinc-200 px-2 py-1 text-left hover:border-amber-500">
                    {line}
                  </button>
                ))}
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}
