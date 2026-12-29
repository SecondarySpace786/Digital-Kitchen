export const MAX_FAVOURITES = 5;

/** Keeps known pages only, once each, up to the limit. */
export function cleanFavourites(raw: unknown, allowed: ReadonlySet<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const known = raw.filter((href): href is string => typeof href === "string" && allowed.has(href));
  return [...new Set(known)].slice(0, MAX_FAVOURITES);
}

/** Pins or unpins a page. Null when the list is already full. */
export function toggleFavourite(list: readonly string[], href: string): string[] | null {
  if (list.includes(href)) return list.filter((item) => item !== href);
  return list.length < MAX_FAVOURITES ? [...list, href] : null;
}

export function moveFavourite(list: readonly string[], href: string, step: -1 | 1): string[] {
  const from = list.indexOf(href);
  const to = from + step;
  const next = [...list];
  if (from < 0 || to < 0 || to >= list.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
