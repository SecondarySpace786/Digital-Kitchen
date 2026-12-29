"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import { offlineCaption } from "@/lib/marketing/offline";
import type { Part, Transform } from "@/lib/marketing/prompts";
import {
  aspectRatioFor,
  type CaptionPack, type DesignData, type ImageMode, type Language, type MarketingStatus, type ProductFacts,
  type StudioCaption, type StudioImage,
} from "@/lib/marketing/studio";
import { MARKETING_TEMPLATES, PLATFORM_PRESETS } from "@/lib/marketing/templates";
import { formatCurrency } from "@/lib/utils";
import { marketingApi, newRequestId, StudioError } from "./api";

interface MenuProduct {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
}

export interface Bootstrap {
  restaurant: { name: string; logoUrl: string | null; phone: string | null; address: string | null; currency: string };
  orderUrl: string;
  status: MarketingStatus;
  menuItems: Array<MenuProduct & { basePrice: number }>;
  combos: Array<MenuProduct & { comboPrice: number; originalPrice: number }>;
}

export interface Failure {
  title: string;
  message: string;
  retry: () => void;
  offline?: boolean;
}

export type TextField = "headline" | "description" | "instagram" | "facebook" | "whatsapp" | "cta";

const EMPTY: DesignData = {
  source: "", productName: "", productImage: null, priceText: "", discountBadge: "", headline: "", subheadline: "",
  cta: "Order Now", styleId: "orange_black", platformId: "ig_square", language: "english", imageMode: "advertise",
  customPrompt: "", showLogo: true, showPrice: true, showQr: true, showContact: true, showPhoto: true,
  phone: "", address: "", orderUrl: "", caption: null, captionSource: "manual", captionModel: null,
  imageModel: null, imageHistory: [],
};

const EMPTY_PACK: CaptionPack = {
  headline: "", description: "", instagram: "", facebook: "", whatsapp: "", cta: "", hashtags: [], slogans: [], alternatives: [],
};

/** The dish or combo fields of a design. Old copy and images belong to the old product. */
function productFields(data: Bootstrap, source: string): Partial<DesignData> {
  const [type, id] = source.split(":");
  const currency = data.restaurant.currency;
  const item = type === "item" ? data.menuItems.find((m) => m.id === id) : undefined;
  const combo = type === "combo" ? data.combos.find((c) => c.id === id) : undefined;
  const product = item ?? combo;
  if (!product) return {};
  const saving = combo && combo.originalPrice > combo.comboPrice
    ? Math.round((1 - combo.comboPrice / combo.originalPrice) * 100)
    : 0;
  return {
    source,
    productName: product.name,
    productImage: product.imageUrl,
    priceText: formatCurrency(item ? item.basePrice : combo!.comboPrice, currency),
    discountBadge: saving > 0 ? `SAVE ${saving}%` : "",
    headline: product.name,
    subheadline: product.description ?? "",
    showPhoto: true,
    caption: null,
    captionSource: "manual",
    imageHistory: [],
  };
}

export function useStudio() {
  const { toast } = useToast();
  const params = useSearchParams();
  const [data, setData] = useState<Bootstrap | null>(null);
  const [loadError, setLoadError] = useState("");
  const [design, setDesign] = useState<DesignData>(EMPTY);
  const [designId, setDesignId] = useState<string>();
  const [name, setName] = useState("Untitled promo");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [unverified, setUnverified] = useState<string[]>([]);
  // Earlier wording in another language pulls the next caption into that language.
  const captionLanguage = useRef("");

  const patch = useCallback((changes: Partial<DesignData>) => setDesign((d) => ({ ...d, ...changes })), []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const boot = await marketingApi<Bootstrap>("bootstrap");
      const savedId = params.get("designId");
      const saved = savedId
        ? await marketingApi<{ id: string; name: string; data: DesignData; imageUrl: string | null }>(`designs/${savedId}`)
        : null;
      if (cancelled) return;
      setData(boot);
      if (saved) {
        setDesign({ ...EMPTY, ...saved.data });
        setDesignId(saved.id);
        setName(saved.name);
        setImageUrl(saved.imageUrl);
        return;
      }
      const source = params.get("itemId")
        ? `item:${params.get("itemId")}`
        : params.get("comboId")
          ? `combo:${params.get("comboId")}`
          : boot.menuItems[0] ? `item:${boot.menuItems[0].id}` : "";
      const product = productFields(boot, source);
      const template = MARKETING_TEMPLATES.find((t) => t.id === params.get("templateId"));
      setDesign({
        ...EMPTY,
        phone: boot.restaurant.phone ?? "",
        address: boot.restaurant.address ?? "",
        orderUrl: boot.orderUrl,
        ...product,
        // A template sets the look and wording, never a price or discount.
        ...(template && {
          styleId: template.styleId, platformId: template.platformId,
          headline: template.headline, subheadline: template.subheadline, cta: template.cta,
        }),
      });
      setName(`${product.productName ?? "New"} promo`);
    };
    load().catch((error: Error) => !cancelled && setLoadError(error.message));
    return () => {
      cancelled = true;
    };
  }, [params]);

  const refreshStatus = () =>
    marketingApi<MarketingStatus>("status")
      .then((status) => setData((d) => d && { ...d, status }))
      .catch(() => {});

  /** Runs one action at a time and keeps the failure on screen until retried. */
  async function run(label: string, title: string, action: () => Promise<void>, offline = false) {
    if (busy) return;
    setBusy(label);
    setFailure(null);
    try {
      await action();
    } catch (error) {
      const message = error instanceof StudioError ? error.message : "Something went wrong. Try again.";
      setFailure({ title, message, offline, retry: () => void run(label, title, action, offline) });
    } finally {
      setBusy("");
      void refreshStatus();
    }
  }

  const facts = (d: DesignData): ProductFacts => {
    const [type, id] = d.source.split(":");
    const product = type === "combo" ? data?.combos.find((c) => c.id === id) : data?.menuItems.find((m) => m.id === id);
    return {
      restaurantName: data?.restaurant.name ?? "",
      productName: d.productName,
      priceText: d.priceText,
      description: (product?.description ?? "").slice(0, 600),
      discountBadge: d.discountBadge,
    };
  };

  const requestCaption = async () => {
    const reply = await marketingApi<StudioCaption>("generate", {
      mode: "caption", requestId: newRequestId(), facts: facts(design), language: design.language,
      avoid: design.caption && captionLanguage.current === design.language ? `${design.caption.headline}\n${design.caption.instagram}`.slice(0, 600) : undefined,
    });
    captionLanguage.current = design.language;
    patch({ caption: reply.pack, captionModel: reply.model, captionSource: reply.simulated ? "simulated" : "gemini" });
    setUnverified(reply.unverified);
  };

  const requestImage = async (
    d: DesignData,
    options: { mode?: ImageMode; custom?: string; variation?: number; referenceUrl?: string | null } = {},
  ) => {
    const platform = PLATFORM_PRESETS.find((p) => p.id === d.platformId) ?? PLATFORM_PRESETS[0];
    const mode = options.mode ?? d.imageMode;
    // A photo held in the menu is read by the server; only the other cases send an address.
    const reference = mode === "edit" ? imageUrl : d.source ? null : d.productImage;
    const reply = await marketingApi<StudioImage>("generate", {
      mode: "image",
      requestId: newRequestId(),
      facts: facts(d),
      imageMode: mode,
      styleId: d.styleId,
      aspectRatio: aspectRatioFor(platform.width, platform.height),
      custom: options.custom ?? d.customPrompt,
      variation: options.variation,
      source: d.source,
      referenceUrl: options.referenceUrl ?? reference,
    });
    setImageUrl(reply.imageUrl);
    setDesign((current) => ({
      ...current,
      imageModel: reply.model,
      showPhoto: mode === "background",
      imageHistory: reply.imageUrl.startsWith("data:")
        ? current.imageHistory
        : [{ url: reply.imageUrl, model: reply.model, createdAt: new Date().toISOString() }, ...current.imageHistory].slice(0, 30),
    }));
    if (reply.warning) toast({ variant: "error", title: "Image not stored", description: reply.warning });
  };

  const requestText = async (text: string, action: Transform, part?: Part) => {
    const reply = await marketingApi<{ text: string; model: string; simulated: boolean; unverified: string[] }>("generate", {
      mode: "transform", requestId: newRequestId(), facts: facts(design), language: design.language, text, action, part,
    });
    setUnverified(reply.unverified);
    return reply;
  };

  const transform = (field: TextField, action: Transform, current: string) =>
    run(`${field}:${action}`, "Text could not be updated", async () => {
      const reply = await requestText(current, action);
      setDesign((d) => ({ ...d, ...(d.caption && { caption: { ...d.caption, [field]: reply.text } }) }));
    });

  /** Writes one part of the caption. `toPoster` also puts a headline straight on the poster. */
  const generatePart = (part: Part, toPoster = false) =>
    run(`part:${part}`, "Text could not be generated", async () => {
      const current = part === "hashtags" ? design.caption?.hashtags.join(" ") : design.caption?.[part];
      const reply = await requestText(current ?? "", "regenerate", part);
      const value = part === "hashtags" ? reply.text.split(/\s+/).filter((tag) => tag.startsWith("#")) : reply.text;
      setDesign((d) => ({
        ...d,
        caption: { ...(d.caption ?? EMPTY_PACK), [part]: value },
        captionModel: reply.model,
        // Editing one part does not relabel an offline or demo caption.
        captionSource: d.caption ? d.captionSource : reply.simulated ? "simulated" : "gemini",
        ...(toPoster && part === "headline" && { headline: reply.text.slice(0, 120) }),
      }));
    });

  const applyToPoster = () => {
    const pack = design.caption;
    if (!pack) return;
    patch({
      headline: pack.headline.slice(0, 120) || design.headline,
      subheadline: pack.description.slice(0, 300) || design.subheadline,
      cta: pack.cta.slice(0, 60) || design.cta,
    });
    toast({ variant: "success", title: "Applied to poster" });
  };

  const imageAction = (count = 1) =>
    run("image", "Image generation failed", async () => {
      for (let i = 0; i < count; i++) await requestImage(design, { variation: i });
    });

  const autoPost = () =>
    run("auto", "Caption generation failed", async () => {
      const reply = await marketingApi<{ pack: CaptionPack; visualDirection: string; model: string; simulated: boolean; unverified: string[] }>(
        "generate",
        { mode: "auto_post", requestId: newRequestId(), facts: facts(design), language: design.language, styleId: design.styleId },
      );
      const next: DesignData = {
        ...design,
        headline: reply.pack.headline.slice(0, 120),
        subheadline: reply.pack.description.slice(0, 300),
        cta: reply.pack.cta.slice(0, 60),
        caption: reply.pack,
        captionModel: reply.model,
        captionSource: reply.simulated ? "simulated" : "gemini",
      };
      captionLanguage.current = design.language;
      setDesign(next);
      setUnverified(reply.unverified);
      if (!data?.status.imagesEnabled) return;
      // An image problem must not look like a caption problem.
      const custom = [reply.visualDirection, design.customPrompt].filter(Boolean).join(" ").slice(0, 600);
      await requestImage(next, { mode: "advertise", custom }).catch((error: Error) =>
        setFailure({ title: "Captions are ready, the image is not", message: error.message, retry: () => void imageAction() }),
      );
    });

  const save = () =>
    run("save", "Design was not saved", async () => {
      const saved = await marketingApi<{ id: string; imageUrl: string | null }>("designs", {
        id: designId, name: name.trim() || design.productName || "Untitled promo", data: design, imageUrl,
      });
      setDesignId(saved.id);
      setImageUrl(saved.imageUrl);
      toast({ variant: "success", title: "Design saved" });
    });

  return {
    data, loadError, design, patch, name, setName, imageUrl, setImageUrl, busy, failure, setFailure, unverified,
    selectProduct: (source: string) => {
      if (!data) return;
      const fields = productFields(data, source);
      patch(fields);
      setName(`${fields.productName} promo`);
      setImageUrl(null);
      setDesignId(undefined);
      setUnverified([]);
    },
    autoPost,
    save,
    transform,
    generatePart,
    applyToPoster,
    generateCaption: () => run("caption", "Caption generation failed", requestCaption, true),
    generateImage: imageAction,
    regenerateBackground: () => run("image", "Background generation failed", () => requestImage(design, { mode: "background" })),
    generateSimilar: () =>
      run("image", "Similar design failed", async () => {
        await requestImage(design, {
          mode: "edit",
          custom: "Make a similar advertisement photo in the same style with a different camera angle and arrangement.",
        });
        setDesignId(undefined);
        setName((n) => `${n} (similar)`);
      }),
    useOfflineTemplate: () => {
      const pack = offlineCaption(facts(design), design.language as Language);
      patch({ caption: pack, captionSource: "offline", captionModel: null });
      setFailure(null);
      setUnverified([]);
    },
  };
}

export type Studio = ReturnType<typeof useStudio>;
