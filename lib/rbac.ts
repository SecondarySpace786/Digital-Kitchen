import type { UserRole } from "@prisma/client";

export type DataVisibilityScope =
  | "ENTIRE_RESTAURANT"
  | "ASSIGNED_ZONE"
  | "ASSIGNED_TABLES"
  | "ASSIGNED_STATION"
  | "ASSIGNED_DELIVERIES"
  | "OWN_RECORDS"
  | "CURRENT_SHIFT"
  | "NO_ACCESS";

export type PermissionKey =
  | "overview.view"
  | "orders.view"
  | "orders.create"
  | "orders.approve"
  | "orders.cancel"
  | "orders.serve"
  | "kitchen.view"
  | "kitchen.cook"
  | "kitchen.ready"
  | "kitchen.all_stations"
  | "tables.view"
  | "tables.manage"
  | "tables.assign"
  | "tables.clean"
  | "tables.qr"
  | "payments.view"
  | "payments.process"
  | "payments.discount"
  | "payments.refund"
  | "payments.receipts"
  | "revenue.view_full"
  | "customers.view"
  | "customers.manage"
  | "customers.loyalty"
  | "loyalty.manage"
  | "marketing.manage"
  | "campaigns.manage"
  | "campaigns.approve"
  | "complaints.view"
  | "complaints.create"
  | "complaints.manage"
  | "complaints.approve"
  | "reservations.view"
  | "reservations.manage"
  | "delivery.view"
  | "delivery.manage"
  | "delivery.approve"
  | "delivery.settle"
  | "delivery.rider_only"
  | "menu.view"
  | "menu.manage"
  | "staff.view"
  | "staff.manage"
  | "staff.permissions"
  | "attendance.view_all"
  | "reports.view"
  | "settings.manage"
  | "backup.manage"
  | "ai.use"
  | "inventory.view"
  | "inventory.manage"
  | "inventory.stock"
  | "inventory.wastage"
  | "inventory.costs"
  | "inventory.recipes"
  | "inventory.suppliers"
  | "inventory.purchase"
  | "inventory.approve"
  | "inventory.reports"
  | "finance.view"
  | "finance.submit"
  | "finance.approve"
  | "finance.post"
  | "finance.reports"
  | "finance.drawer"
  | "finance.settings";

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  category:
    | "Orders"
    | "Kitchen"
    | "Tables"
    | "Payments"
    | "Customers"
    | "Operations"
    | "Inventory"
    | "Finance"
    | "Administration";
  description: string;
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  { key: "overview.view", label: "View Overview", category: "Operations", description: "Access executive restaurant overview dashboard" },
  { key: "orders.view", label: "View Orders", category: "Orders", description: "View active and past orders within scope" },
  { key: "orders.create", label: "Create Orders", category: "Orders", description: "Take new orders or add items" },
  { key: "orders.approve", label: "Approve Orders", category: "Orders", description: "Approve or reject pending customer orders" },
  { key: "orders.cancel", label: "Cancel Orders", category: "Orders", description: "Cancel active orders" },
  { key: "orders.serve", label: "Mark Served", category: "Orders", description: "Mark ready orders as served to table" },
  { key: "kitchen.view", label: "View Kitchen Tickets", category: "Kitchen", description: "View kitchen display system tickets" },
  { key: "kitchen.cook", label: "Start Cooking", category: "Kitchen", description: "Accept and start preparing kitchen items" },
  { key: "kitchen.ready", label: "Mark Ready", category: "Kitchen", description: "Mark station items as ready for pass" },
  { key: "kitchen.all_stations", label: "View All Stations", category: "Kitchen", description: "Access all kitchen stations beyond assigned" },
  { key: "tables.view", label: "View Tables", category: "Tables", description: "View floor map and table statuses" },
  { key: "tables.manage", label: "Manage Tables", category: "Tables", description: "Create, edit, or delete dining tables" },
  { key: "tables.assign", label: "Assign Tables", category: "Tables", description: "Assign waiters and zones to tables" },
  { key: "tables.clean", label: "Clean Tables", category: "Tables", description: "Accept and complete table cleaning tasks" },
  { key: "tables.qr", label: "Manage QR Codes", category: "Tables", description: "Generate or regenerate table QR codes" },
  { key: "payments.view", label: "View Bills", category: "Payments", description: "View unpaid and settled bills" },
  { key: "payments.process", label: "Process Payments", category: "Payments", description: "Collect cash, card, and digital payments" },
  { key: "payments.discount", label: "Apply Discounts", category: "Payments", description: "Apply authorized order discounts" },
  { key: "payments.refund", label: "Approve Refunds", category: "Payments", description: "Issue refunds on completed payments" },
  { key: "payments.receipts", label: "Print/Send Receipts", category: "Payments", description: "Print or resend digital receipts" },
  { key: "revenue.view_full", label: "View Full Revenue", category: "Payments", description: "Access restaurant-wide sales and Z-reports" },
  { key: "customers.view", label: "View Customers", category: "Customers", description: "View customer directory" },
  { key: "customers.manage", label: "Manage Customers", category: "Customers", description: "Edit profiles and send re-engagement messages" },
  { key: "customers.loyalty", label: "Manage Loyalty", category: "Customers", description: "Adjust loyalty points and rewards" },
  { key: "loyalty.manage", label: "Set Up Loyalty", category: "Customers", description: "Edit levels, rewards, coupons, stamp cards and program rules" },
  { key: "marketing.manage", label: "Use Marketing Studio", category: "Customers", description: "Design posters and captions" },
  { key: "campaigns.manage", label: "Create Campaigns", category: "Customers", description: "Prepare campaigns, segments, templates and automations" },
  { key: "campaigns.approve", label: "Approve Campaigns", category: "Customers", description: "Approve a campaign so it is sent, and switch automations on" },
  { key: "complaints.view", label: "View Complaints", category: "Customers", description: "See every complaint, internal notes and analytics" },
  { key: "complaints.create", label: "Record Complaints", category: "Customers", description: "Log a complaint and request a recovery" },
  { key: "complaints.manage", label: "Manage Complaints", category: "Customers", description: "Assign, investigate, answer and resolve complaints" },
  { key: "complaints.approve", label: "Approve Compensation", category: "Customers", description: "Approve recoveries up to the restaurant's limit" },
  { key: "reservations.view", label: "View Reservations", category: "Operations", description: "View bookings and walk-in waitlist" },
  { key: "reservations.manage", label: "Manage Reservations", category: "Operations", description: "Create, confirm, seat, or cancel bookings" },
  { key: "delivery.view", label: "View Deliveries", category: "Operations", description: "View delivery queue and rider status" },
  { key: "delivery.manage", label: "Dispatch Deliveries", category: "Operations", description: "Assign riders and manage delivery settings" },
  { key: "delivery.approve", label: "Decide Delivery Exceptions", category: "Operations", description: "Approve redeliveries, close failed deliveries, confirm without a code and manage riders" },
  { key: "delivery.settle", label: "Rider Settlements", category: "Operations", description: "Receive rider cash and pay rider earnings" },
  { key: "delivery.rider_only", label: "Rider Portal", category: "Operations", description: "Access assigned deliveries only" },
  { key: "menu.view", label: "View Menu", category: "Operations", description: "Browse dishes, combos, and availability" },
  { key: "menu.manage", label: "Manage Menu", category: "Administration", description: "Create/edit categories, dishes, and combos" },
  { key: "staff.view", label: "View Staff", category: "Administration", description: "View team directory and live shifts" },
  { key: "staff.manage", label: "Manage Staff", category: "Administration", description: "Add, edit, or deactivate staff accounts" },
  { key: "staff.permissions", label: "Manage Permissions", category: "Administration", description: "Create custom roles and edit permissions" },
  { key: "attendance.view_all", label: "Monitor Attendance", category: "Administration", description: "View all employee shift logs and hours" },
  { key: "reports.view", label: "View Reports", category: "Administration", description: "Access operational and financial reports" },
  { key: "settings.manage", label: "Manage Settings", category: "Administration", description: "Configure restaurant settings and integrations" },
  { key: "backup.manage", label: "Backup & Restore", category: "Administration", description: "Export and restore restaurant backups" },
  { key: "ai.use", label: "Use AI Assistant", category: "Operations", description: "Use role-scoped AI operations assistant" },
  { key: "inventory.view", label: "View Inventory", category: "Inventory", description: "See ingredients and stock levels" },
  { key: "inventory.manage", label: "Manage Ingredients", category: "Inventory", description: "Add and edit ingredients, categories and locations" },
  { key: "inventory.stock", label: "Adjust Stock", category: "Inventory", description: "Stock in and out, transfers, stocktaking and preparation" },
  { key: "inventory.wastage", label: "Record Wastage", category: "Inventory", description: "Log wasted food and ingredients" },
  { key: "inventory.costs", label: "View Ingredient Costs", category: "Inventory", description: "See purchase prices, values and margins" },
  { key: "inventory.recipes", label: "Edit Recipes", category: "Inventory", description: "Create recipes and dish costing" },
  { key: "inventory.suppliers", label: "Manage Suppliers", category: "Inventory", description: "Supplier details, bank information and payments" },
  { key: "inventory.purchase", label: "Purchase Orders", category: "Inventory", description: "Create purchases and receive goods" },
  { key: "inventory.approve", label: "Approve Inventory", category: "Inventory", description: "Approve purchases, adjustments and stocktakes" },
  { key: "inventory.reports", label: "Inventory Reports", category: "Inventory", description: "View and export inventory reports" },
  { key: "finance.view", label: "View Finance", category: "Finance", description: "See the financial overview, expenses and balances" },
  { key: "finance.submit", label: "Submit Expenses", category: "Finance", description: "Raise expense requests" },
  { key: "finance.approve", label: "Approve Expenses", category: "Finance", description: "Approve or reject expenses within the limit" },
  { key: "finance.post", label: "Post Transactions", category: "Finance", description: "Record payments, transfers, reversals and reconciliations" },
  { key: "finance.reports", label: "Financial Reports", category: "Finance", description: "Statements, ledger and exports" },
  { key: "finance.drawer", label: "Cash Drawer", category: "Finance", description: "Open, use and close a cash drawer shift" },
  { key: "finance.settings", label: "Finance Settings", category: "Finance", description: "Activate finance, lock periods and set limits" },
];

export type PermissionMap = Partial<Record<PermissionKey, boolean>>;

const ALL_TRUE: PermissionMap = Object.fromEntries(
  PERMISSION_DEFINITIONS.map((p) => [p.key, true])
) as PermissionMap;

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, PermissionMap> = {
  SUPER_ADMIN: ALL_TRUE,
  OWNER: ALL_TRUE,
  MANAGER: {
    "orders.view": true,
    "orders.create": true,
    "orders.approve": true,
    "orders.cancel": true,
    "orders.serve": true,
    "kitchen.view": true,
    "kitchen.cook": true,
    "kitchen.ready": true,
    "kitchen.all_stations": true,
    "tables.view": true,
    "tables.manage": true,
    "tables.assign": true,
    "tables.clean": true,
    "tables.qr": true,
    "payments.view": true,
    "payments.process": true,
    "payments.discount": true,
    "payments.receipts": true,
    "revenue.view_full": true,
    "customers.view": true,
    "customers.manage": true,
    "customers.loyalty": true,
    "loyalty.manage": true,
    "marketing.manage": true,
    "campaigns.manage": true,
    "campaigns.approve": true,
    "complaints.view": true,
    "complaints.create": true,
    "complaints.manage": true,
    "complaints.approve": true,
    "reservations.view": true,
    "reservations.manage": true,
    "delivery.view": true,
    "delivery.manage": true,
    "delivery.approve": true,
    "delivery.settle": true,
    "menu.view": true,
    "menu.manage": true,
    "staff.view": true,
    "staff.manage": true,
    "attendance.view_all": true,
    "reports.view": true,
    "ai.use": true,
    "inventory.view": true,
    "inventory.costs": true,
    "inventory.wastage": true,
    "inventory.purchase": true,
    "inventory.reports": true,
    "finance.view": true,
    "finance.submit": true,
    "finance.approve": true,
    "finance.drawer": true,
  },
  KITCHEN: {
    "orders.view": true,
    "kitchen.view": true,
    "kitchen.cook": true,
    "kitchen.ready": true,
    "menu.view": true,
    "ai.use": true,
    "inventory.view": true,
    "inventory.wastage": true,
  },
  WAITER: {
    "complaints.create": true,
    "orders.view": true,
    "orders.create": true,
    "orders.approve": true,
    "orders.serve": true,
    "tables.view": true,
    "tables.clean": true,
    "payments.view": true,
    "reservations.view": true,
    "reservations.manage": true,
    "delivery.view": true,
    "delivery.manage": true,
    "menu.view": true,
    "ai.use": true,
  },
  CASHIER: {
    "complaints.create": true,
    "orders.view": true,
    "orders.create": true,
    "payments.view": true,
    "payments.process": true,
    "payments.discount": true,
    "payments.receipts": true,
    "customers.view": true,
    "customers.loyalty": true,
    "delivery.view": true,
    "delivery.manage": true,
    "delivery.settle": true,
    "ai.use": true,
    "finance.drawer": true,
  },
  RIDER: {
    "delivery.view": true,
    "delivery.rider_only": true,
    "ai.use": true,
  },
  RECEPTIONIST: {
    "complaints.create": true,
    "tables.view": true,
    "tables.assign": true,
    "reservations.view": true,
    "reservations.manage": true,
    "customers.view": true,
    "customers.manage": true,
    "ai.use": true,
  },
  CLEANING: {
    "tables.view": true,
    "tables.clean": true,
  },
  ACCOUNTANT: {
    "finance.view": true,
    "finance.submit": true,
    "finance.approve": true,
    "finance.post": true,
    "finance.reports": true,
    "finance.drawer": true,
    "delivery.settle": true,
    "inventory.view": true,
    "inventory.costs": true,
    "inventory.reports": true,
    "ai.use": true,
  },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: "Super Admin",
  OWNER: "Owner",
  MANAGER: "Manager",
  KITCHEN: "Kitchen / Chef",
  WAITER: "Waiter",
  CASHIER: "Cashier",
  RIDER: "Delivery Rider",
  RECEPTIONIST: "Receptionist",
  CLEANING: "Cleaning Staff",
  ACCOUNTANT: "Accountant",
};

export const ROLE_LANDING_ROUTES: Record<UserRole, string> = {
  SUPER_ADMIN: "/admin",
  OWNER: "/dashboard",
  MANAGER: "/dashboard/manager",
  KITCHEN: "/dashboard/kitchen",
  WAITER: "/dashboard/waiter",
  CASHIER: "/dashboard/cashier",
  RIDER: "/dashboard/rider",
  RECEPTIONIST: "/dashboard/reception",
  CLEANING: "/dashboard/cleaning",
  ACCOUNTANT: "/dashboard/finance",
};

export function getRoleLandingRoute(role: UserRole): string {
  return ROLE_LANDING_ROUTES[role] ?? "/dashboard";
}

export function resolveEffectivePermissions(
  role: UserRole,
  customRolePermissions?: PermissionMap | null,
  employeeOverrides?: PermissionMap | null
): PermissionMap {
  if (role === "OWNER" || role === "SUPER_ADMIN") {
    return { ...ALL_TRUE };
  }
  return {
    ...(DEFAULT_ROLE_PERMISSIONS[role] ?? {}),
    ...(customRolePermissions ?? {}),
    ...(employeeOverrides ?? {}),
  };
}

export function hasPermission(
  role: UserRole,
  key: PermissionKey,
  customRolePermissions?: PermissionMap | null,
  employeeOverrides?: PermissionMap | null
): boolean {
  if (role === "OWNER" || role === "SUPER_ADMIN") return true;
  const effective = resolveEffectivePermissions(
    role,
    customRolePermissions,
    employeeOverrides
  );
  return Boolean(effective[key]);
}
