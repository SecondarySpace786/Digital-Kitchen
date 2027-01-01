/**
 * The only pages that visitor and speed statistics may mention, always by this fixed name.
 * Pages with a token or code in their address, and screens about money, people or a
 * restaurant's figures, are left out on purpose. A page that is not listed is never reported.
 */
export const REPORTED_PAGES = [
  "/",
  "/login",
  "/register",
  "/book/[slug]",
  "/delivery/[slug]",
  "/reviews/[slug]",
  "/dashboard",
  "/dashboard/about",
  "/dashboard/cleaning",
  "/dashboard/faq",
  "/dashboard/floor-map",
  "/dashboard/kitchen",
  "/dashboard/marketing",
  "/dashboard/menu",
  "/dashboard/orders",
  "/dashboard/tables",
  "/dashboard/waiter",
] as const;

const matchers = REPORTED_PAGES.map((page) => ({
  page,
  matches: new RegExp(`^${page.replace(/\[slug\]/g, "[^/]+")}$`),
}));

/** The fixed name of a page, or null when it must not be reported. */
export function reportedPage(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  return matchers.find(({ matches }) => matches.test(path))?.page ?? null;
}

/** Runs before anything is sent: keeps page views and speed measurements of listed pages, without names, codes or search terms. */
export function keepPrivate<E extends { type: string; url: string }>(event: E): E | null {
  if (event.type !== "pageview" && event.type !== "vital") return null;
  if (!URL.canParse(event.url)) return null;
  const { origin, pathname } = new URL(event.url);
  const page = reportedPage(pathname);
  return page ? { ...event, url: origin + page } : null;
}
