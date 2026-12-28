import "server-only";
import { categoriesResource, ingredientsResource } from "./catalog.service";
import type { Resource } from "./context";
import { adjustmentsResource, expiryResource, movementsResource, stocktakingResource, wastageResource } from "./operations.service";
import { purchasesResource, suppliersResource } from "./purchasing.service";
import { recipesResource } from "./recipe.service";
import { overviewResource, reportsResource } from "./reports.service";
import { settingsResource } from "./settings.service";

/** Adding an inventory screen's data means adding one entry here. */
export const RESOURCES: Record<string, Resource> = {
  overview: overviewResource,
  ingredients: ingredientsResource,
  categories: categoriesResource,
  recipes: recipesResource,
  movements: movementsResource,
  suppliers: suppliersResource,
  purchases: purchasesResource,
  adjustments: adjustmentsResource,
  expiry: expiryResource,
  wastage: wastageResource,
  stocktaking: stocktakingResource,
  reports: reportsResource,
  settings: settingsResource,
};
