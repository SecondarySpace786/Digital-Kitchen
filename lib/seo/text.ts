export const TITLE_LIMIT = 70;
export const DESCRIPTION_LIMIT = 170;
export const MAX_CUISINES = 8;

export const placeOf = ({ area, city }: { area: string; city: string }) => [area, city].filter(Boolean).join(", ");

/** Shortens text at a word, without cutting a letter in half in any script. */
export function shorten(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  const letters = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(clean), (part) => part.segment);
  if (letters.length <= max) return clean;
  const cut = letters.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > cut.length * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}
