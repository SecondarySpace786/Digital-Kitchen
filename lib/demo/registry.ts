import { createContext, type DemoAccount, type GeneratorContext, type GeneratorInput, type World, type WorldKey } from "./context";
import { care } from "./generators/care";
import { finance } from "./generators/finance";
import { marketing } from "./generators/marketing";
import { menu } from "./generators/menu";
import { pos } from "./generators/pos";
import { orders } from "./generators/orders";
import { pantry } from "./generators/pantry";
import { deliveries, reservations, reviews } from "./generators/guests";
import { staff, stations, tables } from "./generators/setup";
import { stock } from "./generators/stock";

export interface DemoModule {
  id: string;
  label: string;
  dependsOn: string[];
  generate: (ctx: GeneratorContext) => void;
  /** The records this module owns; only selected modules are saved. */
  owns: WorldKey[];
}

/**
 * Add a module here to give a new feature demo data. Order matters: a module
 * must come after everything it depends on. Its database models also belong in
 * the backup registry, which is what reset uses to clean up.
 */
export const DEMO_MODULES: DemoModule[] = [
  { id: "stations", label: "Kitchen stations", dependsOn: [], generate: stations, owns: ["kitchenStation"] },
  { id: "staff", label: "Staff, roles and attendance", dependsOn: ["stations"], generate: staff, owns: ["customRole", "user", "staffShift"] },
  { id: "tables", label: "Tables and floor plan", dependsOn: ["staff"], generate: tables, owns: ["table"] },
  { id: "menu", label: "Menu, variants and combos", dependsOn: ["stations"], generate: menu, owns: ["menuCategory", "menuItem", "menuItemVariant", "menuItemModifier", "comboDeal", "comboDealItem"] },
  { id: "pantry", label: "Ingredients, suppliers and recipes", dependsOn: ["menu"], generate: pantry, owns: ["inventoryCategory", "storageLocation", "supplier", "ingredient", "recipe", "recipeLine"] },
  { id: "orders", label: "Customers, orders and payments", dependsOn: ["tables", "menu", "staff"], generate: orders, owns: ["customer", "diningSession", "order", "orderItem", "payment", "digitalReceipt", "loyaltyTransaction", "serviceRequest", "staffActivityLog"] },
  { id: "stock", label: "Purchases and stock history", dependsOn: ["pantry", "orders"], generate: stock, owns: ["purchaseOrder", "purchaseOrderItem", "ingredientBatch", "stockMovement", "stockAdjustment", "orderStock", "supplierPayment", "wastage", "stocktake"] },
  { id: "reservations", label: "Reservations and waitlist", dependsOn: ["tables"], generate: reservations, owns: ["tableBooking"] },
  { id: "delivery", label: "Delivery and riders", dependsOn: ["orders"], generate: deliveries, owns: ["deliveryRider", "delivery", "deliveryStatusHistory", "deliveryMessage"] },
  { id: "reviews", label: "Reviews and feedback", dependsOn: ["orders"], generate: reviews, owns: ["review", "gameSession"] },
  { id: "finance", label: "Finance, expenses and cash", dependsOn: ["staff", "orders", "stock"], generate: finance, owns: ["financeAccount", "recurringExpense", "expense", "expensePayment", "cashSession", "journalEntry", "journalLine", "budget", "financeSettings"] },
  { id: "pos", label: "Point of Sale", dependsOn: ["menu"], generate: pos, owns: ["posSettings", "posHeldOrder"] },
  { id: "marketing", label: "Marketing Studio", dependsOn: ["menu"], generate: marketing, owns: ["marketingSettings", "marketingDesign", "marketingUsage"] },
  { id: "care", label: "Complaints, group orders and customer care", dependsOn: ["orders", "delivery", "reviews"], generate: care, owns: ["guestParticipant", "orderItemShare", "serviceRequestDetail", "paymentShare", "customerPreference", "reviewScreening", "complaint", "complaintEvent", "complaintAttachment", "serviceRecovery", "complaintFollowUp", "paymentRefund"] },
];

/** The chosen modules plus everything they need, in generation order. */
export function resolveModules(chosen: string[] | undefined, modules = DEMO_MODULES): DemoModule[] {
  const wanted = new Set(chosen?.length ? chosen : modules.map((m) => m.id));
  for (const item of [...modules].reverse()) if (wanted.has(item.id)) item.dependsOn.forEach((id) => wanted.add(id));
  return modules.filter((m) => wanted.has(m.id));
}

export function buildWorld(input: GeneratorInput, chosen?: string[]): { world: World; modules: DemoModule[] } {
  const ctx = createContext(input);
  const modules = resolveModules(chosen);
  for (const item of modules) item.generate(ctx);
  return { world: ctx.world, modules };
}

export type { DemoAccount };
