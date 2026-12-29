/**
 * Pure, segment-aware navigation route matching & breadcrumb utilities.
 * Ensures at most ONE sidebar destination is active at any pathname.
 */

export interface MatchableNavItem {
  href: string;
  label: string;
  section?: string;
}

/**
 * Strips query parameters, hash fragments, and trailing slashes (except root "/").
 */
export function normalizeRoutePath(raw: string | null | undefined): string {
  if (!raw) return "/";
  const noQuery = raw.split("?")[0].split("#")[0].trim();
  if (!noQuery || noQuery === "/") return "/";
  return noQuery.replace(/\/+$/, "") || "/";
}

/**
 * Segment-aware prefix match: "/dashboard/menu" matches "/dashboard/menu" and
 * "/dashboard/menu/123", but NEVER "/dashboard/menu-extra".
 */
export function isSegmentPrefix(pathname: string, candidateHref: string): boolean {
  const path = normalizeRoutePath(pathname);
  const candidate = normalizeRoutePath(candidateHref);
  if (candidate === "/") return path === "/";
  return path === candidate || path.startsWith(`${candidate}/`);
}

/**
 * Exact-only hub routes that should never steal active state from sibling/child pages
 * when another route isn't registered for that exact child.
 */
const EXACT_ONLY_ROOTS = new Set([
  "/dashboard",
  "/admin",
  "/dashboard/marketing",
  "/dashboard/workforce",
  "/dashboard/finance",
  "/dashboard/inventory",
]);

/**
 * Finds the single best-matching nav item for the given pathname.
 * Priority:
 *  1. Exact normalized match
 *  2. Longest segment-aware prefix match (excluding exact-only roots)
 */
export function findActiveNavHref<T extends MatchableNavItem>(
  pathname: string,
  items: readonly T[]
): T | null {
  const path = normalizeRoutePath(pathname);

  // 1. Exact match always wins
  const exact = items.find((item) => normalizeRoutePath(item.href) === path);
  if (exact) return exact;

  // 2. Longest segment-aware prefix match (skipping exact-only roots)
  let best: T | null = null;
  let bestLen = -1;

  for (const item of items) {
    const candidate = normalizeRoutePath(item.href);
    if (EXACT_ONLY_ROOTS.has(candidate)) continue;
    if (!isSegmentPrefix(path, candidate)) continue;
    if (candidate.length > bestLen) {
      best = item;
      bestLen = candidate.length;
    }
  }

  return best;
}

/**
 * True ONLY when `itemHref` is the single winning active destination for `pathname`.
 */
export function isSingleActiveNavItem<T extends MatchableNavItem>(
  pathname: string,
  itemHref: string,
  allItems: readonly T[]
): boolean {
  const winner = findActiveNavHref(pathname, allItems);
  if (!winner) return false;
  return normalizeRoutePath(winner.href) === normalizeRoutePath(itemHref);
}

/**
 * Formats a human-friendly nested sub-segment label while ignoring raw IDs/UUIDs/CUIDs.
 */
export function formatBreadcrumbSubSegment(
  pathname: string,
  matchedHref: string
): string | null {
  const path = normalizeRoutePath(pathname);
  const base = normalizeRoutePath(matchedHref);
  if (path === base || !path.startsWith(`${base}/`)) return null;

  const rest = path.slice(base.length + 1).split("/").filter(Boolean);
  const readable = rest.filter((seg) => {
    // Ignore CUIDs, UUIDs, pure numbers, or long opaque tokens
    if (/^[0-9]+$/.test(seg)) return false;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(seg)) return false;
    if (/^c[a-z0-9]{20,}$/i.test(seg)) return false;
    if (seg.length > 24 && /\d/.test(seg)) return false;
    return true;
  });

  if (readable.length === 0) return null;
  return readable
    .map((seg) =>
      seg
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
    )
    .join(" / ");
}
