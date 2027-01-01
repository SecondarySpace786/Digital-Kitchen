import { getPublicAppUrl } from "@/lib/app-url";

const IS_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i;

/** An address as `https://host`, or null when it cannot be one. */
function originOf(raw: string | null | undefined) {
  const text = raw?.trim();
  if (!text) return null;
  const full = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(full)) return null;
  const { origin } = new URL(full);
  if (IS_LOCAL.test(origin)) return process.env.NODE_ENV === "production" ? null : origin;
  return origin.replace(/^http:/, "https:");
}

/**
 * The public address of the site, used in canonical links, sitemaps and share previews.
 * It follows the domain the site really runs on, so a new domain needs one variable and no code.
 */
export const getSiteUrl = () =>
  originOf(process.env.NEXT_PUBLIC_SITE_URL) ??
  originOf(process.env.SITE_URL) ??
  originOf(getPublicAppUrl()) ??
  "http://localhost:3000";

export function absoluteUrl(path: string) {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${getSiteUrl()}${clean.replace(/\/+$/, "")}`;
}
