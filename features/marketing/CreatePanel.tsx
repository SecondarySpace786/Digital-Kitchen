"use client";

import { useState } from "react";
import { ImagePlus, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { imagePrice } from "@/lib/marketing/pricing";
import { IMAGE_MODES, type ImageMode } from "@/lib/marketing/studio";
import { DESIGN_STYLES, PLATFORM_PRESETS } from "@/lib/marketing/templates";
import { cn, formatCurrency } from "@/lib/utils";
import { input, label, field } from "./fields";
import type { Studio } from "./useStudio";

export function CreatePanel({ studio }: { studio: Studio }) {
  const { toast } = useToast();
  const [count, setCount] = useState(1);
  const [uploading, setUploading] = useState(false);
  const { design, patch, data, busy, imageUrl } = studio;
  if (!data) return null;
  const mode = IMAGE_MODES.find((m) => m.id === design.imageMode)!;
  const price = data.status.simulated ? null : imagePrice(data.status.image.model);
  const currency = data.restaurant.currency;

  const upload = async (file: File) => {
    setUploading(true);
    const form = new FormData();
    form.set("file", file);
    form.set("folder", "marketing-reference");
    const response = await fetch("/api/upload", { method: "POST", body: form }).catch(() => null);
    const json = await response?.json().catch(() => null);
    setUploading(false);
    if (!response?.ok || !json?.url) {
      return toast({ variant: "error", title: "Upload failed", description: json?.error?.message ?? "Try a smaller JPG or PNG." });
    }
    // The uploaded photo becomes this design's reference; the menu photo is left alone.
    patch({ productImage: json.url, source: "", showPhoto: true });
  };

  const photoUpload = (
    <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-amber-700">
      <ImagePlus className="h-3.5 w-3.5" />
      {uploading ? "Uploading…" : "Use another photo"}
      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading}
        onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
    </label>
  );

  return (
    <div className="space-y-4">
      <label className="block space-y-1.5">
        <span className={label}>Dish / Combo</span>
        <select value={design.source} onChange={(e) => studio.selectProduct(e.target.value)} className={input}>
          {!design.source && <option value="">Custom ({design.productName || "nothing selected"})</option>}
          <optgroup label="Menu Dishes">
            {data.menuItems.map((m) => (
              <option key={m.id} value={`item:${m.id}`}>{m.name} — {formatCurrency(m.basePrice, currency)}</option>
            ))}
          </optgroup>
          {data.combos.length > 0 && (
            <optgroup label="Combo Deals">
              {data.combos.map((c) => (
                <option key={c.id} value={`combo:${c.id}`}>{c.name} — {formatCurrency(c.comboPrice, currency)}</option>
              ))}
            </optgroup>
          )}
        </select>
      </label>

      <Button className="w-full" variant="secondary" disabled={Boolean(busy) || !design.productName} isLoading={busy === "auto"}
        onClick={() => void studio.autoPost()} leftIcon={<Wand2 className="h-4 w-4" />}>
        Generate AI Post
      </Button>
      {!data.status.imagesEnabled && <p className="-mt-2 text-[11px] text-zinc-500">Writes your captions and fills the poster.</p>}

      <label className="block space-y-1.5">
        <span className={label}>Platform Size</span>
        <select value={design.platformId} onChange={(e) => patch({ platformId: e.target.value })} className={input}>
          {PLATFORM_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>{p.label} ({p.width}×{p.height})</option>
          ))}
        </select>
      </label>

      <div className="space-y-1.5">
        <p className={label}>Visual Style</p>
        <div className="grid grid-cols-2 gap-1.5">
          {DESIGN_STYLES.map((st) => (
            <button key={st.id} type="button" aria-pressed={design.styleId === st.id} onClick={() => patch({ styleId: st.id })}
              className={cn("flex cursor-pointer items-center gap-1.5 rounded-xl border p-1.5 text-left",
                design.styleId === st.id ? "border-amber-600 ring-1 ring-amber-500" : "border-zinc-200 hover:border-zinc-300")}>
              <span className="h-5 w-5 shrink-0 rounded-md border border-black/10"
                style={{ background: `linear-gradient(135deg, ${st.bgFrom}, ${st.bgTo})` }} />
              <span className="truncate text-[11px] font-semibold text-zinc-800">{st.label}</span>
            </button>
          ))}
        </div>
      </div>

      {data.status.imagesEnabled ? (
        <div className="space-y-2 border-t border-zinc-100 pt-3">
          <p className={label}>AI Image</p>
          <select aria-label="Image mode" value={design.imageMode} onChange={(e) => patch({ imageMode: e.target.value as ImageMode })} className={input}>
            {IMAGE_MODES.map((m) => (
              <option key={m.id} value={m.id} disabled={m.id === "edit" && !imageUrl}>{m.label}</option>
            ))}
          </select>
          <p className="text-[11px] text-zinc-500">{mode.hint}</p>
          <textarea rows={2} maxLength={600} aria-label="Custom prompt" value={design.customPrompt}
            onChange={(e) => patch({ customPrompt: e.target.value })} placeholder="Custom prompt (optional)" className={`${field} py-2`} />
          {photoUpload}
          <div className="flex gap-2">
            <select aria-label="Number of variations" value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${input} w-20`}>
              {[1, 2, 3].map((n) => <option key={n} value={n}>×{n}</option>)}
            </select>
            <Button size="sm" variant="outline" className="h-9 flex-1" disabled={Boolean(busy)} isLoading={busy === "image"}
              onClick={() => void studio.generateImage(count)}>
              {imageUrl ? "Regenerate Image" : "Generate Image"}
            </Button>
          </div>
          {price !== null && (
            <p className="text-[11px] text-zinc-500">Paid Gemini request: about ${(price * count).toFixed(3)}.</p>
          )}
        </div>
      ) : (
        <div className="space-y-2 border-t border-zinc-100 pt-3">
          <p className={label}>Photo</p>
          <p className="text-[11px] text-zinc-500">AI image generation is off. The poster uses your own photo.</p>
          {photoUpload}
        </div>
      )}

      <div className="space-y-2 border-t border-zinc-100 pt-3">
        <p className={label}>Elements on Poster</p>
        {([["showLogo", "Logo & name"], ["showPrice", "Price"], ["showQr", "Ordering QR"], ["showContact", "Phone & address"], ["showPhoto", "Original dish photo"]] as const).map(([key, text]) => (
          <label key={key} className="flex cursor-pointer items-center justify-between text-zinc-700">
            <span>{text}</span>
            <input type="checkbox" checked={design[key]} onChange={(e) => patch({ [key]: e.target.checked })} className="h-4 w-4 accent-amber-600" />
          </label>
        ))}
      </div>
    </div>
  );
}
