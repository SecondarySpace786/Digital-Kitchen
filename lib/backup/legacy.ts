import { AppError } from "@/lib/errors";
import type { BackupData, BackupDocument } from "@/lib/backup/archive";
import type { ModelName, Row } from "@/lib/backup/registry";

const SECTIONS: Record<string, ModelName> = {
  kitchenStations: "KitchenStation",
  staff: "User",
  tables: "Table",
  menuCategories: "MenuCategory",
  menuItems: "MenuItem",
  comboDeals: "ComboDeal",
  orders: "Order",
  payments: "Payment",
  receipts: "DigitalReceipt",
  serviceRequests: "ServiceRequest",
  customers: "Customer",
  loyaltyTransactions: "LoyaltyTransaction",
  reviews: "Review",
};

const NESTED: Array<[parent: string, field: string, model: ModelName]> = [
  ["menuItems", "variants", "MenuItemVariant"],
  ["menuItems", "modifiers", "MenuItemModifier"],
  ["comboDeals", "items", "ComboDealItem"],
  ["orders", "items", "OrderItem"],
];

/** Adapts the version 1.0 JSON export to the current document shape. */
export function fromLegacyDocument(body: Record<string, unknown>): BackupDocument {
  const source = body.data as Record<string, unknown> | undefined;
  const restaurant = source?.restaurant as Row | undefined;
  if (!source || typeof restaurant?.id !== "string") {
    throw new AppError("This version 1.0 backup is incomplete.", 400, "INVALID_BACKUP_FILE");
  }

  const rowsOf = (section: string) => (Array.isArray(source[section]) ? (source[section] as Row[]) : []);
  const data: BackupData = { Restaurant: [restaurant] };
  for (const [section, model] of Object.entries(SECTIONS)) data[model] = rowsOf(section);
  for (const [parent, field, model] of NESTED) {
    data[model] = rowsOf(parent).flatMap((row) => (Array.isArray(row[field]) ? (row[field] as Row[]) : []));
  }
  data.User = data.User!.map((user) => ({ updatedAt: user.createdAt, ...user }));

  return {
    manifest: {
      format: "tableos-backup",
      schemaVersion: 1,
      kind: "data",
      createdAt: String(body.exportedAt ?? ""),
      restaurant: {
        id: restaurant.id,
        name: String(restaurant.name ?? "Restaurant"),
        slug: String(restaurant.slug ?? ""),
        currency: String(restaurant.currency ?? ""),
        timezone: String(restaurant.timezone ?? "UTC"),
      },
      counts: Object.fromEntries(Object.entries(data).map(([model, rows]) => [model, rows.length])),
      assets: [],
      missingAssets: [],
    },
    data,
    files: new Map(),
    signed: false,
    legacy: true,
  };
}
