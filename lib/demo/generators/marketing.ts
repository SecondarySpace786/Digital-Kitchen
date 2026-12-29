import { SAMPLE_ADS } from "@/lib/marketing/gemini/simulated";
import { offlineCaption } from "@/lib/marketing/offline";
import type { DesignData, Language } from "@/lib/marketing/studio";
import type { GeneratorContext } from "../context";

const LANGUAGES: Language[] = ["english", "roman_urdu", "urdu"];
const STYLES = ["orange_black", "dark_cinematic", "premium_warm"];
const MODEL = "gemini-nano-banana-3";

/** Sample ads, captions and request history. All of it is marked simulated. */
export function marketing(ctx: GeneratorContext) {
  const { world, restaurantId, rng, now } = ctx;
  world.marketingSettings.push({ id: `${restaurantId}_marketing`, restaurantId });
  const dishes = world.menuItem.slice(0, SAMPLE_ADS.length);

  dishes.forEach((dish, index) => {
    const language = LANGUAGES[index % LANGUAGES.length];
    const priceText = `PKR ${Number(dish.basePrice).toLocaleString("en-US")}`;
    const facts = { restaurantName: "Demo restaurant", productName: dish.name, priceText, description: "", discountBadge: "" };
    const caption = offlineCaption(facts, language);
    const data: DesignData = {
      source: `item:${dish.id}`, productName: dish.name, productImage: dish.imageUrl ?? null, priceText,
      discountBadge: "BESTSELLER", headline: dish.name, subheadline: "Freshly prepared to order.", cta: "Order Now",
      styleId: STYLES[index % STYLES.length], platformId: "ig_square", language, imageMode: "advertise", customPrompt: "",
      showLogo: true, showPrice: true, showQr: true, showContact: true, showPhoto: false,
      phone: "", address: "", orderUrl: "", caption, captionSource: "simulated", captionModel: null,
      imageModel: null, imageHistory: [],
    };
    const createdAt = new Date(now.getTime() - (index + 1) * 26 * 3_600_000);
    world.marketingDesign.push({
      id: ctx.id("ad"), restaurantId, name: `${dish.name} promo (sample)`, data: { ...data },
      imageUrl: SAMPLE_ADS[index], createdByName: "Demo Manager", createdAt,
    });
  });

  for (let i = 0; i < 12; i++) {
    const image = i % 3 === 0;
    const failed = i % 5 === 4;
    world.marketingUsage.push({
      id: ctx.id("gen"), restaurantId, requestId: ctx.id("request"), kind: image ? "image" : "caption",
      status: failed ? "FAILED" : "SUCCESS", errorCode: failed ? "RATE_LIMITED" : null,
      model: image ? MODEL : "gemini-3.8-flash", images: image && !failed ? 1 : 0,
      inputTokens: rng.int(200, 600), outputTokens: rng.int(150, 700), estimatedCostUsd: 0, simulated: true,
      createdByName: "Demo Manager", createdAt: new Date(now.getTime() - (i + 1) * 5 * 3_600_000),
    });
  }
}
