/**
 * Phase 09 — Smart Menu Engineering (Kasavana & Smith 4-Quadrant Classifier)
 */

import { round2 } from "@/lib/analytics/metrics";

export type MenuQuadrant =
  | "STAR"
  | "PLOWHORSE"
  | "PUZZLE"
  | "DOG"
  | "INSUFFICIENT_DATA";

export interface DishPerfInput {
  id: string;
  name: string;
  categoryName: string;
  quantitySold: number;
  sellingPrice: number;
  unitCost: number | null;
}

export interface MenuEngineeringItem {
  id: string;
  name: string;
  categoryName: string;
  quantitySold: number;
  sellingPrice: number;
  unitCost: number | null;
  revenue: number;
  contributionPerUnit: number | null;
  totalContribution: number | null;
  marginPercent: number | null;
  salesMixPercent: number;
  quadrant: MenuQuadrant;
  suggestedAction: string;
}

export const QUADRANT_ACTION: Record<MenuQuadrant, string> = {
  STAR: "Maintain quality, recipe consistency, and prominent menu placement.",
  PLOWHORSE: "High demand, lower margin — review portion size, cost, or gentle price lift.",
  PUZZLE: "High margin, lower demand — boost visibility, combos, or staff recommendation.",
  DOG: "Low demand & low margin — review recipe, positioning, or consider retiring.",
  INSUFFICIENT_DATA: "Add recipe cost data or wait for more sales before classifying.",
};

export function classifyMenuEngineering(
  dishes: readonly DishPerfInput[],
  options?: { minSalesForClassification?: number }
): {
  items: MenuEngineeringItem[];
  avgPopularityShare: number;
  weightedAvgContribution: number | null;
} {
  const minSales = options?.minSalesForClassification ?? 3;
  const totalQty = dishes.reduce((s, d) => s + Math.max(0, d.quantitySold), 0);

  const eligibleWithCost = dishes.filter(
    (d) => d.unitCost !== null && d.quantitySold >= minSales
  );
  const eligibleQty = eligibleWithCost.reduce((s, d) => s + d.quantitySold, 0);
  const totalEligibleContribution = eligibleWithCost.reduce(
    (s, d) => s + (d.sellingPrice - (d.unitCost ?? 0)) * d.quantitySold,
    0
  );

  // Kasavana & Smith popularity benchmark: 70% of equal share across menu items
  const avgPopularityShare =
    dishes.length > 0 ? round2((100 / dishes.length) * 0.7) : 0;
  const weightedAvgContribution =
    eligibleQty > 0 ? round2(totalEligibleContribution / eligibleQty) : null;

  const items: MenuEngineeringItem[] = dishes.map((d) => {
    const qty = Math.max(0, d.quantitySold);
    const revenue = round2(qty * Math.max(0, d.sellingPrice));
    const mix = totalQty > 0 ? round2((qty / totalQty) * 100) : 0;
    const hasCost = d.unitCost !== null && Number.isFinite(d.unitCost);
    const cpu = hasCost ? round2(d.sellingPrice - d.unitCost!) : null;
    const totalContribution = cpu !== null ? round2(cpu * qty) : null;
    const marginPercent =
      cpu !== null && d.sellingPrice > 0 ? round2((cpu / d.sellingPrice) * 100) : null;

    let quadrant: MenuQuadrant = "INSUFFICIENT_DATA";
    if (hasCost && qty >= minSales && weightedAvgContribution !== null) {
      const highPop = mix >= avgPopularityShare;
      const highProfit = cpu! >= weightedAvgContribution;
      if (highPop && highProfit) quadrant = "STAR";
      else if (highPop && !highProfit) quadrant = "PLOWHORSE";
      else if (!highPop && highProfit) quadrant = "PUZZLE";
      else quadrant = "DOG";
    }

    return {
      id: d.id,
      name: d.name,
      categoryName: d.categoryName,
      quantitySold: qty,
      sellingPrice: round2(d.sellingPrice),
      unitCost: hasCost ? round2(d.unitCost!) : null,
      revenue,
      contributionPerUnit: cpu,
      totalContribution,
      marginPercent,
      salesMixPercent: mix,
      quadrant,
      suggestedAction: QUADRANT_ACTION[quadrant],
    };
  });

  return {
    items: items.sort((a, b) => b.revenue - a.revenue),
    avgPopularityShare,
    weightedAvgContribution,
  };
}
