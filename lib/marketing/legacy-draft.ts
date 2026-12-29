import type { DesignData } from "./studio";
import type { SavedMarketingDesign } from "./templates";

/** Converts a draft saved in the browser by the earlier studio. */
export function fromBrowserDraft(draft: SavedMarketingDesign) {
  const data: DesignData = {
    source: "",
    productName: draft.productName,
    productImage: draft.productImage,
    priceText: draft.priceText,
    discountBadge: draft.discountBadge,
    headline: draft.headline,
    subheadline: draft.subheadline,
    cta: draft.cta,
    styleId: draft.styleId,
    platformId: draft.platformId,
    language: "english",
    imageMode: "advertise",
    customPrompt: "",
    showLogo: draft.showLogo,
    showPrice: draft.showPrice,
    showQr: draft.showQr,
    showContact: draft.showContact,
    showPhoto: !draft.aiImageUrl,
    phone: "",
    address: "",
    orderUrl: "",
    caption: draft.caption
      ? {
          headline: draft.headline, description: "", instagram: draft.caption, facebook: "", whatsapp: "",
          cta: draft.cta, hashtags: [], slogans: [], alternatives: [],
        }
      : null,
    captionSource: "manual",
    captionModel: null,
    imageModel: null,
    imageHistory: [],
  };
  // Only data URLs can be checked and stored; other old addresses are left out.
  const imageUrl = draft.aiImageUrl?.startsWith("data:image/") ? draft.aiImageUrl : null;
  return { name: draft.name.slice(0, 120) || "Imported draft", data, imageUrl };
}
