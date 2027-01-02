import type { Prisma } from "@prisma/client";

export type Topic = Prisma.ModelName;

const ORDERS: Topic[] = ["Order", "OrderItem", "Payment", "Table"];
const VISIT: Topic[] = ["ServiceRequest", "ServiceRequestDetail", "GuestParticipant", "SharedCartItem"];
const MENU: Topic[] = ["MenuCategory", "MenuItem", "ComboDeal", "Restaurant"];
const DELIVERY: Topic[] = [
  "Delivery",
  "DeliveryStatusHistory",
  "DeliveryRider",
  "DeliverySettings",
  "DeliveryJob",
  "DeliveryAssignment",
  "RiderProfile",
  "Order",
  "Payment",
];

/** The changes each screen needs to hear about. */
export const TOPICS = {
  overview: [
    ...ORDERS,
    "ServiceRequest",
    "TableBooking",
    "MenuItem",
    "KitchenStation",
    "User",
    "StaffShift",
    "StaffActivityLog",
    "Review",
    "Customer",
    "Restaurant",
  ],
  orders: [...ORDERS, "Restaurant"],
  kitchen: [...ORDERS, "DeliveryJob", "KitchenStation", "Restaurant"],
  floor: ["Table", "ServiceRequest", "ServiceRequestDetail", "Order", "TableBooking", "Restaurant"],
  payments: [...ORDERS, "DigitalReceipt"],
  bookings: ["TableBooking", "Table"],
  customers: ["Customer", "LoyaltyTransaction", "Order"],
  reviews: ["Review", "Restaurant"],
  menu: [...MENU, "KitchenStation"],
  tables: ["Table", "Restaurant", "User"],
  staff: ["User", "StaffShift", "KitchenStation"],
  shifts: ["StaffShift", "User"],
  notifications: ["Order", "ServiceRequest", "Payment", "TableBooking", "Expense", "StaffAlert"],
  complaints: ["Complaint", "ComplaintEvent", "ComplaintFollowUp", "ServiceRecovery", "CustomerRecognition", "ComplaintCategory", "ReviewScreening"],
  attention: ["CustomerRecognition", "Complaint", "ServiceRecovery", "ComplaintFollowUp", "Order", "Table", "TableBooking"],
  settings: ["Restaurant"],
  /** Signals reach a screen from its own branch only, so head office pages also look again every minute. */
  organization: ["Branch", "BranchEntry", "PurchaseRequest", "Restaurant", "StaffAlert"],
  /** Records that change a figure. The ledger is left out: it is written from these and would only load everything twice. */
  analytics: ["Order", "Payment", "PaymentRefund", "Expense", "StockMovement", "Delivery", "DeliveryJob", "LoyaltyTransaction", "Complaint", "ServiceRecovery", "Review", "StaffShift", "MenuItem", "Recipe", "AnalyticsSettings"],
  businessAlerts: ["BusinessAlert"],
  targets: ["BusinessTarget", "Order", "Expense", "StockMovement", "Review"],
  savedReports: ["SavedReport"],
  scenarios: ["SavedScenario"],
  reportSchedules: ["ReportSchedule", "ReportRun", "SavedReport"],
  audit: ["StaffActivityLog"],
  delivery: [...DELIVERY, "MenuItem"],
  /** Only the map listens to positions, so other screens stay quiet while riders move. */
  deliveryMap: [...DELIVERY, "RiderLocation", "DeliveryZone", "DeliveryConfig"],
  deliverySetup: ["DeliveryZone", "DeliveryConfig", "DeliverySettings"],
  riders: ["DeliveryRider", "RiderProfile", "User", "StaffShift", "DeliveryJob", "RiderCash"],
  riderMoney: ["RiderCash", "RiderEarning", "RiderSettlement"],
  deliveryChat: ["DeliveryMessage"],
  admin: ["Restaurant", "User", "Order"],
  guestTable: [...ORDERS, ...MENU, ...VISIT, "LoyaltyTransaction", "Customer", "GameSession"],
  guestVisit: [...ORDERS, ...VISIT],
  guestGroup: ["GuestParticipant", "SharedCartItem", "Order", "Payment"],
  publicMenu: [...MENU, "DeliverySettings", "DeliveryConfig", "DeliveryZone"],
  publicBooking: ["TableBooking", "Table", "Restaurant"],
  tracking: [...DELIVERY, "DeliveryCode", "RiderLocation"],
  rider: [...DELIVERY, "DeliveryMessage", "StaffAlert", "StaffShift"],
  navBadges: [
    "Order", "OrderItem", "Payment", "Delivery", "TableBooking", "Expense",
    "Ingredient", "IngredientBatch", "KitchenStation",
  ],
  favourites: ["NavigationPreference"],
  loyalty: ["LoyaltyTransaction", "Customer", "Membership", "Voucher", "StampEvent", "Referral", "LoyaltyOffer", "Campaign"],
  loyaltySetup: ["LoyaltyProgram", "MembershipLevel", "LoyaltyReward", "LoyaltyOffer", "StampCard", "MenuItem", "MenuCategory", "ComboDeal"],
  campaigns: ["Campaign", "MarketingMessage", "Automation", "AutomationRun", "CustomerSegment", "MessageTemplate", "MarketingConsent", "LoyaltyOffer"],
  guestRewards: ["Order", "LoyaltyTransaction", "Membership", "Voucher", "StampEvent", "MarketingMessage", "LoyaltyReward", "StampCard", "MembershipLevel", "LoyaltyProgram", "LoyaltyOffer"],
  /** Changes to one customer. Only that customer may hear about them. */
  guestPrivate: ["LoyaltyTransaction", "Membership", "Voucher", "StampEvent", "MarketingMessage"],
  guestOffers: ["LoyaltyReward", "StampCard", "MembershipLevel", "LoyaltyProgram", "LoyaltyOffer"],
  pos: [...ORDERS, ...MENU, "PosHeldOrder", "PosSettings", "CashSession", "LoyaltyOffer"],
  finance: [
    "Order", "Payment", "StockMovement", "SupplierPayment", "PurchaseOrder", "Expense", "ExpensePayment",
    "JournalEntry", "CashSession", "Budget", "FinanceSettings", "PaymentRefund", "ServiceRecovery",
    "RiderCash", "RiderEarning", "RiderSettlement",
  ],
} satisfies Record<string, Topic[]>;
