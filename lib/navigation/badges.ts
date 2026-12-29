/** Counts keyed by the href of the page they belong to. Zero counts are left out. */
export type NavBadges = Record<string, number>;

export const formatBadge = (count: number) => (count > 99 ? "99+" : String(count));

export const sumBadges = (badges: NavBadges, hrefs: readonly string[]) =>
  hrefs.reduce((total, href) => total + (badges[href] ?? 0), 0);
