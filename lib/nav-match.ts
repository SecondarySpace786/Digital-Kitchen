/**
 * Pure route matching and breadcrumb helpers shared by the sidebar, header,
 * search, page tabs and loader, so they always agree on where the user is.
 */

export interface MatchableNavItem {
  /** Path, optionally with the query that selects a tab: "/dashboard/staff?tab=live". */
  href: string;
  label: string;
  section?: string;
  /** href of the destination this one is a tab of. */
  parent?: string;
}

/** Strips query, hash and trailing slashes (except the root "/"). */
export function normalizeRoutePath(raw: string | null | undefined): string {
  if (!raw) return "/";
  const noQuery = raw.split("?")[0].split("#")[0].trim();
  if (!noQuery || noQuery === "/") return "/";
  return noQuery.replace(/\/+$/, "") || "/";
}

const queryOf = (raw: string) => [...new URLSearchParams(raw.split("#")[0].split("?")[1] ?? "")];

/** "/dashboard/menu" covers "/dashboard/menu/123" but never "/dashboard/menu-extra". */
export function isSegmentPrefix(pathname: string, candidateHref: string): boolean {
  const path = normalizeRoutePath(pathname);
  const candidate = normalizeRoutePath(candidateHref);
  if (candidate === "/") return path === "/";
  return path === candidate || path.startsWith(`${candidate}/`);
}

/** Hubs that never claim an unregistered child page. */
const EXACT_ONLY_ROOTS = new Set([
  "/dashboard",
  "/admin",
  "/dashboard/marketing",
  "/dashboard/workforce",
  "/dashboard/finance",
  "/dashboard/inventory",
  "/dashboard/organization",
]);

/**
 * The single best destination for a location (path with optional query).
 * Same path first, preferring the item whose query says most; then the longest prefix.
 */
export function findActiveNavHref<T extends MatchableNavItem>(
  location: string,
  items: readonly T[]
): T | null {
  const path = normalizeRoutePath(location);
  const current = new URLSearchParams(queryOf(location));
  let best: T | null = null;
  let bestScore = -1;

  for (const item of items) {
    const candidate = normalizeRoutePath(item.href);
    const query = queryOf(item.href);
    let score = -1;
    if (candidate === path) {
      if (query.every(([key, value]) => current.get(key) === value)) score = 10_000 + query.length;
    } else if (query.length === 0 && !EXACT_ONLY_ROOTS.has(candidate) && isSegmentPrefix(path, candidate)) {
      score = candidate.length;
    }
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

/** True only when `itemHref` is the winning destination for `location`. */
export function isSingleActiveNavItem<T extends MatchableNavItem>(
  location: string,
  itemHref: string,
  allItems: readonly T[]
): boolean {
  return findActiveNavHref(location, allItems)?.href === itemHref;
}

/** An item and its ancestors, outermost first. Parents missing from `items` are skipped. */
export function trailOf<T extends MatchableNavItem>(item: T | null, items: readonly T[]): T[] {
  const trail: T[] = [];
  for (let next: T | undefined = item ?? undefined; next && !trail.includes(next); ) {
    trail.unshift(next);
    const { parent }: T = next;
    next = parent ? items.find((candidate) => candidate.href === parent) : undefined;
  }
  return trail;
}

/** Destinations that stand on their own: no parent, or one this viewer cannot open. */
export function topLevelItems<T extends MatchableNavItem>(items: readonly T[]): T[] {
  return items.filter((item) => trailOf(item, items).length === 1);
}

/** A readable label for path segments below the matched page, ignoring raw IDs. */
export function formatBreadcrumbSubSegment(
  pathname: string,
  matchedHref: string
): string | null {
  const path = normalizeRoutePath(pathname);
  const base = normalizeRoutePath(matchedHref);
  if (path === base || !path.startsWith(`${base}/`)) return null;

  const rest = path.slice(base.length + 1).split("/").filter(Boolean);
  const readable = rest.filter((seg) => {
    if (/^[0-9]+$/.test(seg)) return false;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(seg)) return false;
    if (/^c[a-z0-9]{20,}$/i.test(seg)) return false;
    if (seg.length > 24 && /\d/.test(seg)) return false;
    return true;
  });

  if (readable.length === 0) return null;
  return readable
    .map((seg) => seg.replace(/[-_]+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()))
    .join(" / ");
}
