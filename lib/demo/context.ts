import type { Prisma as P } from "@prisma/client";
import type { DemoCounts } from "./config";
import type { SeededRandom } from "./prng";

/** Every row a generator can create, listed in the order it must be inserted. */
export interface World {
  kitchenStation: P.KitchenStationCreateManyInput[];
  customRole: P.CustomRoleCreateManyInput[];
  user: P.UserCreateManyInput[];
  staffShift: P.StaffShiftCreateManyInput[];
  table: P.TableCreateManyInput[];
  diningSession: P.DiningSessionCreateManyInput[];
  menuCategory: P.MenuCategoryCreateManyInput[];
  menuItem: P.MenuItemCreateManyInput[];
  menuItemVariant: P.MenuItemVariantCreateManyInput[];
  menuItemModifier: P.MenuItemModifierCreateManyInput[];
  comboDeal: P.ComboDealCreateManyInput[];
  comboDealItem: P.ComboDealItemCreateManyInput[];
  inventoryCategory: P.InventoryCategoryCreateManyInput[];
  storageLocation: P.StorageLocationCreateManyInput[];
  supplier: P.SupplierCreateManyInput[];
  ingredient: P.IngredientCreateManyInput[];
  recipe: P.RecipeCreateManyInput[];
  recipeLine: P.RecipeLineCreateManyInput[];
  customer: P.CustomerCreateManyInput[];
  order: P.OrderCreateManyInput[];
  orderItem: P.OrderItemCreateManyInput[];
  payment: P.PaymentCreateManyInput[];
  digitalReceipt: P.DigitalReceiptCreateManyInput[];
  loyaltyTransaction: P.LoyaltyTransactionCreateManyInput[];
  serviceRequest: P.ServiceRequestCreateManyInput[];
  purchaseOrder: P.PurchaseOrderCreateManyInput[];
  purchaseOrderItem: P.PurchaseOrderItemCreateManyInput[];
  ingredientBatch: P.IngredientBatchCreateManyInput[];
  stockMovement: P.StockMovementCreateManyInput[];
  stockAdjustment: P.StockAdjustmentCreateManyInput[];
  orderStock: P.OrderStockCreateManyInput[];
  supplierPayment: P.SupplierPaymentCreateManyInput[];
  wastage: P.WastageCreateManyInput[];
  stocktake: P.StocktakeCreateManyInput[];
  tableBooking: P.TableBookingCreateManyInput[];
  deliveryRider: P.DeliveryRiderCreateManyInput[];
  delivery: P.DeliveryCreateManyInput[];
  deliveryStatusHistory: P.DeliveryStatusHistoryCreateManyInput[];
  deliveryMessage: P.DeliveryMessageCreateManyInput[];
  deliveryConfig: P.DeliveryConfigCreateManyInput[];
  deliveryZone: P.DeliveryZoneCreateManyInput[];
  riderProfile: P.RiderProfileCreateManyInput[];
  deliveryJob: P.DeliveryJobCreateManyInput[];
  deliveryAssignment: P.DeliveryAssignmentCreateManyInput[];
  deliveryEvent: P.DeliveryEventCreateManyInput[];
  riderSettlement: P.RiderSettlementCreateManyInput[];
  riderCash: P.RiderCashCreateManyInput[];
  riderEarning: P.RiderEarningCreateManyInput[];
  review: P.ReviewCreateManyInput[];
  gameSession: P.GameSessionCreateManyInput[];
  staffActivityLog: P.StaffActivityLogCreateManyInput[];
  financeAccount: P.FinanceAccountCreateManyInput[];
  recurringExpense: P.RecurringExpenseCreateManyInput[];
  expense: P.ExpenseCreateManyInput[];
  expensePayment: P.ExpensePaymentCreateManyInput[];
  cashSession: P.CashSessionCreateManyInput[];
  journalEntry: P.JournalEntryCreateManyInput[];
  journalLine: P.JournalLineCreateManyInput[];
  budget: P.BudgetCreateManyInput[];
  financeSettings: P.FinanceSettingsCreateManyInput[];
  posHeldOrder: P.PosHeldOrderCreateManyInput[];
  posSettings: P.PosSettingsCreateManyInput[];
  marketingSettings: P.MarketingSettingsCreateManyInput[];
  marketingDesign: P.MarketingDesignCreateManyInput[];
  marketingUsage: P.MarketingUsageCreateManyInput[];
  guestParticipant: P.GuestParticipantCreateManyInput[];
  orderItemShare: P.OrderItemShareCreateManyInput[];
  serviceRequestDetail: P.ServiceRequestDetailCreateManyInput[];
  paymentShare: P.PaymentShareCreateManyInput[];
  customerPreference: P.CustomerPreferenceCreateManyInput[];
  reviewScreening: P.ReviewScreeningCreateManyInput[];
  complaint: P.ComplaintCreateManyInput[];
  complaintEvent: P.ComplaintEventCreateManyInput[];
  complaintAttachment: P.ComplaintAttachmentCreateManyInput[];
  serviceRecovery: P.ServiceRecoveryCreateManyInput[];
  complaintFollowUp: P.ComplaintFollowUpCreateManyInput[];
  paymentRefund: P.PaymentRefundCreateManyInput[];
  loyaltyProgram: P.LoyaltyProgramCreateManyInput[];
  membershipLevel: P.MembershipLevelCreateManyInput[];
  membership: P.MembershipCreateManyInput[];
  membershipEvent: P.MembershipEventCreateManyInput[];
  loyaltyEntry: P.LoyaltyEntryCreateManyInput[];
  loyaltyReward: P.LoyaltyRewardCreateManyInput[];
  loyaltyOffer: P.LoyaltyOfferCreateManyInput[];
  loyaltyPurchase: P.LoyaltyPurchaseCreateManyInput[];
  voucher: P.VoucherCreateManyInput[];
  orderBenefit: P.OrderBenefitCreateManyInput[];
  stampCard: P.StampCardCreateManyInput[];
  stampEvent: P.StampEventCreateManyInput[];
  referral: P.ReferralCreateManyInput[];
  marketingConsent: P.MarketingConsentCreateManyInput[];
  marketingConsentEvent: P.MarketingConsentEventCreateManyInput[];
  customerSegment: P.CustomerSegmentCreateManyInput[];
  messageTemplate: P.MessageTemplateCreateManyInput[];
  campaign: P.CampaignCreateManyInput[];
  automation: P.AutomationCreateManyInput[];
  automationRun: P.AutomationRunCreateManyInput[];
  marketingMessage: P.MarketingMessageCreateManyInput[];
  demoMessage: P.DemoMessageCreateManyInput[];
  savedReport: P.SavedReportCreateManyInput[];
  businessTarget: P.BusinessTargetCreateManyInput[];
  savedScenario: P.SavedScenarioCreateManyInput[];
  reportSchedule: P.ReportScheduleCreateManyInput[];
}

export type WorldKey = keyof World;

export const WORLD_KEYS: WorldKey[] = [
  "kitchenStation", "customRole", "user", "staffShift", "table", "diningSession", "menuCategory", "menuItem",
  "menuItemVariant", "menuItemModifier", "comboDeal", "comboDealItem", "inventoryCategory", "storageLocation",
  "supplier", "ingredient", "recipe", "recipeLine", "customer", "order", "orderItem", "payment", "digitalReceipt",
  "loyaltyTransaction", "serviceRequest", "purchaseOrder", "purchaseOrderItem", "ingredientBatch", "stockMovement",
  "stockAdjustment", "orderStock", "supplierPayment", "wastage", "stocktake", "tableBooking", "deliveryRider",
  "delivery", "deliveryStatusHistory", "deliveryMessage",
  "deliveryConfig", "deliveryZone", "riderProfile", "deliveryJob", "deliveryAssignment", "deliveryEvent", "riderSettlement", "riderCash", "riderEarning", "review", "gameSession", "staffActivityLog",
  "financeAccount", "recurringExpense", "expense", "expensePayment", "cashSession", "journalEntry", "journalLine", "budget", "financeSettings",
  "posHeldOrder", "posSettings",
  "marketingSettings", "marketingDesign", "marketingUsage",
  "guestParticipant", "orderItemShare", "serviceRequestDetail", "paymentShare", "customerPreference", "reviewScreening",
  "complaint", "complaintEvent", "complaintAttachment", "serviceRecovery", "complaintFollowUp", "paymentRefund",
  "loyaltyProgram", "membershipLevel", "membership", "membershipEvent", "loyaltyEntry", "loyaltyReward", "loyaltyOffer", "loyaltyPurchase", "voucher", "orderBenefit", "stampCard", "stampEvent", "referral",
  "marketingConsent", "marketingConsentEvent", "customerSegment", "messageTemplate", "campaign", "automation", "automationRun", "marketingMessage", "demoMessage",
  "savedReport", "businessTarget", "savedScenario", "reportSchedule",
];

export const emptyWorld = () => Object.fromEntries(WORLD_KEYS.map((key) => [key, []])) as unknown as World;

/** An existing demo account the generator must reuse, one per role. */
export interface DemoAccount {
  id: string;
  role: string;
  name: string;
}

export interface GeneratorInput {
  restaurantId: string;
  counts: DemoCounts;
  days: number;
  now: Date;
  rng: SeededRandom;
  accounts: DemoAccount[];
  taxRate: number;
  serviceRate: number;
}

export interface GeneratorContext extends GeneratorInput {
  world: World;
  /** Ids are derived, so one seed always produces the same records. */
  id: (kind: string) => string;
  /** A moment `daysAgo` days back at the given Pakistan time, never in the future. */
  at: (daysAgo: number, hour: number, minute?: number) => Date;
  /** Data one generator publishes for the ones that depend on it. */
  shared: Record<string, unknown>;
}

const PKT_OFFSET_MS = 5 * 3_600_000; // Asia/Karachi has no daylight saving.
const DAY_MS = 86_400_000;

export function createContext(input: GeneratorInput): GeneratorContext {
  const counters = new Map<string, number>();
  const local = input.now.getTime() + PKT_OFFSET_MS;
  const midnight = local - (local % DAY_MS) - PKT_OFFSET_MS;
  return {
    ...input,
    world: emptyWorld(),
    shared: {},
    id: (kind) => {
      const next = (counters.get(kind) ?? 0) + 1;
      counters.set(kind, next);
      return `${input.restaurantId}_${kind}${next}`;
    },
    at: (daysAgo, hour, minute = 0) => {
      const time = midnight - daysAgo * DAY_MS + hour * 3_600_000 + minute * 60_000;
      return new Date(Math.min(time, input.now.getTime() - input.rng.int(1, 40) * 60_000));
    },
  };
}

export const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
