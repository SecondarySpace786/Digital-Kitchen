import type { UserRole } from "@prisma/client";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_DEFINITIONS, resolveEffectivePermissions, type PermissionKey, type PermissionMap } from "@/lib/rbac";

/** What somebody may do across branches. Work inside one branch still follows the branch permissions in lib/rbac.ts. */
export const ORG_PERMISSIONS = {
  "org.view": "See the head office overview",
  "org.revenue": "See branch revenue",
  "org.profit": "See profit, expenses and balances",
  "org.branches": "Add and manage branches",
  "org.settings": "Change shared settings",
  "org.staff": "Assign and move staff",
  "org.payroll": "See salaries",
  "org.menu": "Publish the menu to branches",
  "org.pricing": "Change prices in branches",
  "org.stock": "See stock in every branch",
  "org.customers": "See customers of all branches",
  "org.campaigns": "Run campaigns for several branches",
  "org.health": "See connection and Local Hub status",
  "org.audit": "See head office history",
  "org.backup": "Back up the organization",
  "transfers.request": "Ask for stock",
  "transfers.approve": "Approve stock transfers",
  "transfers.dispatch": "Send stock",
  "transfers.receive": "Receive stock",
  "purchases.request": "Ask head office to buy",
  "purchases.approve": "Approve and combine purchases",
  "funds.request": "Ask for or offer money between branches",
  "funds.approve": "Approve money between branches",
} as const;

export type OrgPermission = keyof typeof ORG_PERMISSIONS;
export const ORG_PERMISSION_KEYS = Object.keys(ORG_PERMISSIONS) as OrgPermission[];

export interface OrgRole {
  label: string;
  description: string;
  /** Which existing kind of employee this person is inside a branch. */
  base: UserRole;
  /** Branch permissions, replacing the defaults of the base role. Left out when the defaults fit. */
  branch?: PermissionKey[];
  org: OrgPermission[];
  landing: string;
  /** May look at everything and change nothing. */
  readOnly?: boolean;
  /** Works on the floor, so the person can be given tables, stations and tasks. */
  floor?: boolean;
  /** The strongest role counts when somebody holds several for one branch. */
  rank: number;
}

const TRANSFERS: OrgPermission[] = ["transfers.request", "transfers.approve", "transfers.dispatch", "transfers.receive"];
const INVENTORY = PERMISSION_DEFINITIONS.filter((p) => p.category === "Inventory").map((p) => p.key);
const ALL = PERMISSION_DEFINITIONS.map((p) => p.key);
const WRITES: PermissionKey[] = ["backup.manage", "staff.permissions"];

export const ORG_ROLES = {
  ORGANIZATION_OWNER: {
    label: "Organization Owner", description: "Everything, in every branch", base: "OWNER", org: ORG_PERMISSION_KEYS, landing: "/dashboard", rank: 100,
  },
  HEAD_OFFICE_ADMIN: {
    label: "Head Office Administrator", description: "Runs all branches, without owner-only actions such as restoring backups", base: "MANAGER",
    branch: ALL.filter((key) => !WRITES.includes(key)), org: ORG_PERMISSION_KEYS.filter((p) => p !== "org.backup"), landing: "/dashboard/organization", rank: 90,
  },
  REGIONAL_MANAGER: {
    label: "Regional Manager", description: "Manages the branches of a region", base: "MANAGER",
    branch: [...(Object.keys(DEFAULT_ROLE_PERMISSIONS.MANAGER) as PermissionKey[]), "overview.view", "finance.reports", "inventory.stock", "inventory.approve"],
    org: ["org.view", "org.revenue", "org.profit", "org.staff", "org.stock", "org.customers", "org.health", ...TRANSFERS, "purchases.request", "purchases.approve", "funds.request"],
    landing: "/dashboard/organization", rank: 80,
  },
  BRANCH_MANAGER: {
    label: "Branch Manager", description: "Runs one branch", base: "MANAGER",
    branch: [...(Object.keys(DEFAULT_ROLE_PERMISSIONS.MANAGER) as PermissionKey[]), "overview.view", "inventory.stock", "inventory.approve"],
    org: [...TRANSFERS, "purchases.request", "funds.request"], landing: "/dashboard/manager", floor: true, rank: 70,
  },
  ACCOUNTANT: {
    label: "Accountant", description: "Books, expenses and payroll", base: "ACCOUNTANT",
    org: ["org.view", "org.revenue", "org.profit", "org.payroll", "funds.request", "funds.approve"], landing: "/dashboard/finance", rank: 60,
  },
  INVENTORY_MANAGER: {
    label: "Inventory Manager", description: "Stock, purchases and transfers", base: "RECEPTIONIST", branch: INVENTORY,
    org: ["org.stock", ...TRANSFERS, "purchases.request", "purchases.approve"], landing: "/dashboard/inventory", rank: 55,
  },
  WAREHOUSE_MANAGER: {
    label: "Warehouse Manager", description: "Runs a warehouse", base: "RECEPTIONIST", branch: INVENTORY,
    org: ["org.stock", ...TRANSFERS, "purchases.request", "purchases.approve"], landing: "/dashboard/inventory", rank: 54,
  },
  DELIVERY_MANAGER: {
    label: "Delivery Manager", description: "Deliveries, riders and zones", base: "RECEPTIONIST",
    branch: ["delivery.view", "delivery.manage", "delivery.approve", "delivery.settle", "orders.view", "customers.view", "complaints.create", "ai.use"],
    org: [], landing: "/dashboard/delivery", floor: true, rank: 50,
  },
  MARKETING_MANAGER: {
    label: "Marketing Manager", description: "Campaigns and the Marketing Studio", base: "RECEPTIONIST",
    branch: ["marketing.manage", "campaigns.manage", "customers.view", "menu.view", "ai.use"], org: ["org.campaigns"], landing: "/dashboard/marketing", rank: 45,
  },
  AUDITOR: {
    label: "Auditor", description: "Sees records and reports, and changes nothing", base: "ACCOUNTANT",
    branch: ["overview.view", "orders.view", "payments.view", "revenue.view_full", "reports.view", "customers.view", "complaints.view", "attendance.view_all", "staff.view",
      "inventory.view", "inventory.costs", "inventory.reports", "finance.view", "finance.reports", "delivery.view", "menu.view"],
    org: ["org.view", "org.revenue", "org.profit", "org.payroll", "org.stock", "org.audit", "org.health"], landing: "/dashboard/organization", readOnly: true, rank: 40,
  },
  CASHIER: { label: "Cashier", description: "Till and payments", base: "CASHIER", org: [], landing: "/dashboard/cashier", floor: true, rank: 30 },
  RECEPTIONIST: { label: "Receptionist", description: "Bookings and guests", base: "RECEPTIONIST", org: [], landing: "/dashboard/reception", floor: true, rank: 29 },
  WAITER: { label: "Waiter", description: "Tables and orders", base: "WAITER", org: [], landing: "/dashboard/waiter", floor: true, rank: 28 },
  KITCHEN: { label: "Kitchen Staff", description: "Kitchen tickets", base: "KITCHEN", org: [], landing: "/dashboard/kitchen", floor: true, rank: 27 },
  DELIVERY_RIDER: { label: "Delivery Rider", description: "Own deliveries", base: "RIDER", org: [], landing: "/dashboard/rider", floor: true, rank: 20 },
} as const satisfies Record<string, OrgRole>;

export type OrgRoleKey = keyof typeof ORG_ROLES;
export const ORG_ROLE_KEYS = Object.keys(ORG_ROLES) as OrgRoleKey[];
export const isOrgRole = (key: string): key is OrgRoleKey => key in ORG_ROLES;
export const orgRole = (key: string): OrgRole | null => (isOrgRole(key) ? ORG_ROLES[key] : null);

/** How a job in the home branch compares with the roles above. */
export const HOME_RANK: Record<UserRole, number> = {
  SUPER_ADMIN: 100, OWNER: 100, MANAGER: 70, ACCOUNTANT: 60, CASHIER: 30, RECEPTIONIST: 29, WAITER: 28, KITCHEN: 27, RIDER: 20, CLEANING: 10,
};

/** Roles that reach every branch they are given, and are only handed out by an owner. */
export const SENIOR_ROLES: OrgRoleKey[] = ["ORGANIZATION_OWNER", "HEAD_OFFICE_ADMIN", "REGIONAL_MANAGER", "ACCOUNTANT", "AUDITOR"];

export function branchPermissions(role: OrgRole): PermissionMap {
  if (role.base === "OWNER" || !role.branch) return resolveEffectivePermissions(role.base);
  return Object.fromEntries(role.branch.map((key) => [key, true]));
}

/** Organization permissions of a role after the changes made for one person. */
export function orgPermissions(role: OrgRole, changes: unknown): OrgPermission[] {
  const map = (changes && typeof changes === "object" ? changes : {}) as Partial<Record<OrgPermission, boolean>>;
  return ORG_PERMISSION_KEYS.filter((key) => map[key] ?? role.org.includes(key));
}

/** Branch staff without a head office role still ask for stock, receive it and request purchases for their own branch. */
export function derivedOrgPermissions(holds: (key: PermissionKey) => boolean): OrgPermission[] {
  const result = new Set<OrgPermission>();
  if (holds("inventory.stock")) ["transfers.request", "transfers.receive", "transfers.dispatch"].forEach((p) => result.add(p as OrgPermission));
  if (holds("inventory.approve")) result.add("transfers.approve");
  if (holds("inventory.purchase")) ["transfers.request", "purchases.request"].forEach((p) => result.add(p as OrgPermission));
  if (holds("finance.post")) result.add("funds.request");
  return [...result];
}
