"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Copy,
  Download,
  ImagePlus,
  Loader2,
  Palette,
  QrCode,
  Save,
  Sparkles,
  UtensilsCrossed,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  DESIGN_STYLES,
  MARKETING_TEMPLATES,
  PLATFORM_PRESETS,
  type SavedMarketingDesign,
} from "@/lib/marketing/templates";
import { cn, formatCurrency } from "@/lib/utils";

interface BootstrapData {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    logoUrl: string | null;
    phone: string | null;
    address: string | null;
    currency: string;
    openingTime: string | null;
    closingTime: string | null;
  };
  orderUrl: string;
  qrDataUrl: string;
  providers: {
    openai: { configured: boolean; imageModel: string; textModel: string };
    gemini: { configured: boolean; imageModel: string; textModel: string };
    anyConfigured: boolean;
  };
  menuItems: Array<{
    id: string;
    name: string;
    description: string | null;
    basePrice: number;
    imageUrl: string | null;
    categoryName: string;
  }>;
  combos: Array<{
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    comboPrice: number;
    originalPrice: number;
  }>;
}

const STORAGE_KEY = "tableos_marketing_designs";

export function MarketingStudio() {
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const exportCanvasRef = useRef<HTMLDivElement | null>(null);

  const [data, setData] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);

  const [designName, setDesignName] = useState("Untitled Promo Post");
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [productName, setProductName] = useState("Signature Dish");
  const [productImage, setProductImage] = useState<string | null>(null);
  const [productDesc, setProductDesc] = useState("");
  const [priceText, setPriceText] = useState("PKR 950");

  const [styleId, setStyleId] = useState(DESIGN_STYLES[0].id);
  const [platformId, setPlatformId] = useState(PLATFORM_PRESETS[0].id);
  const [provider, setProvider] = useState<"auto" | "openai" | "gemini">("auto");
  const [language, setLanguage] = useState<"english" | "roman_urdu" | "urdu">("english");

  const [headline, setHeadline] = useState("Taste Perfection Tonight");
  const [subheadline, setSubheadline] = useState("Freshly prepared with authentic spices.");
  const [cta, setCta] = useState("Order Now");
  const [discountBadge, setDiscountBadge] = useState("BESTSELLER");
  const [aiImageUrl, setAiImageUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [captionNote, setCaptionNote] = useState<string | null>(null);

  const [showLogo, setShowLogo] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showQr, setShowQr] = useState(true);
  const [showContact, setShowContact] = useState(true);
  const [zoom, setZoom] = useState(1);

  const [generatingImg, setGeneratingImg] = useState(false);
  const [generatingCap, setGeneratingCap] = useState(false);

  const style = useMemo(
    () => DESIGN_STYLES.find((s) => s.id === styleId) ?? DESIGN_STYLES[0],
    [styleId]
  );
  const platform = useMemo(
    () => PLATFORM_PRESETS.find((p) => p.id === platformId) ?? PLATFORM_PRESETS[0],
    [platformId]
  );

  const applyItem = useCallback(
    (item: BootstrapData["menuItems"][number], currency: string) => {
      setSelectedSource(`item:${item.id}`);
      setDesignName(`${item.name} Promo`);
      setProductName(item.name);
      setProductImage(item.imageUrl);
      setProductDesc(item.description ?? "");
      setPriceText(formatCurrency(item.basePrice, currency));
      setHeadline(item.name);
      setSubheadline(item.description || "Freshly prepared to order — dine in or delivery.");
      setAiImageUrl(null);
    },
    []
  );

  const applyCombo = useCallback(
    (combo: BootstrapData["combos"][number], currency: string) => {
      setSelectedSource(`combo:${combo.id}`);
      setDesignName(`${combo.name} Deal`);
      setProductName(combo.name);
      setProductImage(combo.imageUrl);
      setProductDesc(combo.description ?? "");
      setPriceText(formatCurrency(combo.comboPrice, currency));
      setHeadline(combo.name);
      setSubheadline(combo.description || "Limited-time value combo deal.");
      const pct =
        combo.originalPrice > combo.comboPrice
          ? Math.round(
              ((combo.originalPrice - combo.comboPrice) / combo.originalPrice) * 100
            )
          : 0;
      setDiscountBadge(pct > 0 ? `SAVE ${pct}%` : "COMBO DEAL");
      setAiImageUrl(null);
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/marketing/bootstrap", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: BootstrapData | null) => {
        if (cancelled || !json) return;
        setData(json);
        const itemId = searchParams.get("itemId");
        const comboId = searchParams.get("comboId");
        const tplId = searchParams.get("templateId");

        if (tplId) {
          const tpl = MARKETING_TEMPLATES.find((t) => t.id === tplId);
          if (tpl) {
            setStyleId(tpl.styleId);
            setPlatformId(tpl.platformId);
            setHeadline(tpl.headline);
            setSubheadline(tpl.subheadline);
            setCta(tpl.cta);
            setDiscountBadge(tpl.discountBadge);
          }
        }

        if (itemId) {
          const found = json.menuItems.find((m) => m.id === itemId);
          if (found) applyItem(found, json.restaurant.currency);
        } else if (comboId) {
          const found = json.combos.find((c) => c.id === comboId);
          if (found) applyCombo(found, json.restaurant.currency);
        } else if (json.menuItems[0]) {
          applyItem(json.menuItems[0], json.restaurant.currency);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [searchParams, applyItem, applyCombo]);

  const handleGenerateCaption = async () => {
    if (!data) return;
    setGeneratingCap(true);
    setCaptionNote(null);
    try {
      const res = await fetch("/api/marketing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "caption",
          provider,
          language,
          restaurantName: data.restaurant.name,
          productName,
          priceText,
          description: productDesc,
          discountBadge,
          contactPhone: data.restaurant.phone ?? undefined,
          orderUrl: data.orderUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Caption generation failed",
          description: json?.error?.message ?? "Please retry.",
        });
        return;
      }
      setCaption(json.caption ?? "");
      if (json.note) setCaptionNote(json.note);
      toast({
        variant: "success",
        title: json.isLiveAi
          ? `Caption generated (${json.providerUsed})`
          : "Template caption ready",
      });
    } finally {
      setGeneratingCap(false);
    }
  };

  const handleGenerateAiImage = async () => {
    if (!data) return;
    setGeneratingImg(true);
    try {
      const prompt =
        `Professional commercial restaurant advertisement background photo for "${productName}" ` +
        `at "${data.restaurant.name}". ${style.promptHint} No text, no logos, clean negative space for typography.`;
      const size =
        platform.height > platform.width
          ? "1024x1536"
          : platform.width > platform.height
            ? "1536x1024"
            : "1024x1024";
      const res = await fetch("/api/marketing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "image", provider, prompt, size }),
      });
      const json = await res.json();
      if (!res.ok || !json?.imageUrl) {
        toast({
          variant: "error",
          title: "AI image unavailable",
          description: json?.error?.message ?? "Check OPENAI_API_KEY / GEMINI_API_KEY in .env.",
        });
        return;
      }
      setAiImageUrl(json.imageUrl);
      toast({
        variant: "success",
        title: `AI image generated via ${json.providerUsed}`,
      });
    } finally {
      setGeneratingImg(false);
    }
  };

  const handleSaveDesign = () => {
    const entry: SavedMarketingDesign = {
      id: `dsn-${Date.now()}`,
      name: designName.trim() || productName,
      productName,
      productImage,
      priceText,
      styleId,
      platformId,
      headline,
      subheadline,
      cta,
      discountBadge,
      caption,
      aiImageUrl,
      showLogo,
      showPrice,
      showQr,
      showContact,
      updatedAt: new Date().toISOString(),
    };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const list = raw ? (JSON.parse(raw) as SavedMarketingDesign[]) : [];
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([entry, ...list].slice(0, 30)));
      toast({ variant: "success", title: `Saved "${entry.name}" to My Designs` });
    } catch {
      toast({ variant: "error", title: "Could not save design locally" });
    }
  };

  const handleExportPng = () => {
    if (!data) return;
    const canvas = document.createElement("canvas");
    canvas.width = platform.width;
    canvas.height = platform.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, style.bgFrom);
    grad.addColorStop(1, style.bgTo);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Accent glow bar
    ctx.fillStyle = style.accent;
    ctx.fillRect(0, 0, canvas.width, 18);

    // Badge
    if (discountBadge) {
      ctx.fillStyle = style.badgeBg;
      ctx.fillRect(64, 72, Math.max(220, discountBadge.length * 22 + 48), 58);
      ctx.fillStyle = style.badgeText;
      ctx.font = "bold 30px sans-serif";
      ctx.fillText(discountBadge, 88, 111);
    }

    // Headline
    ctx.fillStyle = style.textColor;
    ctx.font = "bold 76px sans-serif";
    ctx.fillText(headline.slice(0, 28), 64, 240);

    // Subheadline
    ctx.fillStyle = style.mutedColor;
    ctx.font = "34px sans-serif";
    ctx.fillText(subheadline.slice(0, 56), 64, 305);

    // Price badge
    if (showPrice && priceText) {
      ctx.fillStyle = style.accent;
      ctx.fillRect(64, canvas.height - 260, 360, 100);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 52px sans-serif";
      ctx.fillText(priceText, 92, canvas.height - 193);
    }

    // Footer brand + CTA
    ctx.fillStyle = style.textColor;
    ctx.font = "bold 36px sans-serif";
    ctx.fillText(data.restaurant.name, 64, canvas.height - 96);
    if (showContact && data.restaurant.phone) {
      ctx.fillStyle = style.mutedColor;
      ctx.font = "28px sans-serif";
      ctx.fillText(data.restaurant.phone, 64, canvas.height - 54);
    }

    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `${(designName || "tableos-post").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${platform.width}x${platform.height}.png`;
    link.click();
    toast({
      variant: "success",
      title: `Exported ${platform.width}×${platform.height} PNG`,
    });
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="h-96 animate-pulse rounded-2xl bg-white border border-zinc-200 lg:col-span-3" />
        <div className="h-96 animate-pulse rounded-2xl bg-white border border-zinc-200 lg:col-span-6" />
        <div className="h-96 animate-pulse rounded-2xl bg-white border border-zinc-200 lg:col-span-3" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
        Connect your restaurant workspace database to launch the AI Marketing Studio.
      </div>
    );
  }

  const aspectRatio = platform.width / platform.height;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
          <input
            type="text"
            value={designName}
            onChange={(e) => setDesignName(e.target.value)}
            className="h-9 min-w-0 flex-1 max-w-xs rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-bold text-zinc-900 outline-none focus:border-amber-500"
          />
          <Badge variant={data.providers.anyConfigured ? "success" : "warning"}>
            {data.providers.anyConfigured ? "AI Live Ready" : "Canvas Mode (No API Key)"}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleSaveDesign}
            leftIcon={<Save className="h-3.5 w-3.5" />}
          >
            Save Draft
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={generatingImg}
            onClick={() => void handleGenerateAiImage()}
            leftIcon={
              generatingImg ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5 text-amber-600" />
              )
            }
          >
            Generate AI Image
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={handleExportPng}
            leftIcon={<Download className="h-3.5 w-3.5" />}
          >
            Export PNG
          </Button>
        </div>
      </div>

      {/* 3-Panel Studio Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT PANEL — Creation Controls */}
        <div className="lg:col-span-3 space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs text-xs">
          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-zinc-500">
              Select Dish / Combo
            </label>
            <select
              value={selectedSource}
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith("item:")) {
                  const found = data.menuItems.find((m) => `item:${m.id}` === val);
                  if (found) applyItem(found, data.restaurant.currency);
                } else if (val.startsWith("combo:")) {
                  const found = data.combos.find((c) => `combo:${c.id}` === val);
                  if (found) applyCombo(found, data.restaurant.currency);
                }
              }}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 outline-none focus:border-amber-500"
            >
              <optgroup label="Menu Dishes">
                {data.menuItems.map((m) => (
                  <option key={m.id} value={`item:${m.id}`}>
                    {m.name} — {formatCurrency(m.basePrice, data.restaurant.currency)}
                  </option>
                ))}
              </optgroup>
              {data.combos.length > 0 && (
                <optgroup label="Combo Deals">
                  {data.combos.map((c) => (
                    <option key={c.id} value={`combo:${c.id}`}>
                      {c.name} — {formatCurrency(c.comboPrice, data.restaurant.currency)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-zinc-500">
              Platform Size
            </label>
            <select
              value={platformId}
              onChange={(e) => setPlatformId(e.target.value)}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 outline-none focus:border-amber-500"
            >
              {PLATFORM_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.width}×{p.height})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-bold uppercase tracking-wider text-zinc-500">
              AI Provider
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as "auto" | "openai" | "gemini")}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 outline-none focus:border-amber-500"
            >
              <option value="auto">Auto Select</option>
              <option value="openai">
                OpenAI ({data.providers.openai.configured ? "Ready" : "Key Missing"})
              </option>
              <option value="gemini">
                Google Gemini ({data.providers.gemini.configured ? "Ready" : "Key Missing"})
              </option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1 font-bold uppercase tracking-wider text-zinc-500">
              <Palette className="h-3.5 w-3.5" />
              Visual Style
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {DESIGN_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStyleId(st.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-xl border p-1.5 text-left transition-all cursor-pointer",
                    styleId === st.id
                      ? "border-amber-600 ring-1 ring-amber-500"
                      : "border-zinc-200 hover:border-zinc-300"
                  )}
                >
                  <span
                    className="h-5 w-5 shrink-0 rounded-md border border-black/10"
                    style={{
                      background: `linear-gradient(135deg, ${st.bgFrom}, ${st.bgTo})`,
                    }}
                  />
                  <span className="truncate text-[10px] font-semibold text-zinc-800">
                    {st.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-zinc-100 pt-3">
            <p className="font-bold uppercase tracking-wider text-zinc-500">
              Elements on Poster
            </p>
            {[
              { label: "Restaurant Logo", checked: showLogo, set: setShowLogo },
              { label: "Price Badge", checked: showPrice, set: setShowPrice },
              { label: "Ordering QR Code", checked: showQr, set: setShowQr },
              { label: "Phone & Hours", checked: showContact, set: setShowContact },
            ].map((item) => (
              <label
                key={item.label}
                className="flex items-center justify-between text-zinc-700 cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.set(e.target.checked)}
                  className="h-3.5 w-3.5 accent-amber-600"
                />
              </label>
            ))}
          </div>
        </div>

        {/* CENTER PANEL — Live Advertisement Canvas */}
        <div className="lg:col-span-6 flex flex-col items-center justify-between rounded-2xl border border-zinc-200 bg-zinc-100/80 p-4 min-h-[520px]">
          <div className="mb-2 flex w-full items-center justify-between text-[11px] font-semibold text-zinc-500">
            <span>
              {platform.label} · {platform.width} × {platform.height}px ({platform.ratioLabel})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}
                className="rounded-lg border border-zinc-200 bg-white p-1 hover:bg-zinc-50 cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-10 text-center">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.2, Number((z + 0.1).toFixed(1))))}
                className="rounded-lg border border-zinc-200 bg-white p-1 hover:bg-zinc-50 cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 w-full items-center justify-center overflow-auto p-2">
            <div
              ref={exportCanvasRef}
              className="relative flex flex-col justify-between overflow-hidden rounded-2xl p-6 shadow-2xl transition-all"
              style={{
                width: `${Math.round((aspectRatio >= 1 ? 460 : 340) * zoom)}px`,
                aspectRatio: `${platform.width} / ${platform.height}`,
                background: aiImageUrl
                  ? `url(${aiImageUrl}) center/cover no-repeat`
                  : `linear-gradient(145deg, ${style.bgFrom}, ${style.bgTo})`,
                color: style.textColor,
              }}
            >
              {aiImageUrl && (
                <div className="pointer-events-none absolute inset-0 bg-black/45" />
              )}

              {/* Top Row: Badge + Logo */}
              <div className="relative z-10 flex items-start justify-between gap-2">
                {discountBadge ? (
                  <span
                    className="rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider shadow-sm"
                    style={{ backgroundColor: style.badgeBg, color: style.badgeText }}
                  >
                    {discountBadge}
                  </span>
                ) : (
                  <span />
                )}
                {showLogo && (
                  <div className="flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-1 backdrop-blur-xs">
                    {data.restaurant.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={data.restaurant.logoUrl}
                        alt=""
                        className="h-4 w-4 rounded-full object-cover"
                      />
                    ) : (
                      <UtensilsCrossed className="h-3 w-3 text-amber-400" />
                    )}
                    <span className="text-[10px] font-bold text-white truncate max-w-[110px]">
                      {data.restaurant.name}
                    </span>
                  </div>
                )}
              </div>

              {/* Center: Headline + Dish Photo */}
              <div className="relative z-10 my-auto flex flex-col items-center text-center gap-3 py-3">
                <h2 className="text-xl sm:text-2xl font-black leading-tight tracking-tight drop-shadow-xs">
                  {headline}
                </h2>
                <p
                  className="text-[11px] max-w-[90%] leading-snug"
                  style={{ color: style.mutedColor }}
                >
                  {subheadline}
                </p>

                {productImage && !aiImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={productImage}
                    alt={productName}
                    className="h-36 w-36 rounded-2xl border-2 border-white/25 object-cover shadow-xl"
                  />
                ) : !aiImageUrl ? (
                  <div className="flex h-28 w-28 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
                    <ImagePlus className="h-8 w-8 opacity-60" />
                  </div>
                ) : null}

                {showPrice && priceText && (
                  <div
                    className="rounded-xl px-4 py-1.5 text-base font-black shadow-md"
                    style={{ backgroundColor: style.accent, color: "#fff" }}
                  >
                    {priceText}
                  </div>
                )}
              </div>

              {/* Footer: CTA + Contact + QR */}
              <div className="relative z-10 flex items-end justify-between gap-2 pt-2 border-t border-white/15">
                <div className="space-y-0.5 text-left">
                  <span
                    className="inline-block rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase"
                    style={{ backgroundColor: style.badgeBg, color: style.badgeText }}
                  >
                    {cta}
                  </span>
                  {showContact && data.restaurant.phone && (
                    <p className="text-[10px] opacity-85 pt-0.5">
                      {data.restaurant.phone}
                    </p>
                  )}
                </div>
                {showQr && data.qrDataUrl && (
                  <div className="flex flex-col items-center rounded-lg bg-white p-1 shadow-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={data.qrDataUrl}
                      alt="Order QR"
                      className="h-12 w-12"
                    />
                    <span className="flex items-center gap-0.5 text-[7px] font-bold text-zinc-800">
                      <QrCode className="h-2 w-2" />
                      SCAN TO ORDER
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT PANEL — Text Properties & AI Caption Generator */}
        <div className="lg:col-span-3 space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs text-xs">
          <div className="space-y-2.5">
            <p className="font-bold uppercase tracking-wider text-zinc-500">
              Poster Copy
            </p>
            <input
              type="text"
              value={discountBadge}
              onChange={(e) => setDiscountBadge(e.target.value)}
              placeholder="Badge (e.g. SAVE 20%)"
              className="h-9 w-full rounded-xl border border-zinc-200 px-3 outline-none focus:border-amber-500"
            />
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Main Headline"
              className="h-9 w-full rounded-xl border border-zinc-200 px-3 font-semibold outline-none focus:border-amber-500"
            />
            <textarea
              rows={2}
              value={subheadline}
              onChange={(e) => setSubheadline(e.target.value)}
              placeholder="Subheadline"
              className="w-full rounded-xl border border-zinc-200 p-2.5 outline-none focus:border-amber-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                placeholder="PKR 950"
                className="h-9 rounded-xl border border-zinc-200 px-2.5 outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={cta}
                onChange={(e) => setCta(e.target.value)}
                placeholder="Order Now"
                className="h-9 rounded-xl border border-zinc-200 px-2.5 outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="space-y-2.5 border-t border-zinc-100 pt-3">
            <div className="flex items-center justify-between">
              <p className="font-bold uppercase tracking-wider text-zinc-500">
                AI Caption Writer
              </p>
              <select
                value={language}
                onChange={(e) =>
                  setLanguage(e.target.value as "english" | "roman_urdu" | "urdu")
                }
                className="h-7 rounded-lg border border-zinc-200 bg-white px-2 text-[11px]"
              >
                <option value="english">English</option>
                <option value="roman_urdu">Roman Urdu</option>
                <option value="urdu">Urdu</option>
              </select>
            </div>

            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              isLoading={generatingCap}
              onClick={() => void handleGenerateCaption()}
              leftIcon={<Sparkles className="h-3.5 w-3.5" />}
            >
              Generate Caption
            </Button>

            <textarea
              rows={5}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Your English, Urdu, or Roman Urdu social media caption will appear here..."
              className="w-full rounded-xl border border-zinc-200 p-2.5 text-[11px] outline-none focus:border-amber-500"
            />
            {captionNote && (
              <p className="text-[10px] text-amber-700">{captionNote}</p>
            )}
            {caption && (
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                leftIcon={<Copy className="h-3.5 w-3.5" />}
                onClick={() => {
                  void navigator.clipboard.writeText(caption);
                  toast({ variant: "success", title: "Caption copied!" });
                }}
              >
                Copy Caption
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
