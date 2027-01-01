/**
 * The only pages that statistics may mention, always by these fixed names. A page that is not
 * listed is never reported. Sign-in, password, payment, finance, customer and staff pages are
 * left out on purpose.
 */

/** Pages made to be found through search engines. */
const SEARCH_PAGES = ["/features", "/features/[slug]", "/restaurants/[slug]", "/restaurants/[slug]/menu/[dish]"];

/** Visitor counts: public pages only. */
export const VISITOR_PAGES = ["/", "/book/[slug]", "/delivery/[slug]", "/reviews/[slug]", ...SEARCH_PAGES];

/** Loading and response times: pages that guests open. */
const GUEST_SPEED_PAGES = ["/book/[slug]", "/delivery/[slug]", "/reviews/[slug]", "/r/[slug]/t/[token]", ...SEARCH_PAGES];

/** Loading and response times: the start page, and the screens a shift depends on. */
const STAFF_SPEED_PAGES = [
  "/",
  "/dashboard",
  "/dashboard/cleaning",
  "/dashboard/delivery",
  "/dashboard/floor-map",
  "/dashboard/kitchen",
  "/dashboard/menu",
  "/dashboard/orders",
  "/dashboard/pos",
  "/dashboard/tables",
  "/dashboard/waiter",
];

export const SPEED_PAGES = [...GUEST_SPEED_PAGES, ...STAFF_SPEED_PAGES];

/**
 * Share of page loads that are measured. Staff stay signed in and move through many screens
 * in one load, so a small share of them already gives many measurements.
 */
const GUEST_SAMPLE_RATE = 0.25;
const STAFF_SAMPLE_RATE = 0.05;

/** The fixed name of a page, or null when it is not in the list. */
export function pageName(pathname: string, pages: readonly string[]): string | null {
  const parts = (pathname.replace(/\/+$/, "") || "/").split("/");
  return pages.find((page) => {
    const names = page.split("/");
    return names.length === parts.length && names.every((name, i) => (name.startsWith("[") ? parts[i] !== "" : name === parts[i]));
  }) ?? null;
}

export const speedSampleRate = (page: string) => (GUEST_SPEED_PAGES.includes(page) ? GUEST_SAMPLE_RATE : STAFF_SAMPLE_RATE);

/** Runs before anything is sent: only the wanted kind of message, only listed pages, and only their fixed names. */
const filterFor = (type: string, pages: readonly string[]) =>
  <E extends { type: string; url: string }>(event: E): E | null => {
    if (event.type !== type || !URL.canParse(event.url)) return null;
    const { origin, pathname } = new URL(event.url);
    const page = pageName(pathname, pages);
    return page ? { ...event, url: origin + page } : null;
  };

export const filterVisit = filterFor("pageview", VISITOR_PAGES);
export const filterSpeed = filterFor("vital", SPEED_PAGES);
