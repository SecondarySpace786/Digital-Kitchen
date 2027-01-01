/** The first, last and neighbouring page numbers, so a long list never needs a button for every page. */
export function nearbyPages(current: number, total: number): number[] {
  return [...new Set([1, current - 1, current, current + 1, total])].filter((page) => page >= 1 && page <= total);
}
