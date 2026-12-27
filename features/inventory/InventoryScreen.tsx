"use client";

import React from "react";
import type { PermissionKey } from "@/lib/rbac";
import { InventorySettingsScreen, Reports } from "./Admin";
import { Categories } from "./Catalog";
import { Ingredients } from "./Ingredients";
import { Overview } from "./Overview";
import { Purchases, Suppliers } from "./Purchasing";
import { Recipes } from "./Recipes";
import type { ScreenProps } from "./screen";
import { Adjustments, Expiry, Movements, Stocktaking, Wastage } from "./StockOps";

const SCREENS: Record<string, React.ComponentType<ScreenProps>> = {
  "": Overview,
  ingredients: Ingredients,
  categories: Categories,
  recipes: Recipes,
  movements: Movements,
  suppliers: Suppliers,
  purchases: Purchases,
  adjustments: Adjustments,
  expiry: Expiry,
  wastage: Wastage,
  stocktaking: Stocktaking,
  reports: Reports,
  settings: InventorySettingsScreen,
};

export function InventoryScreen({ section, permissions, currency, params }: {
  section: string;
  permissions: PermissionKey[];
  currency: string;
  params: Record<string, string>;
}) {
  const Screen = SCREENS[section];
  const can = (permission: PermissionKey) => permissions.includes(permission);
  return Screen ? <Screen key={section} can={can} currency={currency} params={params} /> : null;
}
