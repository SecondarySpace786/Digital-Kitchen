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
  { id: "care", label: "Complaints & Customer Care" },
  { id: "staff", label: "Staff Records" },
  { id: "attendance", label: "Attendance" },
  { id: "activity", label: "Activity History" },
  { id: "inventory", label: "Inventory & Suppliers" },
  { id: "finance", label: "Finance & Accounting" },
  { id: "pos", label: "Point of Sale" },
  { id: "marketing", label: "Marketing Studio" },
  { id: "analytics", label: "Business Analytics" },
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
  restoreAs?: (row: Row, replaced?: Row) => Row;
  /** Text or list columns holding ids of earlier entities, alone or between colons. */
  loose?: string[];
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

/** A trip that has ended since the backup stays ended. */
const keepClosed = ({ id, restaurantId, deliveryId, zoneId }: Row, replaced?: Row): Row =>
  (replaced?.closedAt ? { ...replaced, id, restaurantId, deliveryId, zoneId } : {});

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
    // People from other branches who worked here are needed by the records they left.
    scope: (restaurantId) => ({ OR: [{ restaurantId }, { shifts: { some: { restaurantId } } }, { activityLogs: { some: { restaurantId } } }] }),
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
  // Guest keys belong to a live visit, so none of them leave the workspace.
  { model: "GuestParticipant", module: "orders", scope: tenant, refs: { sessionId: "DiningSession", tableId: "Table", customerId: "Customer" },
    naturalKey: keyOf("sessionId", "joinedAt", "name"), omit: ["guestKey"], restoreAs: (row) => ({ leftAt: row.leftAt ?? row.joinedAt }) },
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
  { model: "OrderItemShare", module: "orders", scope: tenant, refs: { orderId: "Order", orderItemId: "OrderItem", participantId: "GuestParticipant" }, naturalKey: keyOf("orderItemId"), follows: "orderId" },
  {
    model: "ServiceRequest",
    module: "orders",
    scope: tenant,
    refs: { tableId: "Table", handledById: "User" },
    naturalKey: keyOf("tableId", "createdAt", "type"),
    terminal: ["RESOLVED"],
  },
  { model: "ServiceRequestDetail", module: "orders", scope: tenant, refs: { tableId: "Table", serviceRequestId: "ServiceRequest", sessionId: "DiningSession" },
    naturalKey: keyOf("serviceRequestId"), omit: ["guestKey"] },
  {
    model: "Payment",
    module: "payments",
    scope: tenant,
    refs: { orderId: "Order" },
    naturalKey: keyOf("orderId", "createdAt", "totalPaid", "method"),
    terminal: ["SUCCEEDED", "REFUNDED", "FAILED"],
  },
  { model: "PaymentShare", module: "payments", scope: tenant, refs: { orderId: "Order", paymentId: "Payment", participantId: "GuestParticipant" }, naturalKey: keyOf("paymentId"), omit: ["payerKey"] },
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
  { model: "DeliveryConfig", module: "delivery", scope: tenant, naturalKey: () => "settings" },
  { model: "DeliveryZone", module: "delivery", scope: tenant, naturalKey: keyOf("name", "kind") },
  { model: "RiderProfile", module: "delivery", scope: tenant, refs: { riderId: "DeliveryRider", userId: "User" }, loose: ["zoneIds"], naturalKey: keyOf("riderId"),
    // Nobody starts work, and no phone starts sharing, because a file was restored.
    restoreAs: () => ({ status: "OFFLINE", sharingSince: null }) },
  { model: "DeliveryJob", module: "delivery", scope: tenant, refs: { deliveryId: "Delivery", zoneId: "DeliveryZone" }, naturalKey: keyOf("deliveryId"), restoreAs: keepClosed },
  { model: "DeliveryAssignment", module: "delivery", scope: tenant, refs: { deliveryId: "Delivery", riderId: "DeliveryRider", assignedById: "User" }, naturalKey: keyOf("deliveryId", "riderId", "createdAt"),
    terminal: ["REJECTED", "EXPIRED", "REPLACED", "CANCELLED", "DONE"] },
  { model: "DeliveryEvent", module: "delivery", scope: tenant, refs: { deliveryId: "Delivery", riderId: "DeliveryRider", actorId: "User" }, naturalKey: keyOf("deliveryId", "createdAt", "kind") },
  { model: "DeliveryProof", module: "delivery", scope: tenant, refs: { deliveryId: "Delivery" }, naturalKey: keyOf("deliveryId", "createdAt", "kind") },
  { model: "RiderSettlement", module: "delivery", scope: tenant, refs: { riderId: "DeliveryRider", createdById: "User", approvedById: "User" }, loose: ["requestKey"], naturalKey: keyOf("requestKey"), terminal: ["COMPLETED", "CANCELLED"] },
  { model: "RiderCash", module: "delivery", scope: tenant, refs: { riderId: "DeliveryRider", deliveryId: "Delivery", orderId: "Order", paymentId: "Payment", settlementId: "RiderSettlement", actorId: "User" }, loose: ["key"], naturalKey: keyOf("key") },
  { model: "RiderEarning", module: "delivery", scope: tenant, refs: { riderId: "DeliveryRider", deliveryId: "Delivery", settlementId: "RiderSettlement", actorId: "User" }, loose: ["key"], naturalKey: keyOf("key"), terminal: ["SETTLED", "PAYROLL", "VOID"] },
  { model: "CustomerAddress", module: "customers", scope: tenant, refs: { customerId: "Customer" }, naturalKey: keyOf("customerId", "houseNumber", "street", "area") },
  { model: "CustomerPreference", module: "customers", scope: tenant, refs: { customerId: "Customer" }, naturalKey: keyOf("customerId") },
  { model: "ReviewScreening", module: "reviews", scope: tenant, refs: { reviewId: "Review", sessionId: "DiningSession" }, naturalKey: keyOf("reviewId"),
    omit: ["guestKey", "lockedUntil", "attempts"],
    // A check that was waiting must not register complaints or alert anyone after a restore.
    restoreAs: (row) => ({ status: row.status === "PENDING" ? "UNSCREENED" : row.status }) },
  { model: "ComplaintCategory", module: "care", scope: tenant, naturalKey: keyOf("name") },
  { model: "Complaint", module: "care", scope: tenant, naturalKey: keyOf("reference"), omit: ["guestKey"],
    refs: { customerId: "Customer", sessionId: "DiningSession", tableId: "Table", orderId: "Order", deliveryId: "Delivery", bookingId: "TableBooking", menuItemId: "MenuItem",
      stationId: "KitchenStation", assignedToId: "User", managerId: "User", createdById: "User", waiterId: "User", reviewId: "Review" } },
  { model: "ComplaintEvent", module: "care", scope: tenant, refs: { complaintId: "Complaint", actorId: "User" }, naturalKey: keyOf("complaintId", "createdAt", "kind", "message") },
  { model: "ComplaintAttachment", module: "care", scope: tenant, refs: { complaintId: "Complaint" }, naturalKey: keyOf("complaintId", "createdAt", "fileName") },
  { model: "ServiceRecovery", module: "care", scope: tenant, naturalKey: keyOf("complaintId", "createdAt", "type"),
    refs: { complaintId: "Complaint", customerId: "Customer", menuItemId: "MenuItem", orderId: "Order", paymentId: "Payment", resultOrderId: "Order", assignedToId: "User", requestedById: "User" },
    terminal: ["COMPLETED", "REJECTED", "CANCELLED"],
    // Compensation that was not finished must be asked for again, never carried out by a restore.
    restoreAs: (row) => ({ status: row.status === "PENDING" || row.status === "APPROVED" ? "CANCELLED" : row.status }) },
  { model: "ComplaintFollowUp", module: "care", scope: tenant, refs: { complaintId: "Complaint", assignedToId: "User" }, naturalKey: keyOf("complaintId", "createdAt") },
  { model: "PaymentRefund", module: "payments", scope: tenant, refs: { paymentId: "Payment", orderId: "Order", recoveryId: "ServiceRecovery" }, naturalKey: keyOf("paymentId", "createdAt", "amount") },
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
  { model: "InventoryCategory", module: "inventory", scope: tenant, naturalKey: keyOf("name") },
  { model: "StorageLocation", module: "inventory", scope: tenant, naturalKey: keyOf("name") },
  { model: "Supplier", module: "inventory", scope: tenant, naturalKey: keyOf("name") },
  { model: "Ingredient", module: "inventory", scope: tenant, naturalKey: keyOf("name"), imageFields: ["imageUrl"],
    refs: { categoryId: "InventoryCategory", locationId: "StorageLocation", supplierId: "Supplier" },
    // Reservations are live state; restored ones are released below.
    omit: ["reserved"] },
  { model: "PurchaseOrder", module: "inventory", scope: tenant, naturalKey: keyOf("number"), refs: { supplierId: "Supplier" }, terminal: ["CANCELLED", "CLOSED"], imageFields: ["invoiceUrl"] },
  { model: "PurchaseOrderItem", module: "inventory", scope: via("purchaseOrder"), refs: { purchaseOrderId: "PurchaseOrder", ingredientId: "Ingredient" },
    naturalKey: keyOf("purchaseOrderId", "ingredientId", "unit"), follows: "purchaseOrderId" },
  { model: "IngredientBatch", module: "inventory", scope: tenant, naturalKey: keyOf("ingredientId", "receivedAt"),
    refs: { ingredientId: "Ingredient", locationId: "StorageLocation", supplierId: "Supplier", purchaseItemId: "PurchaseOrderItem" } },
  { model: "Recipe", module: "inventory", scope: tenant, refs: { menuItemId: "MenuItem", outputIngredientId: "Ingredient" },
    naturalKey: (row) => [row.menuItemId ?? row.name, row.variantName, row.modifierName].join("|").toLowerCase() },
  { model: "RecipeLine", module: "inventory", scope: via("recipe"), refs: { recipeId: "Recipe", ingredientId: "Ingredient" },
    naturalKey: keyOf("recipeId", "ingredientId"), follows: "recipeId" },
  { model: "SupplierPayment", module: "inventory", scope: tenant, refs: { supplierId: "Supplier", purchaseOrderId: "PurchaseOrder" },
    naturalKey: keyOf("supplierId", "paidAt", "amount") },
  { model: "StockMovement", module: "inventory", scope: tenant, naturalKey: keyOf("ingredientId", "createdAt", "type", "quantity"),
    refs: { ingredientId: "Ingredient", batchId: "IngredientBatch", locationId: "StorageLocation", orderId: "Order", purchaseOrderId: "PurchaseOrder" } },
  { model: "StockAdjustment", module: "inventory", scope: tenant, refs: { ingredientId: "Ingredient", locationId: "StorageLocation" },
    naturalKey: keyOf("ingredientId", "createdAt"), terminal: ["APPROVED", "REJECTED"] },
  { model: "OrderStock", module: "inventory", scope: tenant, refs: { orderId: "Order", orderItemId: "OrderItem" }, naturalKey: keyOf("orderItemId"),
    terminal: ["CONSUMED"],
    restoreAs: (row) => ({ state: row.state === "RESERVED" ? "RELEASED" : row.state }) },
  { model: "Wastage", module: "inventory", scope: tenant, refs: { ingredientId: "Ingredient", orderId: "Order" },
    naturalKey: keyOf("ingredientId", "createdAt"), imageFields: ["imageUrl"] },
  { model: "Stocktake", module: "inventory", scope: tenant, naturalKey: keyOf("createdAt"), terminal: ["APPROVED", "REJECTED"] },
  { model: "InventorySettings", module: "inventory", scope: tenant, naturalKey: (row) => String(row.restaurantId) },
  { model: "FinanceAccount", module: "finance", scope: tenant, naturalKey: keyOf("code") },
  { model: "RecurringExpense", module: "finance", scope: tenant, naturalKey: keyOf("title", "frequency", "categoryCode") },
  { model: "Expense", module: "finance", scope: tenant, refs: { recurringId: "RecurringExpense" }, naturalKey: keyOf("title", "date", "amount"), terminal: ["REVERSED"] },
  { model: "ExpensePayment", module: "finance", scope: tenant, refs: { expenseId: "Expense" }, naturalKey: keyOf("expenseId", "paidAt", "amount") },
  { model: "CashSession", module: "finance", scope: tenant, naturalKey: keyOf("openedAt"),
    // A drawer that was open when the backup was taken must not reopen.
    restoreAs: (row) => ({ closedAt: row.closedAt ?? row.openedAt }) },
  // Entries follow their sources, whose new ids are written into "sourceKey".
  { model: "JournalEntry", module: "finance", scope: tenant, naturalKey: keyOf("sourceKey") },
  { model: "JournalLine", module: "finance", scope: via("entry"), refs: { entryId: "JournalEntry", accountId: "FinanceAccount" },
    naturalKey: keyOf("entryId", "accountId", "debit", "credit"), follows: "entryId" },
  { model: "Budget", module: "finance", scope: tenant, refs: { accountId: "FinanceAccount" }, naturalKey: keyOf("name", "startDate") },
  { model: "FinanceSettings", module: "finance", scope: tenant, naturalKey: (row) => String(row.restaurantId) },
  { model: "PosHeldOrder", module: "pos", scope: tenant, naturalKey: keyOf("reference", "createdAt") },
  { model: "PosSettings", module: "pos", scope: tenant, naturalKey: (row) => String(row.restaurantId) },
  // Check results and simulations describe one server, not the restaurant.
  { model: "MarketingSettings", module: "marketing", scope: tenant, naturalKey: (row) => String(row.restaurantId), omit: ["checks", "simulation"] },
  { model: "MarketingDesign", module: "marketing", scope: tenant, naturalKey: keyOf("name", "createdAt"), imageFields: ["imageUrl"] },
  { model: "MarketingUsage", module: "marketing", scope: tenant, naturalKey: keyOf("requestId"),
    restoreAs: (row) => ({ status: row.status === "PENDING" ? "FAILED" : row.status }) },
  { model: "LoyaltyProgram", module: "loyalty", scope: tenant, naturalKey: (row) => String(row.restaurantId) },
  { model: "MembershipLevel", module: "loyalty", scope: tenant, naturalKey: keyOf("name") },
  { model: "LoyaltyReward", module: "loyalty", scope: tenant, naturalKey: keyOf("name"), imageFields: ["imageUrl"] },
  { model: "LoyaltyOffer", module: "loyalty", scope: tenant, naturalKey: (row) => (row.code ? keyOf("code")(row) : keyOf("kind", "name")(row)) },
  { model: "StampCard", module: "loyalty", scope: tenant, naturalKey: keyOf("name") },
  { model: "Membership", module: "loyalty", scope: tenant, refs: { customerId: "Customer", levelId: "MembershipLevel" }, naturalKey: keyOf("customerId") },
  { model: "MembershipEvent", module: "loyalty", scope: tenant, refs: { customerId: "Customer" }, naturalKey: keyOf("customerId", "createdAt", "kind") },
  { model: "Referral", module: "loyalty", scope: tenant, refs: { referrerId: "Customer", refereeId: "Customer", orderId: "Order" }, naturalKey: keyOf("refereeId") },
  { model: "LoyaltyPurchase", module: "loyalty", scope: tenant, refs: { customerId: "Customer", orderId: "Order" }, naturalKey: keyOf("orderId", "customerId") },
  { model: "StampEvent", module: "loyalty", scope: tenant, refs: { cardId: "StampCard", customerId: "Customer", orderId: "Order" }, naturalKey: keyOf("cardId", "customerId", "orderId") },
  { model: "CustomerSegment", module: "marketing", scope: tenant, naturalKey: keyOf("name") },
  { model: "MessageTemplate", module: "marketing", scope: tenant, naturalKey: keyOf("name") },
  // Nothing may send, reward or run by itself because a backup came back.
  { model: "Campaign", module: "marketing", scope: tenant, refs: { offerId: "LoyaltyOffer", designId: "MarketingDesign", createdById: "User" }, naturalKey: keyOf("name", "createdAt"),
    restoreAs: (row) => {
      const statusNote = "Stopped when a backup was restored";
      // One that was already going out is closed, because starting it again would reach the same people twice.
      return row.status === "PROCESSING" || (row.status === "PAUSED" && row.round) ? { status: "COMPLETED", statusNote } : row.status === "SCHEDULED" ? { status: "PAUSED", statusNote } : {};
    } },
  { model: "Automation", module: "marketing", scope: tenant, naturalKey: keyOf("name"), restoreAs: () => ({ isActive: false }) },
  { model: "Voucher", module: "loyalty", scope: tenant, refs: { customerId: "Customer", orderId: "Order" }, loose: ["key", "sourceId"], naturalKey: keyOf("key"), terminal: ["USED", "EXPIRED", "CANCELLED"] },
  { model: "OrderBenefit", module: "loyalty", scope: tenant, refs: { orderId: "Order", customerId: "Customer" }, loose: ["refId"], naturalKey: (row) => `${row.orderId}|${row.kind}|${row.refId}` },
  { model: "LoyaltyEntry", module: "loyalty", scope: tenant, refs: { customerId: "Customer", transactionId: "LoyaltyTransaction", orderId: "Order", actorId: "User" }, loose: ["key", "sourceId"], naturalKey: keyOf("key") },
  { model: "MarketingConsent", module: "marketing", scope: tenant, refs: { customerId: "Customer" }, naturalKey: keyOf("customerId", "channel"),
    // The customer may have changed their mind since the backup, so an old yes only counts if it is still a yes today.
    restoreAs: (row, replaced) => ({ granted: row.granted === true && replaced?.granted === true }) },
  { model: "MarketingConsentEvent", module: "marketing", scope: tenant, refs: { customerId: "Customer" }, naturalKey: keyOf("customerId", "channel", "createdAt") },
  { model: "LoyaltyEvent", module: "loyalty", scope: tenant, refs: { customerId: "Customer", orderId: "Order" }, loose: ["key"], naturalKey: keyOf("key"),
    restoreAs: (row) => ({ processedAt: row.processedAt ?? row.createdAt }) },
  { model: "AutomationRun", module: "marketing", scope: tenant, refs: { automationId: "Automation", customerId: "Customer" }, loose: ["key"], naturalKey: keyOf("automationId", "key") },
  { model: "MarketingMessage", module: "marketing", scope: tenant, refs: { customerId: "Customer", offerId: "LoyaltyOffer", campaignId: "Campaign", automationId: "Automation" }, loose: ["key"], naturalKey: keyOf("key"),
    imageFields: ["imageUrl"], omit: ["leaseUntil"],
    // Five attempts is the limit, so a message from a backup can never be sent again.
    restoreAs: (row) => (row.status === "SENT" || row.status === "SUPPRESSED" ? {} : { status: "CANCELLED", statusNote: "Not sent: a backup was restored", attempts: 5 }) },
  { model: "AiSettings", module: "settings", scope: tenant, naturalKey: () => "settings" },
  { model: "AnalyticsSettings", module: "analytics", scope: tenant, naturalKey: () => "settings" },
  { model: "SavedReport", module: "analytics", scope: tenant, refs: { createdById: "User" }, naturalKey: keyOf("name", "createdAt") },
  { model: "BusinessTarget", module: "analytics", scope: tenant, naturalKey: keyOf("name", "metric", "startDay", "endDay") },
  { model: "SavedScenario", module: "analytics", scope: tenant, refs: { createdById: "User" }, naturalKey: keyOf("kind", "name", "createdAt") },
  { model: "BusinessAlert", module: "analytics", scope: tenant, loose: ["dedupeKey"], naturalKey: keyOf("dedupeKey"), terminal: ["RESOLVED", "DISMISSED"] },
  // A restored schedule waits until someone here chooses who receives it.
  { model: "ReportSchedule", module: "analytics", scope: tenant, refs: { createdById: "User" }, naturalKey: keyOf("name", "createdAt"),
    restoreAs: (_, replaced) => (replaced
      ? { active: replaced.active, recipientIds: replaced.recipientIds, nextRunAt: replaced.nextRunAt }
      : { active: false, recipientIds: [], nextRunAt: null, pausedReason: "Restored from a backup. Choose who gets it, then switch it on." }) },
  { model: "ReportRun", module: "analytics", scope: tenant, refs: { scheduleId: "ReportSchedule" }, naturalKey: keyOf("scheduleId", "periodKey"), omit: ["leaseUntil", "nextTryAt", "results"],
    restoreAs: (row) => (["PENDING", "RETRY", "RUNNING"].includes(String(row.status)) ? { status: "SKIPPED", error: "Not sent: a backup was restored" } : {}) },
  { model: "ReportExport", module: "analytics", scope: tenant, refs: { userId: "User" }, naturalKey: keyOf("report", "format", "createdAt") },
];

export const entity = (model: ModelName) => ENTITIES.find((spec) => spec.model === model)!;

/**
 * Sign-in history and sidebar favourites belong to the account, never to a restaurant backup.
 * Carts, customer sign-ins, codes, recognitions and staff alerts only make sense while they are live.
 * So do rider positions, trails and delivery codes.
 */
export const EXCLUDED_MODELS: ModelName[] = [
  "DemoWorkspace",
  "DemoMessage","LoginSession","NavigationPreference",
  "SharedCartItem", "ContactVerification", "CustomerSession", "CustomerRecognition", "StaffAlert", "LoyaltyJob",
  "DemoRides", "RiderLocation", "DeliveryTrackPoint", "DeliveryCode",
  // Private to the person who wrote them, so they never travel with a restaurant.
  "AiConversation", "AiMessage", "AiAction",
  // They describe this database and its devices. The orders and payments themselves are backed up.
  "IssuedOrderNumber", "OfflineSale",
  // A Local Hub and its devices hold keys that fit only this restaurant, so they are connected again.
  "LocalHub", "LocalHubPairing", "LocalHubDevice", "LocalHubOperation", "LocalHubEvent", "LocalHubSettings",
  // They belong to the organization and have a backup of their own.
  "Organization", "Branch", "OrganizationGrant", "OrganizationEvent", "OrganizationAlert", "SharedRecord", "MenuUpdate", "StockTransfer", "StockTransferItem", "StockTransferEvent",
  "PurchaseRequest", "PurchaseRequestItem", "BranchFundsTransfer", "BranchEntry", "OrganizationCustomer", "OrganizationCustomerLink", "StaffMove",
  "RequestKey", "RateLimit"];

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
