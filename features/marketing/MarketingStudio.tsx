"use client";

import { useRef, useState } from "react";
import { Download, FileText, Save, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { jpegToPdf } from "@/lib/marketing/pdf";
import { CaptionPanel } from "./CaptionPanel";
import { CreatePanel } from "./CreatePanel";
import { card, input, label } from "./fields";
import { GeminiIndicator } from "./GeminiIndicator";
import { PosterCanvas } from "./PosterCanvas";
import { useStudio } from "./useStudio";

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // Revoking at once can cancel the download.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

const POSTER_FIELDS = [
  ["discountBadge", "Badge (e.g. SAVE 20%)"],
  ["headline", "Headline"],
  ["subheadline", "Subheadline"],
  ["priceText", "Price"],
  ["cta", "Button text"],
  ["phone", "Phone"],
  ["address", "Address"],
  ["orderUrl", "Ordering link (used by the QR)"],
] as const;

export function MarketingStudio() {
  const studio = useStudio();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const { data, design, patch, imageUrl, busy, failure } = studio;

  if (!data) {
    return studio.loadError ? (
      <div role="alert" className={`${card} text-center text-sm text-rose-600`}>{studio.loadError}</div>
    ) : (
      <div className="h-96 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
    );
  }

  const fileName = `${studio.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "tableos-post"}`;
  const exportPng = () => canvasRef.current?.toBlob((blob) => blob && download(blob, `${fileName}.png`), "image/png");
  const exportPdf = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const base64 = canvas.toDataURL("image/jpeg", 0.92).split(",")[1];
    const jpeg = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    download(new Blob([jpegToPdf(jpeg, canvas.width, canvas.height)], { type: "application/pdf" }), `${fileName}.pdf`);
  };

  return (
    <div className="space-y-4">
      <div className={`${card} flex flex-wrap items-center justify-between gap-3 !py-3`}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <input aria-label="Design name" value={studio.name} onChange={(e) => studio.setName(e.target.value)} className={`${input} max-w-xs font-bold`} />
          <GeminiIndicator status={data.status} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={Boolean(busy)} isLoading={busy === "save"} onClick={() => void studio.save()} leftIcon={<Save className="h-3.5 w-3.5" />}>Save</Button>
          <Button size="sm" variant="outline" onClick={exportPdf} leftIcon={<FileText className="h-3.5 w-3.5" />}>Export PDF</Button>
          <Button size="sm" onClick={exportPng} leftIcon={<Download className="h-3.5 w-3.5" />}>Export PNG</Button>
        </div>
      </div>

      {failure && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <p><strong>{failure.title}.</strong> {failure.message}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={failure.retry}>Retry</Button>
            {failure.offline && <Button size="sm" variant="outline" onClick={studio.useOfflineTemplate}>Use Offline Template</Button>}
            <Button size="sm" variant="ghost" onClick={() => studio.setFailure(null)}>Dismiss</Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-4 text-xs lg:grid-cols-[250px_minmax(0,1fr)] 2xl:grid-cols-[260px_minmax(0,1fr)_310px]">
        <div className={`${card} order-2 lg:order-1`}>
          <CreatePanel studio={studio} />
        </div>

        <div className="order-1 flex min-w-0 flex-col items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 lg:order-2">
          <div className="flex w-full items-center justify-between text-[11px] font-semibold text-zinc-500">
            <span aria-live="polite">{busy === "image" || busy === "auto" ? "Gemini is working…" : "Preview"}</span>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, z - 0.1))} className="cursor-pointer rounded-lg border border-zinc-200 bg-white p-1.5"><ZoomOut className="h-3.5 w-3.5" /></button>
              <span className="w-10 text-center">{Math.round(zoom * 100)}%</span>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.4, z + 0.1))} className="cursor-pointer rounded-lg border border-zinc-200 bg-white p-1.5"><ZoomIn className="h-3.5 w-3.5" /></button>
            </div>
          </div>

          <div className="flex w-full justify-center overflow-auto">
            <PosterCanvas canvasRef={canvasRef} design={design} brand={data.restaurant} imageUrl={imageUrl} zoom={zoom} />
          </div>

          {imageUrl && !data.status.imagesEnabled && (
            <Button size="sm" variant="ghost" onClick={() => { studio.setImageUrl(null); patch({ showPhoto: true }); }}>Remove AI image</Button>
          )}

          {imageUrl && data.status.imagesEnabled && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void studio.generateImage()}>Regenerate Image</Button>
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void studio.regenerateBackground()}>Regenerate Background</Button>
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void studio.generateCaption()}>Regenerate Caption</Button>
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void studio.generatePart("headline", true)}>Regenerate Headline</Button>
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void studio.generateSimilar()}>Generate Similar Design</Button>
              <Button size="sm" variant="outline" onClick={() => textRef.current?.scrollIntoView({ behavior: "smooth" })}>Edit Manually</Button>
              <Button size="sm" variant="ghost" onClick={() => { studio.setImageUrl(null); patch({ showPhoto: true }); }}>Remove AI image</Button>
            </div>
          )}

          {design.imageHistory.length > 1 && (
            <div className="flex max-w-full gap-2 overflow-x-auto">
              {design.imageHistory.map((entry) => (
                <button key={entry.createdAt} type="button" aria-label="Use this image" onClick={() => studio.setImageUrl(entry.url)}
                  className={`shrink-0 cursor-pointer rounded-lg border-2 ${entry.url === imageUrl ? "border-amber-600" : "border-transparent"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={entry.url} alt="" className="h-14 w-14 rounded-md object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={`${card} order-3 grid grid-cols-1 items-start gap-4 lg:col-span-2 lg:grid-cols-2 2xl:col-span-1 2xl:grid-cols-1`}>
          <div ref={textRef} className="space-y-2">
            <p className={label}>Poster Text</p>
            {POSTER_FIELDS.map(([key, text]) => (
              <label key={key} className="block space-y-0.5">
                <span className="text-[11px] text-zinc-500">{text}</span>
                <input dir="auto" value={design[key]} onChange={(e) => patch({ [key]: e.target.value })} className={input} />
              </label>
            ))}
          </div>
          <div className="border-t border-zinc-100 pt-3 lg:border-t-0 lg:pt-0 2xl:border-t 2xl:pt-3">
            <CaptionPanel studio={studio} />
          </div>
        </div>
      </div>
    </div>
  );
}
