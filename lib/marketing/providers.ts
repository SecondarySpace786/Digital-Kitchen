import "server-only";

export type AiProviderId = "auto" | "openai" | "gemini";

export interface ProviderStatus {
  openai: { configured: boolean; imageModel: string; textModel: string };
  gemini: { configured: boolean; imageModel: string; textModel: string };
  anyConfigured: boolean;
}

export function getMarketingAiProviderStatus(): ProviderStatus {
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  return {
    openai: {
      configured: Boolean(openaiKey),
      imageModel: process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-1",
      textModel: process.env.OPENAI_TEXT_MODEL?.trim() || "gpt-4o-mini",
    },
    gemini: {
      configured: Boolean(geminiKey),
      imageModel:
        process.env.GEMINI_IMAGE_MODEL?.trim() || "imagen-3.0-generate-002",
      textModel: process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-2.0-flash",
    },
    anyConfigured: Boolean(openaiKey || geminiKey),
  };
}

export interface CaptionRequest {
  provider: AiProviderId;
  language: "english" | "roman_urdu" | "urdu";
  restaurantName: string;
  productName: string;
  priceText: string;
  description?: string;
  discountBadge?: string;
  contactPhone?: string;
  orderUrl?: string;
}

export interface CaptionResult {
  caption: string;
  hashtags: string[];
  providerUsed: "openai" | "gemini" | "template";
  isLiveAi: boolean;
  note?: string;
}

function buildTemplateCaption(req: CaptionRequest): CaptionResult {
  const promo = req.discountBadge ? `${req.discountBadge}! ` : "";
  const phoneLine = req.contactPhone ? `\nOrder / Info: ${req.contactPhone}` : "";
  const urlLine = req.orderUrl ? `\nOrder Online: ${req.orderUrl}` : "";

  if (req.language === "roman_urdu") {
    return {
      caption:
        `${promo}${req.restaurantName} ki taraf se fresh & lazeez ${req.productName} — sirf ${req.priceText} mein! ` +
        `${req.description ? `${req.description} ` : ""}Aaj hi apna order book karein ya family ke sath tashreef layein.${phoneLine}${urlLine}`,
      hashtags: [
        "#TableOS",
        "#FoodiePakistan",
        "#DesiFood",
        `#${req.productName.replace(/[^a-zA-Z0-9]/g, "")}`,
      ],
      providerUsed: "template",
      isLiveAi: false,
      note: "Generated using smart offline template (add OPENAI_API_KEY or GEMINI_API_KEY in .env for live AI copy).",
    };
  }

  if (req.language === "urdu") {
    return {
      caption:
        `${promo}${req.restaurantName} پر آج ہی تازہ اور لذیذ ${req.productName} صرف ${req.priceText} میں! ` +
        `ابھی آرڈر کریں یا اپنی فیملی کے ساتھ تشریف لائیں۔${phoneLine}${urlLine}`,
      hashtags: ["#TableOS", "#FoodPakistan", "#FreshFood", "#OrderNow"],
      providerUsed: "template",
      isLiveAi: false,
      note: "Generated using smart offline template (add OPENAI_API_KEY or GEMINI_API_KEY in .env for live AI copy).",
    };
  }

  return {
    caption:
      `${promo}Craving something unforgettable? Enjoy ${req.productName} at ${req.restaurantName} for just ${req.priceText}. ` +
      `${req.description ? `${req.description} ` : ""}Freshly prepared to order — dine in, takeaway, or order online now!${phoneLine}${urlLine}`,
    hashtags: [
      "#TableOS",
      "#FoodLovers",
      "#FreshlyMade",
      `#${req.productName.replace(/[^a-zA-Z0-9]/g, "")}`,
    ],
    providerUsed: "template",
    isLiveAi: false,
    note: "Generated using smart offline template (add OPENAI_API_KEY or GEMINI_API_KEY in .env for live AI copy).",
  };
}

export async function generateMarketingCaption(
  req: CaptionRequest
): Promise<CaptionResult> {
  const status = getMarketingAiProviderStatus();
  const pickOpenAI =
    req.provider === "openai" ||
    (req.provider === "auto" && status.openai.configured);
  const pickGemini =
    req.provider === "gemini" ||
    (req.provider === "auto" && !status.openai.configured && status.gemini.configured);

  const langInstruction =
    req.language === "roman_urdu"
      ? "Write in appetizing, natural Roman Urdu (Urdu written in English alphabet)."
      : req.language === "urdu"
        ? "Write in crisp, appealing Urdu script."
        : "Write in appetizing, punchy English.";

  const prompt =
    `Write a short high-converting social media restaurant post caption (max 55 words) for "${req.productName}" ` +
    `at "${req.restaurantName}", price "${req.priceText}". ` +
    `${req.discountBadge ? `Promo badge: ${req.discountBadge}. ` : ""}` +
    `${req.description ? `Dish description: ${req.description}. ` : ""}` +
    `${req.contactPhone ? `Contact: ${req.contactPhone}. ` : ""}` +
    `${langInstruction} Return plain caption text followed by 4 relevant hashtags on the last line.`;

  if (pickOpenAI && status.openai.configured) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: status.openai.textModel,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 200,
        temperature: 0.75,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      const text: string = json?.choices?.[0]?.message?.content?.trim() ?? "";
      if (text) {
        const hashtags = text.match(/#[a-zA-Z0-9_]+/g) ?? ["#TableOS", "#FoodLovers"];
        return {
          caption: text,
          hashtags,
          providerUsed: "openai",
          isLiveAi: true,
        };
      }
    }
  }

  if (pickGemini && status.gemini.configured) {
    const key = process.env.GEMINI_API_KEY!.trim();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${status.gemini.textModel}:generateContent?key=${encodeURIComponent(
        key
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );
    if (res.ok) {
      const json = await res.json();
      const text: string =
        json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
      if (text) {
        const hashtags = text.match(/#[a-zA-Z0-9_]+/g) ?? ["#TableOS", "#FoodLovers"];
        return {
          caption: text,
          hashtags,
          providerUsed: "gemini",
          isLiveAi: true,
        };
      }
    }
  }

  return buildTemplateCaption(req);
}

export async function generateMarketingImage(params: {
  provider: AiProviderId;
  prompt: string;
  size?: "1024x1024" | "1024x1536" | "1536x1024";
}): Promise<{
  imageUrl: string;
  providerUsed: "openai" | "gemini";
  isLiveAi: true;
}> {
  const status = getMarketingAiProviderStatus();
  const useOpenAI =
    params.provider === "openai" ||
    (params.provider === "auto" && status.openai.configured);
  const useGemini =
    params.provider === "gemini" ||
    (params.provider === "auto" && !status.openai.configured && status.gemini.configured);

  if (useOpenAI) {
    if (!status.openai.configured) {
      throw new Error(
        "OPENAI_API_KEY is not configured in .env. Add your key or use the live Canvas Editor with your existing dish photo."
      );
    }
    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: status.openai.imageModel,
        prompt: params.prompt,
        size: params.size ?? "1024x1024",
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        json?.error?.message ?? `OpenAI image generation failed (${res.status}).`
      );
    }
    const b64 = json?.data?.[0]?.b64_json;
    const url = json?.data?.[0]?.url;
    if (b64) {
      return {
        imageUrl: `data:image/png;base64,${b64}`,
        providerUsed: "openai",
        isLiveAi: true,
      };
    }
    if (url) {
      return { imageUrl: url, providerUsed: "openai", isLiveAi: true };
    }
    throw new Error("OpenAI returned no image payload.");
  }

  if (useGemini) {
    if (!status.gemini.configured) {
      throw new Error(
        "GEMINI_API_KEY is not configured in .env. Add your key or use the live Canvas Editor with your existing dish photo."
      );
    }
    const key = process.env.GEMINI_API_KEY!.trim();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${status.gemini.imageModel}:predict?key=${encodeURIComponent(
        key
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instances: [{ prompt: params.prompt }],
          parameters: { sampleCount: 1 },
        }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        json?.error?.message ?? `Gemini image generation failed (${res.status}).`
      );
    }
    const b64 = json?.predictions?.[0]?.bytesBase64Encoded;
    if (!b64) {
      throw new Error("Gemini returned no image bytes.");
    }
    return {
      imageUrl: `data:image/png;base64,${b64}`,
      providerUsed: "gemini",
      isLiveAi: true,
    };
  }

  throw new Error(
    "No AI image provider configured. Set OPENAI_API_KEY or GEMINI_API_KEY in .env to generate AI images."
  );
}
