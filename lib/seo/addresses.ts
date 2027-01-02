import { slugify } from "@/lib/utils";

/** Words that mean something else in the site's own addresses. */
const RESERVED = new Set([
  "about", "account", "activate", "admin", "api", "app", "assets", "blog", "book", "branches", "contact", "dashboard", "delivery", "demo", "features",
  "forgot-password", "help", "home", "kds", "login", "menu", "null", "pos", "privacy", "r", "register", "reset-password", "restaurants",
  "reviews", "rider", "robots", "settings", "sitemap", "sitemaps", "staff", "static", "support", "table", "tableos", "terms", "track",
  "undefined", "unsubscribe", "workspace", "www",
]);
export const SLUG_MIN = 3;
export const SLUG_MAX = 60;

export const isReserved = (slug: string) => RESERVED.has(slug);

/** Why an address cannot be chosen, in words for the owner. Null when its form is fine. */
export function slugProblem(slug: string): string | null {
  if (slug.length < SLUG_MIN) return `Use at least ${SLUG_MIN} English letters or numbers.`;
  if (slug.length > SLUG_MAX) return `Use at most ${SLUG_MAX} characters.`;
  if (isReserved(slug)) return "This word is used by the system. Choose another one.";
  return null;
}

export const profilePath = (slug: string) => `/restaurants/${slug}`;

/**
 * The id alone finds the dish. The name is there for people, and is left out when it has no English letters.
 * Two hyphens divide them, because a name never has two in a row and an id may contain one.
 */
const DIVIDER = "--";
export const dishPath = (slug: string, dish: { id: string; name: string }) =>
  `${profilePath(slug)}/menu/${[slugify(dish.name).slice(0, 60).replace(/-$/, ""), dish.id].filter(Boolean).join(DIVIDER)}`;
export const dishIdOf = (segment: string) => segment.slice(segment.includes(DIVIDER) ? segment.indexOf(DIVIDER) + DIVIDER.length : 0);

export interface PublicPath {
  slug: string;
  api: boolean;
  /** Everything after the restaurant's name, such as `/t/abc`. */
  rest: string;
  /** Everything before it, such as `/r`. */
  root: string;
}

const PAGE = /^(\/(?:restaurants|delivery|book|reviews|staff|branches|r))\/([^/]+)(\/.*)?$/;
const API = /^(\/api\/public\/r)\/([^/]+)(\/.*)?$/;

/** Finds the restaurant's name in the address of a public page or its data. */
export function readPublicPath(pathname: string): PublicPath | null {
  const api = API.exec(pathname);
  const found = api ?? PAGE.exec(pathname);
  if (!found || pathname.startsWith("/delivery/track/")) return null;
  try {
    return { root: found[1], slug: decodeURIComponent(found[2]), rest: found[3] ?? "", api: !!api };
  } catch {
    return null;
  }
}
