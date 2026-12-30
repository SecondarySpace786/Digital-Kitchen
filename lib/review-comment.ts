/** Splits a stored review into the guest's own words and the scores saved after them in brackets. */
export function parseStructuredReviewComment(raw: string | null): {
  writtenComment: string | null;
  foodRating: number | null;
  serviceRating: number | null;
  ambienceRating: number | null;
  valueRating: number | null;
  tags: string[];
  wouldRecommend: boolean | null;
} {
  if (!raw?.trim()) {
    return {
      writtenComment: null,
      foodRating: null,
      serviceRating: null,
      ambienceRating: null,
      valueRating: null,
      tags: [],
      wouldRecommend: null,
    };
  }

  const bracketMatch = raw.match(/\[([^\]]+)\]\s*$/);
  const writtenComment = bracketMatch
    ? raw.slice(0, bracketMatch.index).trim() || null
    : raw.trim();

  let foodRating: number | null = null;
  let serviceRating: number | null = null;
  let ambienceRating: number | null = null;
  let valueRating: number | null = null;
  let tags: string[] = [];
  let wouldRecommend: boolean | null = null;

  if (bracketMatch) {
    const parts = bracketMatch[1].split("·").map((p) => p.trim());
    for (const part of parts) {
      const foodM = part.match(/^Food:\s*(\d)\/5$/i);
      if (foodM) foodRating = Number(foodM[1]);

      const serviceM = part.match(/^Service:\s*(\d)\/5$/i);
      if (serviceM) serviceRating = Number(serviceM[1]);

      const ambienceM = part.match(/^Ambience:\s*(\d)\/5$/i);
      if (ambienceM) ambienceRating = Number(ambienceM[1]);

      const valueM = part.match(/^Value:\s*(\d)\/5$/i);
      if (valueM) valueRating = Number(valueM[1]);

      const tagsM = part.match(/^Tags:\s*(.+)$/i);
      if (tagsM) {
        tags = tagsM[1]
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      }

      const recM = part.match(/^Would Recommend:\s*(Yes|No)$/i);
      if (recM) wouldRecommend = recM[1].toLowerCase() === "yes";
    }
  }

  return {
    writtenComment,
    foodRating,
    serviceRating,
    ambienceRating,
    valueRating,
    tags,
    wouldRecommend,
  };
}
