import { z } from "zod";
import { asRecord } from "@/lib/cx/complaint-settings";
import { DESCRIPTION_LIMIT, MAX_CUISINES, TITLE_LIMIT } from "@/lib/seo/text";


export interface RestaurantSeoSettings {
  publicProfileEnabled: boolean;
  allowIndexing: boolean;
  autoGenerate: boolean;
  customTitle: string;
  customDescription: string;
  cuisines: string[];
  city: string;
  area: string;
  googleMapsUrl: string;
  socialImageUrl: string;
  instagramUrl: string;
  facebookUrl: string;
}

const hostOf = (value: string) => (URL.canParse(value) ? new URL(value).hostname.toLowerCase().replace(/^www\./, "") : "");
const isHttps = (value: string) => URL.canParse(value) && new URL(value).protocol === "https:";

const GOOGLE_MAPS = /^(maps\.app\.goo\.gl|goo\.gl|maps\.google(\.[a-z]{2,3}){1,2}|google(\.[a-z]{2,3}){1,2})$/;
const isGoogleMaps = (value: string) =>
  isHttps(value) && GOOGLE_MAPS.test(hostOf(value)) && (!/^(google|goo)\./.test(hostOf(value)) || new URL(value).pathname.startsWith("/maps"));
const isOn = (domain: string) => (value: string) => isHttps(value) && (hostOf(value) === domain || hostOf(value).endsWith(`.${domain}`));
/** Social networks cannot show SVG pictures. */
const isShareImage = (value: string) => (isHttps(value) || /^\/[\w-]/.test(value)) && !/\.svg($|\?)/i.test(value);

const link = (max: number, valid: (value: string) => boolean, message: string) =>
  z.string().trim().max(max).refine((value) => !value || valid(value), message);

const oneLine = (max: number) => z.string().trim().max(max).transform((value) => value.replace(/\s+/g, " "));

export const seoSettingsSchema = z.object({
  publicProfileEnabled: z.boolean(),
  allowIndexing: z.boolean(),
  autoGenerate: z.boolean(),
  customTitle: oneLine(TITLE_LIMIT),
  customDescription: oneLine(DESCRIPTION_LIMIT),
  cuisines: z.array(oneLine(40).pipe(z.string().min(1))).max(MAX_CUISINES)
    .transform((list) => list.filter((name, i) => list.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === i)),
  city: oneLine(60),
  area: oneLine(80),
  googleMapsUrl: link(500, isGoogleMaps, "Paste the link from Google Maps (Share, then Copy link)."),
  socialImageUrl: link(500, isShareImage, "Use a JPG, PNG or WebP picture with an https:// address."),
  instagramUrl: link(200, isOn("instagram.com"), "Paste your Instagram page link, starting with https://instagram.com/"),
  facebookUrl: link(200, isOn("facebook.com"), "Paste your Facebook page link, starting with https://facebook.com/"),
});

export const DEFAULT_SEO_SETTINGS: RestaurantSeoSettings = {
  publicProfileEnabled: true,
  allowIndexing: true,
  autoGenerate: true,
  customTitle: "",
  customDescription: "",
  cuisines: [],
  city: "",
  area: "",
  googleMapsUrl: "",
  socialImageUrl: "",
  instagramUrl: "",
  facebookUrl: "",
};

/** Saved values that are missing or no longer valid fall back to their defaults, one by one. */
export function parseSeoSettings(alertThresholds: unknown): RestaurantSeoSettings {
  const saved = asRecord(asRecord(alertThresholds).seo);
  const entries = Object.entries(seoSettingsSchema.shape).map(([key, field]) => {
    const parsed = field.safeParse(saved[key]);
    return [key, parsed.success ? parsed.data : DEFAULT_SEO_SETTINGS[key as keyof RestaurantSeoSettings]];
  });
  return Object.fromEntries(entries) as RestaurantSeoSettings;
}

/** Addresses this restaurant used before. They keep leading to it for ever, because they are printed on QR codes. */
export function formerSlugsOf(alertThresholds: unknown): string[] {
  const saved = asRecord(alertThresholds).formerSlugs;
  return Array.isArray(saved) ? saved.filter((slug): slug is string => typeof slug === "string") : [];
}

/** The restaurant's description is kept with its other details, and may be edited here too. */
export const seoChangeSchema = seoSettingsSchema.partial().extend({ description: z.string().trim().max(500).optional() });
