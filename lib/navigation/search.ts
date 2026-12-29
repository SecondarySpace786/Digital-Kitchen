export interface SearchableItem {
  label: string;
  keywords?: string;
}

/** Lower is better; null when a word is missing. */
function rank({ label, keywords = "" }: SearchableItem, words: string[]): number | null {
  const name = label.toLowerCase();
  const extra = keywords.toLowerCase();
  let score = 0;
  for (const word of words) {
    if (name.startsWith(word)) score += 0;
    else if (name.includes(` ${word}`)) score += 1;
    else if (name.includes(word)) score += 2;
    else if (` ${extra}`.includes(` ${word}`)) score += 3;
    else if (extra.includes(word)) score += 4;
    else return null;
  }
  return score;
}

/** Best label matches first, then keyword matches; ties keep menu order. */
export function searchItems<T extends SearchableItem>(items: readonly T[], query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  return items
    .map((item) => ({ item, score: rank(item, words) }))
    .filter((entry): entry is { item: T; score: number } => entry.score !== null)
    .sort((a, b) => a.score - b.score)
    .filter(({ item }) => !seen.has(item.label) && seen.add(item.label))
    .map(({ item }) => item);
}

/** Splits a label into matching and plain parts for highlighting. */
export function highlightParts(label: string, query: string): { text: string; match: boolean }[] {
  const words = query.trim().split(/\s+/).filter(Boolean)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return [{ text: label, match: false }];
  return label
    .split(new RegExp(`(${words.join("|")})`, "gi"))
    .map((text, index) => ({ text, match: index % 2 === 1 }))
    .filter(({ text }) => text);
}
