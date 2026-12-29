"use client";

import { useEffect, useState, type RefObject } from "react";
import QRCode from "qrcode";
import { renderPoster, type PosterAssets } from "@/lib/marketing/render";
import type { DesignData } from "@/lib/marketing/studio";
import { DESIGN_STYLES, PLATFORM_PRESETS } from "@/lib/marketing/templates";

const loadImage = (url: string | null) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    if (!url) return resolve(null);
    const image = new Image();
    // Cross-origin images must be CORS-clean or the canvas cannot be exported.
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });

export function PosterCanvas({
  canvasRef,
  design,
  brand,
  imageUrl,
  zoom,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  design: DesignData;
  brand: { name: string; logoUrl: string | null };
  imageUrl: string | null;
  zoom: number;
}) {
  const [missing, setMissing] = useState<string[]>([]);
  const platform = PLATFORM_PRESETS.find((p) => p.id === design.platformId) ?? PLATFORM_PRESETS[0];
  const style = DESIGN_STYLES.find((s) => s.id === design.styleId) ?? DESIGN_STYLES[0];

  useEffect(() => {
    let cancelled = false;
    const draw = async () => {
      const qrUrl = design.orderUrl ? await QRCode.toDataURL(design.orderUrl, { width: 480, margin: 1 }) : null;
      const urls = { background: imageUrl, photo: design.productImage, logo: brand.logoUrl, qr: qrUrl };
      const [background, photo, logo, qr] = await Promise.all(Object.values(urls).map(loadImage));
      await document.fonts.ready;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (cancelled || !canvas || !ctx) return;
      canvas.width = platform.width;
      canvas.height = platform.height;
      const assets: PosterAssets = { background, photo, logo, qr };
      renderPoster(ctx, design, brand, style, platform, assets);
      setMissing(
        [
          imageUrl && !background && "AI image",
          design.showPhoto && design.productImage && !photo && "dish photo",
          design.showLogo && brand.logoUrl && !logo && "logo",
        ].filter((v): v is string => Boolean(v)),
      );
    };
    void draw();
    return () => {
      cancelled = true;
    };
  }, [canvasRef, design, brand, imageUrl, platform, style]);

  return (
    <div className="flex w-full flex-col items-center gap-2">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Advertisement preview: ${design.headline}, ${design.priceText}`}
        className="h-auto max-w-full rounded-2xl shadow-2xl"
        style={{ width: `${Math.round((platform.width >= platform.height ? 520 : 360) * zoom)}px` }}
      />
      {missing.length > 0 && (
        <p className="text-[11px] text-rose-600">Could not load: {missing.join(", ")}. It is left out of the export.</p>
      )}
    </div>
  );
}
