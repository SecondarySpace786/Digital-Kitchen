import type { Prisma } from "@prisma/client";

export const MODULES = [
  { id: "settings", label: "Restaurant Settings" },
  { id: "categories", label: "Menu Categories" },
  { id: "dishes", label: "Dishes" },
  { id: "options", label: "Variants & Add-ons" },
  { id: "combos", label: "Combo Deals" },
  { id: "tables", label: "Tables & QR Codes" },
  { id: "stations", label: "Kitchen Stations" },
  { id: "customers", label: "Customers" },
  { id: "loyalty", label: "Loyalty Program" },
  { id: "orders", label: "Orders" },
  { id: "payments", label: "Payments" },
  { id: "bookings", label: "Bookings" },
  { id: "delivery", label: "Delivery" },
  { id: "reviews", label: "Reviews" },
  { id: "staff", label: "Staff Records" },
  { id: "attendance", label: "Attendance" },
  { id: "activity", label: "Activity History" },
  { id: "images", label: "Images" },
] as const;

export type ModuleId = (typeof MODULES)[number]["id"];
export type ModelName = Prisma.ModelName;
export type Row = Record<string, unknown>;

export interface EntitySpec {
  model: ModelName;
  module: ModuleId;
  /** Tenant filter used both to export and to load the destination workspace. */
  scope: (restaurantId: string) => object;
  /** Foreign keys that must be remapped. */
  refs?: Record<string, ModelName>;
  /** Business identity used when ids differ. Receives already-remapped rows. */
  naturalKey?: (row: Row) => string | null;
  /** Rows without their own timestamp are updated only when this parent is. */
  follows?: string;
  /** Finished states a restore must never move a record back out of. */
  terminal?: string[];
  omit?: string[];
  /** Applied to records a restore adds, for state that must not come back to life. */
  restoreAs?: (row: Row) => Row;
  imageFields?: string[];
}

const tenant = (restaurantId: string) => ({ restaurantId });
const via = (relation: string) => (restaurantId: string) => ({ [relation]: { restaurantId } });

function keyOf(...fields: string[]) {
  return (row: Row) => {
    const values = fields.map((field) => row[field]);
    if (values.some((v) => v === null || v === undefined || v === "")) return null;
    return values
      .map((v) => (v instanceof Date ? v.toISOString() : String(v).trim().toLowerCase()))
      .join("|");
  };
}

/** Ordered so that every parent is restored before its children. */
export const ENTITIES: EntitySpec[] = [
  {
    model: "Restaurant",
    module: "settings",
    scope: (restaurantId) => ({ id: restaurantId }),
    omit: ["slug", "subscriptionTier", "subscriptionStatus", "isActive"],
    imageFields: ["logoUrl", "coverImageUrl"],
  },
  { model: "KitchenStation", module: "stations", scope: tenant, naturalKey: keyOf("code") },
  { model: "CustomRole", module: "staff", scope: tenant, naturalKey: keyOf("name") },
  {
    model: "User",
    module: "staff",
    scope: tenant,
    refs: { assignedStationId: "KitchenStation", customRoleId: "CustomRole" },
    naturalKey: keyOf("email"),
    omit: [
      "passwordHash",
      "pinHash",
      "lastLoginAt",
      "failedLoginCount",
      "lockedUntil",
      "sessionsRevokedAt",
      "totpSecret",
      "totpEnabledAt",
      "recoveryCodeHashes",
    ],
    imageFields: ["avatarUrl"],
  },
  {
    model: "Table",
    module: "tables",
    scope: tenant,
    refs: { assignedWaiterId: "User" },
    naturalKey: keyOf("number"),
    // Who is seated right now is live state, not something to restore.
    omit: ["activeSessionId"],
  },
  {
    model: "DiningSession",
    module: "orders",
    scope: tenant,
    refs: { tableId: "Table" },
    naturalKey: keyOf("tableId", "openedAt"),
    terminal: ["CLOSED"],
    restoreAs: (row) => ({ status: "CLOSED", closedAt: row.closedAt ?? row.openedAt }),
    omit: ["joinCode", "openedById", "mergedIntoId"],
  },
  {
    model: "MenuCategory",
    module: "categories",
    scope: tenant,
    naturalKey: keyOf("name"),
    imageFields: ["imageUrl"],
  },
  {
    model: "MenuItem",
    module: "dishes",
    scope: tenant,
    refs: { categoryId: "MenuCategory", kitchenStationId: "KitchenStation" },
    naturalKey: keyOf("categoryId", "name"),
    imageFields: ["imageUrl"],
  },
  {
    model: "MenuItemVariant",
    module: "options",
    scope: via("menuItem"),
    refs: { menuItemId: "MenuItem" },
    naturalKey: keyOf("menuItemId", "name"),
    follows: "menuItemId",
  },
  {
    model: "MenuItemModifier",
    module: "options",
    scope: via("menuItem"),
    refs: { menuItemId: "MenuItem" },
    naturalKey: keyOf("menuItemId", "groupName", "name"),
    follows: "menuItemId",
  },
  {
    model: "ComboDeal",
    module: "combos",
    scope: tenant,
    naturalKey: keyOf("name"),
    imageFields: ["imageUrl"],
  },
  {
    model: "ComboDealItem",
    module: "combos",
    scope: via("comboDeal"),
    refs: { comboDealId: "ComboDeal", menuItemId: "MenuItem" },
    naturalKey: keyOf("comboDealId", "menuItemId"),
    follows: "comboDealId",
  },
  { model: "Customer", module: "customers", scope: tenant, naturalKey: keyOf("email") },
  {
    model: "Order",
    module: "orders",
    scope: tenant,
    refs: { tableId: "Table", customerId: "Customer", approvedById: "User", diningSessionId: "DiningSession" },
    naturalKey: keyOf("orderNumber", "createdAt"),
    terminal: ["COMPLETED", "CANCELLED"],
    omit: ["guestKey"],
  },
  {
    model: "OrderItem",
    module: "orders",
    scope: via("order"),
    refs: {
      orderId: "Order",
      menuItemId: "MenuItem",
      comboDealId: "ComboDeal",
      kitchenStationId: "KitchenStation",
    },
    naturalKey: keyOf("orderId", "createdAt", "nameSnapshot"),
    follows: "orderId",
  },
  {
    model: "ServiceRequest",
    module: "orders",
    scope: tenant,
    refs: { tableId: "Table", handledById: "User" },
    naturalKey: keyOf("tableId", "createdAt", "type"),
    terminal: ["RESOLVED"],
  },
  {
    model: "Payment",
    module: "payments",
    scope: tenant,
    refs: { orderId: "Order" },
    naturalKey: keyOf("orderId", "createdAt", "totalPaid", "method"),
    terminal: ["SUCCEEDED", "REFUNDED", "FAILED"],
  },
  {
    model: "DigitalReceipt",
    module: "payments",
    scope: tenant,
    refs: { orderId: "Order", paymentId: "Payment" },
    naturalKey: keyOf("orderId", "createdAt"),
  },
  {
    model: "LoyaltyTransaction",
    module: "loyalty",
    scope: tenant,
    refs: { customerId: "Customer", orderId: "Order" },
    naturalKey: keyOf("customerId", "createdAt", "pointsDelta", "reason"),
  },
  {
    model: "Review",
    module: "reviews",
    scope: tenant,
    refs: { tableId: "Table", orderId: "Order", customerId: "Customer" },
    naturalKey: keyOf("createdAt", "rating"),
  },
  {
    model: "GameSession",
    module: "activity",
    scope: tenant,
    refs: { hostTableId: "Table", guestTableId: "Table" },
    naturalKey: keyOf("hostTableId", "createdAt", "gameType"),
    terminal: ["FINISHED"],
  },
  {
    model: "TableBooking",
    module: "bookings",
    scope: tenant,
    naturalKey: keyOf("guestPhone", "createdAt"),
    terminal: ["SEATED", "CANCELLED"],
  },
  {
    model: "DeliveryRider",
    module: "delivery",
    scope: tenant,
    naturalKey: keyOf("phone", "name"),
    imageFields: ["photoUrl"],
  },
  {
    model: "Delivery",
    module: "delivery",
    scope: tenant,
    refs: { orderId: "Order", riderId: "DeliveryRider" },
    naturalKey: keyOf("orderId"),
    terminal: ["DELIVERED", "CANCELLED", "FAILED"],
  },
  {
    model: "DeliveryStatusHistory",
    module: "delivery",
    scope: via("delivery"),
    refs: { deliveryId: "Delivery" },
    naturalKey: keyOf("deliveryId", "createdAt", "status"),
  },
  {
    model: "DeliveryMessage",
    module: "delivery",
    scope: via("delivery"),
    refs: { deliveryId: "Delivery" },
    naturalKey: keyOf("deliveryId", "createdAt", "message"),
  },
  { model: "DeliverySettings", module: "settings", scope: tenant, naturalKey: () => "settings" },
  {
    model: "StaffShift",
    module: "attendance",
    scope: tenant,
    refs: { userId: "User" },
    naturalKey: keyOf("userId", "clockInAt"),
  },
  {
    model: "StaffActivityLog",
    module: "activity",
    scope: tenant,
    refs: { userId: "User" },
    naturalKey: keyOf("userId", "createdAt", "action"),
  },
];

export const entity = (model: ModelName) => ENTITIES.find((spec) => spec.model === model)!;

/** Sign-in history belongs to the account, never to a restaurant backup. */
export const EXCLUDED_MODELS: ModelName[] = ["LoginSession"];

/** Settings travel in settings.json, everything else in database.json. */
export const SETTINGS_MODELS: ModelName[] = ["Restaurant", "DeliverySettings"];

/** Money and message destinations that a new owner must confirm before they go live. */
export const PAYMENT_DESTINATION_FIELDS = [
  "bankAccountTitle",
  "bankIban",
  "easypaisaNumber",
  "jazzcashNumber",
  "whatsappAlertPhone",
];

export const CONTACT_FIELDS = ["phone", "email", "address"];
