import type { DemoPresetCounts } from "@/lib/demo/config";

export type DemoModuleId =
  | "profile"
  | "stations"
  | "tables"
  | "staff"
  | "menu"
  | "customers"
  | "orders"
  | "payments"
  | "reservations"
  | "delivery"
  | "reviews"
  | "inventory"
  | "notifications";

export interface DemoModuleInfo {
  id: DemoModuleId;
  label: string;
  description: string;
  dependsOn: DemoModuleId[];
  defaultEnabled: boolean;
}

export const DEMO_MODULE_REGISTRY: DemoModuleInfo[] = [
  { id: "profile", label: "Restaurant Profile & Settings", description: "Digital Restaurant Demo profile, PKR, Asia/Karachi, taxes, Wi-Fi", dependsOn: [], defaultEnabled: true },
  { id: "stations", label: "Kitchen Stations", description: "Main Kitchen, Grill & BBQ, Fast Food, Pizza, Drinks, Desserts", dependsOn: ["profile"], defaultEnabled: true },
  { id: "staff", label: "Staff, Roles & Shifts", description: "All supported roles, employee IDs, shifts, and activity logs", dependsOn: ["stations"], defaultEnabled: true },
  { id: "tables", label: "Tables & Floor Plan", description: "Tables across 6 zones with realistic statuses & waiter assignments", dependsOn: ["staff"], defaultEnabled: true },
  { id: "menu", label: "Menu, Variants & Combos", description: "15 categories, realistic Pakistani dishes, sizes, add-ons, 15 combos", dependsOn: ["stations"], defaultEnabled: true },
  { id: "customers", label: "Customers & Loyalty CRM", description: "First-time, returning, VIP, and dormant customers with points", dependsOn: ["profile"], defaultEnabled: true },
  { id: "orders", label: "Orders & Kitchen Tickets", description: "Dine-in, takeaway, delivery orders distributed over history", dependsOn: ["tables", "menu", "customers", "staff"], defaultEnabled: true },
  { id: "payments", label: "Payments & Receipts", description: "Cash, Card, JazzCash, Easypaisa, Bank Transfer & Z-Report consistency", dependsOn: ["orders"], defaultEnabled: true },
  { id: "reservations", label: "Reservations & Waitlist", description: "Upcoming, confirmed, completed, cancelled, no-shows & walk-ins", dependsOn: ["tables"], defaultEnabled: true },
  { id: "delivery", label: "Delivery & Riders", description: "Riders, assignments, statuses, fees, and tracking history", dependsOn: ["orders"], defaultEnabled: true },
  { id: "reviews", label: "Reviews & Feedback", description: "1–5 star reviews in English, Urdu, and Roman Urdu", dependsOn: ["orders", "customers"], defaultEnabled: true },
  { id: "inventory", label: "Smart Inventory & Suppliers", description: "Categories, storage locations, suppliers, ingredients, batches, POs, wastage", dependsOn: ["menu"], defaultEnabled: true },
  { id: "notifications", label: "Activity & Audit Logs", description: "Audit log history across staff, orders, payments, and inventory", dependsOn: ["orders", "staff"], defaultEnabled: true },
];

export interface DemoGenerationOptions {
  preset: "small" | "medium" | "large" | "custom";
  counts: DemoPresetCounts;
  days: number;
  seed: string;
  modules: DemoModuleId[];
}

export interface DemoModuleReport {
  module: DemoModuleId;
  created: number;
  durationMs: number;
  status: "ok" | "skipped" | "error";
  message?: string;
}

export interface DemoGenerationSummary {
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  seed: string;
  days: number;
  totalCreated: number;
  durationMs: number;
  generatedAt: string;
  modules: DemoModuleReport[];
}
