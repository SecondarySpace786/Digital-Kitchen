import type { DesignStyle, PlatformPreset } from "./templates";
import type { DesignData } from "./studio";

export interface PosterAssets {
  background: CanvasImageSource | null;
  photo: CanvasImageSource | null;
  logo: CanvasImageSource | null;
  qr: CanvasImageSource | null;
}

const SANS = 'Inter, "Segoe UI", system-ui, sans-serif';
const URDU = '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Urdu Typesetting", "Segoe UI", serif';
const isUrdu = (text: string) => /[\u0600-\u06FF]/.test(text);

const sizeOf = (image: CanvasImageSource) => {
  const { naturalWidth, naturalHeight, width, height } = image as HTMLImageElement;
  return [naturalWidth || width || 1, naturalHeight || height || 1];
};

/** Draws an image filling the box, cropping the overflow. */
function cover(ctx: CanvasRenderingContext2D, image: CanvasImageSource, x: number, y: number, w: number, h: number, radius = 0) {
  const [iw, ih] = sizeOf(image);
  const scale = Math.max(w / iw, h / ih);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  // Source cropping misreads SVG sizes, so the whole image is scaled and the clip trims it.
  ctx.drawImage(image, x - (iw * scale - w) / 2, y - (ih * scale - h) / 2, iw * scale, ih * scale);
  ctx.restore();
}

function font(ctx: CanvasRenderingContext2D, text: string, size: number, weight: number) {
  const urdu = isUrdu(text);
  ctx.font = `${weight} ${size}px ${urdu ? URDU : SANS}`;
  ctx.direction = urdu ? "rtl" : "ltr";
  return urdu ? size * 1.9 : size * 1.2;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(next).width <= width) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] += "…";
  }
  return lines;
}

/** Writes wrapped text from `y` downwards and returns where it ended. */
function block(
  ctx: CanvasRenderingContext2D,
  text: string,
  box: { x: number; y: number; width: number; size: number; weight: number; color: string; lines: number },
) {
  if (!text) return box.y;
  const lineHeight = font(ctx, text, box.size, box.weight);
  ctx.fillStyle = box.color;
  ctx.textBaseline = "middle";
  ctx.textAlign = isUrdu(text) ? "right" : "left";
  const x = isUrdu(text) ? box.x + box.width : box.x;
  const lines = wrap(ctx, text, box.width, box.lines);
  lines.forEach((line, i) => ctx.fillText(line, x, box.y + lineHeight * (i + 0.5), box.width));
  return box.y + lineHeight * lines.length;
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, background: string, color: string, maxWidth: number) {
  font(ctx, text, size, 800);
  const width = Math.min(ctx.measureText(text).width + size * 1.6, maxWidth);
  const height = size * (isUrdu(text) ? 2.4 : 1.9);
  ctx.fillStyle = background;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, size * 0.6);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + width / 2, y + height / 2, width - size);
  return { width, height };
}

/**
 * Paints the whole advertisement. Names, price, logo, contact details and QR are
 * drawn here from the design, never by AI. Preview and export share this.
 */
export function renderPoster(
  ctx: CanvasRenderingContext2D,
  design: DesignData,
  brand: { name: string },
  style: DesignStyle,
  platform: PlatformPreset,
  assets: PosterAssets,
) {
  const { width: W, height: H } = platform;
  const u = Math.min(W, H) / 1080;
  const pad = 56 * u;
  const wide = W / H > 1.4;
  const column = wide ? W * 0.56 : W - pad * 2;
  const light = Boolean(assets.background);
  const text = light ? "#ffffff" : style.textColor;
  const muted = light ? "#f4f4f5" : style.mutedColor;

  const gradient = ctx.createLinearGradient(0, 0, W, H);
  gradient.addColorStop(0, style.bgFrom);
  gradient.addColorStop(1, style.bgTo);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  if (assets.background) {
    cover(ctx, assets.background, 0, 0, W, H);
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, "rgba(0,0,0,0.68)");
    shade.addColorStop(0.42, "rgba(0,0,0,0.08)");
    shade.addColorStop(0.6, "rgba(0,0,0,0.12)");
    shade.addColorStop(1, "rgba(0,0,0,0.82)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = style.accent;
  ctx.fillRect(0, 0, W, 14 * u);

  // Brand row
  let top = pad;
  if (design.showLogo) {
    const size = 72 * u;
    if (assets.logo) cover(ctx, assets.logo, pad, top, size, size, size / 2);
    const left = assets.logo ? pad + size + 18 * u : pad;
    block(ctx, brand.name, { x: left, y: top + size / 2 - 22 * u, width: column - size, size: 36 * u, weight: 800, color: text, lines: 1 });
    top += size + 28 * u;
  }
  if (design.discountBadge) {
    top += pill(ctx, design.discountBadge, pad, top, 30 * u, style.badgeBg, style.badgeText, column).height + 20 * u;
  }
  top = block(ctx, design.headline, { x: pad, y: top, width: column, size: 82 * u, weight: 900, color: text, lines: wide ? 2 : 3 });
  top = block(ctx, design.subheadline, { x: pad, y: top + 8 * u, width: column, size: 32 * u, weight: 500, color: muted, lines: 3 });

  // Footer, built upwards from the bottom edge.
  let right = W - pad;
  let qrTop = H - pad;
  if (design.showQr && assets.qr) {
    const size = 188 * u;
    const box = size + 20 * u;
    right -= box;
    qrTop = H - pad - box - 34 * u;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(right, qrTop, box, box + 34 * u, 16 * u);
    ctx.fill();
    ctx.drawImage(assets.qr, right + 10 * u, qrTop + 10 * u, size, size);
    font(ctx, "SCAN", 20 * u, 800);
    ctx.fillStyle = "#18181b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SCAN TO ORDER", right + box / 2, qrTop + box + 13 * u);
  }
  const footerWidth = right - pad - 24 * u;
  let bottom = H - pad;
  if (design.showContact) {
    for (const line of [design.address, design.phone, design.showQr ? "" : design.orderUrl].filter(Boolean).reverse()) {
      bottom -= 36 * u;
      block(ctx, line, { x: pad, y: bottom, width: footerWidth, size: 26 * u, weight: 500, color: muted, lines: 1 });
    }
  }
  let x = pad;
  const rowHeight = 108 * u;
  bottom -= rowHeight + 12 * u;
  if (design.showPrice && design.priceText) {
    x += pill(ctx, design.priceText, x, bottom, 52 * u, style.accent, "#ffffff", footerWidth * 0.62).width + 20 * u;
  }
  if (design.cta) pill(ctx, design.cta, x, bottom + 20 * u, 30 * u, style.badgeBg, style.badgeText, pad + footerWidth - x);

  // The untouched menu photo sits in whatever space is left.
  if (design.showPhoto && assets.photo) {
    const area = wide
      ? { x: pad * 2 + column, y: pad, w: W - column - pad * 3, h: Math.min(qrTop, H - pad) - pad * 1.5 }
      : { x: pad, y: top + 24 * u, w: W - pad * 2, h: Math.min(bottom, qrTop) - top - 48 * u };
    const side = Math.min(area.w, area.h);
    if (side > 120 * u) {
      cover(ctx, assets.photo, area.x + (area.w - side) / 2, area.y + (area.h - side) / 2, side, side, 40 * u);
    }
  }
}
