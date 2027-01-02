import type { OrderStatus, TableStatus, UserRole } from "@prisma/client";
import { ANALYTICS, PAGE_KEYS, pagePermissions } from "@/lib/analytics/pages";
import type { OrgPermission } from "@/lib/organization/roles";
import { getRoleLandingRoute, type DataVisibilityScope, type PermissionKey, type PermissionMap } from "@/lib/rbac";

export interface AccessSubject {
  role: UserRole;
  permissions: PermissionMap;
  /** What this person may do across branches. */
  org?: OrgPermission[];
  branchKind?: "BRANCH" | "WAREHOUSE";
  /** First page of an organization role. */
  landing?: string;
}

export const isOwner = (role: UserRole) => role === "OWNER" || role === "SUPER_ADMIN";

/** Salaries stay hidden from people who oversee a branch without the payroll permission. */
export const seesPay = (subject: { payHidden?: boolean }) => !subject.payHidden;

/** True when the subject holds at least one of the permissions. */
export function can(subject: AccessSubject, ...keys: PermissionKey[]): boolean {
  return isOwner(subject.role) || keys.some((key) => subject.permissions[key]);
}

/** True when the subject holds at least one of the organization permissions. Being an owner of one branch is not enough. */
export const canOrg = (subject: AccessSubject, ...keys: OrgPermission[]) => keys.some((key) => subject.org?.includes(key));

type PageRule = { any: PermissionKey[] } | { roles: UserRole[] } | { org: OrgPermission[] };

const hub = (role: UserRole): PageRule => ({ roles: ["OWNER", "MANAGER", role] });

/** Who may open each dashboard page. Pages without a rule are open to all staff. */
export const PAGE_RULES: Record<string, PageRule> = {
  "/dashboard": { any: ["overview.view"] },
  "/dashboard/manager": { roles: ["OWNER", "MANAGER"] },
  "/dashboard/waiter": hub("WAITER"),
  "/dashboard/cashier": hub("CASHIER"),
  "/dashboard/rider": hub("RIDER"),
  "/dashboard/reception": hub("RECEPTIONIST"),
  "/dashboard/cleaning": hub("CLEANING"),
  "/dashboard/floor-map": { any: ["reservations.view"] },
  "/dashboard/pos": { any: ["orders.create", "payments.process", "orders.approve"] },
  "/dashboard/sync": { any: ["orders.create", "payments.process", "orders.approve"] },
  "/dashboard/orders": { any: ["orders.approve", "orders.serve", "payments.process"] },
  "/dashboard/kitchen": { any: ["kitchen.view"] },
  "/dashboard/delivery": { any: ["delivery.manage", "delivery.settle"] },
  "/dashboard/payments": { any: ["payments.process"] },
  "/dashboard/bookings": { any: ["reservations.view"] },
  "/dashboard/customers": { any: ["customers.view"] },
  "/dashboard/customers/complaints": { any: ["complaints.view", "complaints.create"] },
  "/dashboard/loyalty": { any: ["customers.view"] },
  "/dashboard/reviews": { any: ["reports.view"] },
  ...Object.fromEntries(PAGE_KEYS.map((page) => [ANALYTICS[page].path, { any: pagePermissions(page) }])),
  "/dashboard/menu": { any: ["menu.manage"] },
  "/dashboard/tables": { any: ["tables.manage", "orders.serve"] },
  "/dashboard/staff": { any: ["staff.view"] },
  "/dashboard/workforce": { roles: ["OWNER", "MANAGER", "ACCOUNTANT"] },
  "/dashboard/settings": { any: ["settings.manage"] },
  "/dashboard/marketing": { any: ["marketing.manage"] },
  "/dashboard/marketing/campaigns": { any: ["campaigns.manage", "campaigns.approve"] },
  "/dashboard/finance": { any: ["finance.view"] },
  "/dashboard/finance/transactions": { any: ["finance.reports"] },
  "/dashboard/finance/expenses": { any: ["finance.submit", "finance.approve", "finance.view"] },
  "/dashboard/finance/accounts": { any: ["finance.reports"] },
  "/dashboard/finance/drawer": { any: ["finance.drawer"] },
  "/dashboard/finance/receivable": { any: ["finance.reports"] },
  "/dashboard/finance/payable": { any: ["finance.reports"] },
  "/dashboard/finance/profit-loss": { any: ["finance.reports"] },
  "/dashboard/finance/menu-profit": { any: ["finance.reports"] },
  "/dashboard/finance/budgets": { any: ["finance.reports"] },
  "/dashboard/finance/reports": { any: ["finance.reports"] },
  "/dashboard/finance/ledger": { any: ["finance.reports"] },
  "/dashboard/finance/settings": { any: ["finance.settings"] },
  "/dashboard/inventory": { any: ["inventory.view"] },
  "/dashboard/inventory/ingredients": { any: ["inventory.view"] },
  "/dashboard/inventory/categories": { any: ["inventory.view"] },
  "/dashboard/inventory/recipes": { any: ["inventory.view"] },
  "/dashboard/inventory/movements": { any: ["inventory.view"] },
  "/dashboard/inventory/suppliers": { any: ["inventory.suppliers"] },
  "/dashboard/inventory/purchases": { any: ["inventory.purchase"] },
  "/dashboard/inventory/adjustments": { any: ["inventory.stock"] },
  "/dashboard/inventory/expiry": { any: ["inventory.view"] },
  "/dashboard/inventory/wastage": { any: ["inventory.wastage"] },
  "/dashboard/inventory/stocktaking": { any: ["inventory.stock"] },
  "/dashboard/inventory/reports": { any: ["inventory.reports"] },
  "/dashboard/inventory/settings": { any: ["settings.manage"] },
  "/dashboard/organization": { org: ["org.view"] },
  "/dashboard/organization/branches": { org: ["org.branches", "org.staff", "org.settings", "org.audit"] },
  "/dashboard/organization/staff": { org: ["org.staff"] },
  "/dashboard/organization/settings": { org: ["org.settings"] },
  "/dashboard/organization/menu": { org: ["org.menu", "org.pricing"] },
  "/dashboard/organization/history": { org: ["org.audit"] },
  "/dashboard/organization/warehouse": { org: ["org.stock"] },
  "/dashboard/organization/purchases": { org: ["purchases.request", "purchases.approve"] },
  "/dashboard/organization/transfers": { org: ["transfers.request", "transfers.approve", "transfers.dispatch", "transfers.receive", "org.stock"] },
  "/dashboard/organization/funds": { org: ["funds.request", "funds.approve", "org.profit"] },
  "/dashboard/organization/comparison": { org: ["org.revenue"] },
  "/dashboard/organization/finance": { org: ["org.profit"] },
  "/dashboard/organization/customers": { org: ["org.customers"] },
  "/dashboard/organization/campaigns": { org: ["org.campaigns"] },
  "/dashboard/organization/health": { org: ["org.health"] },
  "/dashboard/organization/backup": { org: ["org.backup"] },
};

/** Pages about guests and sales, which a warehouse does not have. */
const SALES_PAGES = [
  "/dashboard", "/dashboard/pos", "/dashboard/orders", "/dashboard/sync", "/dashboard/manager", "/dashboard/waiter", "/dashboard/cashier", "/dashboard/rider", "/dashboard/reception", "/dashboard/cleaning",
  "/dashboard/floor-map", "/dashboard/kitchen", "/dashboard/delivery", "/dashboard/payments", "/dashboard/bookings", "/dashboard/menu", "/dashboard/tables", "/dashboard/customers", "/dashboard/reviews",
  "/dashboard/loyalty", "/dashboard/marketing", "/dashboard/analytics",
];
const path = (href: string) => href.split("?")[0];

/** A page's own rule, or its closest parent's. "/dashboard" is a page, not the parent of all. */
function ruleFor(href: string): PageRule | undefined {
  let path = href.split(/[?#]/)[0];
  while (path.startsWith("/dashboard/")) {
    if (PAGE_RULES[path]) return PAGE_RULES[path];
    path = path.slice(0, path.lastIndexOf("/"));
  }
  return path === href.split(/[?#]/)[0] ? PAGE_RULES[path] : undefined;
}

export function canVisit(subject: AccessSubject, href: string): boolean {
  if (subject.branchKind === "WAREHOUSE" && SALES_PAGES.some((page) => path(href) === page || (page !== "/dashboard" && path(href).startsWith(`${page}/`)))) return false;
  const rule = ruleFor(href);
  if (!rule) return true;
  if ("org" in rule) return canOrg(subject, ...rule.org);
  return "roles" in rule ? rule.roles.includes(subject.role) : can(subject, ...rule.any);
}

/** Where somebody starts. Organization roles have their own first page. */
export const landingOf = (subject: Pick<AccessSubject, "role" | "landing">) => subject.landing ?? getRoleLandingRoute(subject.role);

const ORDER_STATUS_PERMISSIONS: Record<OrderStatus, PermissionKey[]> = {
  PENDING_APPROVAL: ["orders.approve"],
  APPROVED: ["orders.approve"],
  PREPARING: ["kitchen.cook"],
  READY: ["kitchen.ready"],
  SERVED: ["orders.serve"],
  COMPLETED: ["orders.serve", "payments.process"],
  CANCELLED: ["orders.cancel"],
};

export const canSetOrderStatus = (subject: AccessSubject, next: OrderStatus) =>
  can(subject, ...ORDER_STATUS_PERMISSIONS[next]);

export function canSetTableStatus(
  subject: AccessSubject,
  from: TableStatus,
  to: TableStatus
): boolean {
  if (can(subject, "tables.manage", "orders.serve", "reservations.manage")) return true;
  return can(subject, "tables.clean") && from === "NEEDS_CLEANING" && to === "AVAILABLE";
}

const PRIVILEGED_ROLES: UserRole[] = ["SUPER_ADMIN", "OWNER", "MANAGER", "ACCOUNTANT"];

/** Only owners may manage owners and managers, or hand out those roles. */
export function canManageStaff(actor: UserRole, ...roles: (UserRole | undefined)[]): boolean {
  return isOwner(actor) || !roles.some((role) => role && PRIVILEGED_ROLES.includes(role));
}

const DEFAULT_SCOPES: Partial<Record<UserRole, DataVisibilityScope>> = {
  WAITER: "ASSIGNED_TABLES",
  KITCHEN: "ASSIGNED_STATION",
  RIDER: "ASSIGNED_DELIVERIES",
};

export const defaultScope = (role: UserRole): DataVisibilityScope =>
  DEFAULT_SCOPES[role] ?? "ENTIRE_RESTAURANT";
