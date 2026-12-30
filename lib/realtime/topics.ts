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
  kitchen: [...ORDERS, "KitchenStation", "Restaurant"],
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
  audit: ["StaffActivityLog"],
  delivery: [...DELIVERY, "MenuItem"],
  deliveryChat: ["DeliveryMessage"],
  admin: ["Restaurant", "User", "Order"],
  guestTable: [...ORDERS, ...MENU, ...VISIT, "LoyaltyTransaction", "Customer", "GameSession"],
  guestVisit: [...ORDERS, ...VISIT],
  guestGroup: ["GuestParticipant", "SharedCartItem", "Order", "Payment"],
  publicMenu: [...MENU, "DeliverySettings"],
  publicBooking: ["TableBooking", "Table", "Restaurant"],
  tracking: DELIVERY,
  rider: [...DELIVERY, "DeliveryMessage"],
  navBadges: [
    "Order", "OrderItem", "Payment", "Delivery", "TableBooking", "Expense",
    "Ingredient", "IngredientBatch", "KitchenStation",
  ],
  favourites: ["NavigationPreference"],
  loyalty: ["LoyaltyTransaction", "Customer"],
  pos: [...ORDERS, ...MENU, "PosHeldOrder", "PosSettings", "CashSession"],
  finance: [
    "Order", "Payment", "StockMovement", "SupplierPayment", "PurchaseOrder", "Expense", "ExpensePayment",
    "JournalEntry", "CashSession", "Budget", "FinanceSettings", "PaymentRefund", "ServiceRecovery",
  ],
} satisfies Record<string, Topic[]>;
