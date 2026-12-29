import type { CaptionPack, Language, ProductFacts } from "./studio";

type Copy = (f: ProductFacts) => Pick<CaptionPack, "headline" | "description" | "instagram" | "cta" | "slogans">;

const price = (f: ProductFacts, sentence: (price: string) => string) => (f.priceText ? sentence(f.priceText) : "");

const english: Copy = (f) => ({
  headline: f.productName,
  description: f.description || `${f.productName}, freshly prepared at ${f.restaurantName}.`,
  instagram: `Craving ${f.productName}? Enjoy it at ${f.restaurantName}${price(f, (p) => ` for ${p}`)}. Dine in, takeaway or order online.`,
  cta: "Order Now",
  slogans: ["Fresh, hot and yours", "Taste it tonight"],
});

const urdu: Copy = (f) => ({
  headline: f.productName,
  description: `${f.restaurantName} پر تازہ اور لذیذ ${f.productName}۔`,
  instagram: `${f.restaurantName} پر آج ہی تازہ اور لذیذ ${f.productName}${price(f, (p) => ` صرف ${p} میں`)}۔ ابھی آرڈر کریں۔`,
  cta: "ابھی آرڈر کریں",
  slogans: ["تازہ، گرم اور لذیذ", "آج ہی چکھیں"],
});

const romanUrdu: Copy = (f) => ({
  headline: f.productName,
  description: `${f.restaurantName} par taaza aur lazeez ${f.productName}.`,
  instagram: `${f.restaurantName} ka taaza ${f.productName}${price(f, (p) => ` sirf ${p} mein`)}! Aaj hi order karein ya family ke saath tashreef layein.`,
  cta: "Abhi Order Karein",
  slogans: ["Taaza, garam aur mazedaar", "Aaj hi try karein"],
});

const join = (a: Copy, b: Copy): Copy => (f) => {
  const [x, y] = [a(f), b(f)];
  return {
    headline: x.headline,
    description: `${x.description}\n${y.description}`,
    instagram: `${x.instagram}\n${y.instagram}`,
    cta: x.cta,
    slogans: [...x.slogans, ...y.slogans],
  };
};

const COPY: Record<Language, Copy> = {
  english,
  urdu,
  roman_urdu: romanUrdu,
  english_urdu: join(english, urdu),
  english_roman_urdu: join(english, romanUrdu),
};

/** Fixed wording for when the user chooses to work without Gemini. */
export function offlineCaption(facts: ProductFacts, language: Language): CaptionPack {
  const copy = COPY[language](facts);
  const tag = facts.productName.replace(/[^\p{L}\p{N}]/gu, "");
  return {
    ...copy,
    facebook: copy.instagram,
    whatsapp: copy.instagram,
    hashtags: [`#${tag}`, "#FoodLovers", "#FreshFood", "#OrderNow"],
    alternatives: copy.slogans,
  };
}

/** Appends the restaurant's own contact details, which are never left to AI. */
export function withContact(
  text: string,
  contact: { priceText?: string; phone?: string; address?: string; orderUrl?: string; hashtags?: string[] },
): string {
  const lines = [
    contact.priceText && !text.includes(contact.priceText) ? `💰 ${contact.priceText}` : "",
    contact.phone && `📞 ${contact.phone}`,
    contact.address && `📍 ${contact.address}`,
    contact.orderUrl && `🛒 ${contact.orderUrl}`,
  ].filter(Boolean);
  return [text.trim(), lines.join("\n"), contact.hashtags?.join(" ")].filter(Boolean).join("\n\n");
}
