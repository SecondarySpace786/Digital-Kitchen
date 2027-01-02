import type { UserRole } from "@prisma/client";
import { can, canVisit, isOwner, type AccessSubject } from "@/lib/access";
import { ANALYTICS, hrefOf, PAGE_KEYS, tabsFor, type PageKey } from "@/lib/analytics/pages";
import { trailOf, topLevelItems, type MatchableNavItem } from "@/lib/nav-match";
import type { PermissionKey } from "@/lib/rbac";

/**
 * Every destination of the dashboard: sidebar links, page tabs and settings
 * categories. The sidebar, header, search, favourites and loader all read this list.
 */

export const NAV_SECTION_LABELS = {
  quick: "Quick Access",
  service: "Service & Operations",
  menu: "Menu & Restaurant",
  customers: "Customers & CRM",
  inventory: "Inventory & Suppliers",
  finance: "Finance & Accounting",
  workforce: "Team & Workforce",
  marketing: "Marketing",
  reports: "Reports & Analytics",
  organization: "Head Office",
  settings: "Settings",
  help: "Help & Support",
  platform: "Platform",
} as const;

export type NavSection = keyof typeof NAV_SECTION_LABELS;

/** Groups in the scrolling part of the sidebar. "help" is a group too, but sits at the bottom. */
export const MAIN_GROUPS: NavSection[] = [
  "organization", "service", "menu", "customers", "inventory", "finance", "workforce", "marketing", "reports",
];

export const isAccordionGroup = (section: NavSection) => section === "help" || MAIN_GROUPS.includes(section);

export const SETTINGS_HREF = "/dashboard/settings";
export const settingsHref = (section: string) => `${SETTINGS_HREF}?section=${section}`;

export interface NavEntry extends MatchableNavItem {
  section: NavSection;
  /** Name of the icon in components/layout/nav-icons.ts. */
  icon: string;
  /** Name on the page's own tab bar, when it differs from the sidebar label. */
  tab?: string;
  /** The page draws its own tabs, so the shared tab bar stays away. */
  ownTabs?: boolean;
  /** Listed only in this role's menu. */
  home?: UserRole;
  roles?: UserRole[];
  /** Page whose access rule applies, when it is not this one's own path. */
  rule?: string;
  /** A tab with its own rule, narrower than its page. */
  any?: PermissionKey[];
  /** Left out for people who can open this other page, where the same screen lives. */
  unless?: string;
  /** Animation of the icon on the page loader; see app/motion.css. */
  loader?: string;
  /** Extra words that help search find the page. */
  keywords?: string;
}

const OWNERS_AND_MANAGERS: UserRole[] = ["OWNER", "MANAGER"];
const INVENTORY = "/dashboard/inventory";
const FINANCE = "/dashboard/finance";
const WORKFORCE = "/dashboard/workforce";
const MARKETING = "/dashboard/marketing";
const STAFF = "/dashboard/staff";
const OFFICE = "/dashboard/organization";
const BRANCHES = `${OFFICE}/branches`;

const HEAD_OFFICE: NavEntry[] = [
  { label: "Organization Overview", href: OFFICE, section: "organization", icon: "building", loader: "sequence", keywords: "head office all branches consolidated revenue dashboard", tab: "Overview" },
  { label: "Consolidated Finance", href: `${OFFICE}/finance`, parent: OFFICE, section: "organization", icon: "wallet", keywords: "profit loss balance sheet cash flow all branches", tab: "Finance" },
  { label: "Customers of All Branches", href: `${OFFICE}/customers`, parent: OFFICE, section: "organization", icon: "customer", keywords: "crm loyalty points complaints organization", tab: "Customers" },
  { label: "Branch Campaigns", href: `${OFFICE}/campaigns`, parent: OFFICE, section: "organization", icon: "sparkles", keywords: "marketing several branches", tab: "Campaigns" },
  { label: "Branches", href: BRANCHES, section: "organization", icon: "globe", loader: "sequence", keywords: "add open close archive branch warehouse location" },
  { label: "Branch Staff", href: `${OFFICE}/staff`, parent: BRANCHES, section: "organization", icon: "users", keywords: "assign transfer regional manager auditor roles", tab: "Staff" },
  { label: "Shared Menu", href: `${OFFICE}/menu`, parent: BRANCHES, section: "organization", icon: "utensils", keywords: "publish menu prices branches percentage" },
  { label: "Shared Settings", href: `${OFFICE}/settings`, parent: BRANCHES, section: "organization", icon: "sliders", keywords: "inherit lock override organization rules", tab: "Settings" },
  { label: "Head Office History", href: `${OFFICE}/history`, parent: BRANCHES, section: "organization", icon: "checklist", keywords: "audit log changes", tab: "History" },
  { label: "Organization Backup", href: `${OFFICE}/backup`, parent: BRANCHES, section: "organization", icon: "archive", keywords: "backup restore all branches", tab: "Backup" },
  { label: "Central Warehouse", href: `${OFFICE}/warehouse`, section: "organization", icon: "warehouse", loader: "unfold", keywords: "stock all branches expiry dead stock valuation", tab: "Stock" },
  { label: "Purchase Requests", href: `${OFFICE}/purchases`, parent: `${OFFICE}/warehouse`, section: "organization", icon: "clipboardCheck", keywords: "central purchasing combined order suppliers" },
  { label: "Stock Transfers", href: `${OFFICE}/transfers`, section: "organization", icon: "truck", loader: "drive", keywords: "send receive goods branches dispatch", tab: "Stock" },
  { label: "Money Transfers", href: `${OFFICE}/funds`, parent: `${OFFICE}/transfers`, section: "organization", icon: "arrows", keywords: "funds between branches cash", tab: "Money" },
  { label: "Branch Comparison", href: `${OFFICE}/comparison`, section: "organization", icon: "chart", loader: "breathe", keywords: "ranking best branch year over year" },
  { label: "Branch Health", href: `${OFFICE}/health`, section: "organization", icon: "wifi", loader: "pulse", keywords: "offline online local hub connection alerts" },
];

const SERVICE: NavEntry[] = [
  { label: "Overview", href: "/dashboard", section: "quick", icon: "dashboard", loader: "sequence", keywords: "home dashboard today revenue" },
  { label: "Point of Sale", href: "/dashboard/pos", section: "quick", icon: "bag", loader: "pulse", keywords: "pos billing counter checkout terminal receipt" },
  { label: "Orders", href: "/dashboard/orders", section: "quick", icon: "clipboard", loader: "draw", keywords: "live orders tickets queue approve" },
  { label: "Sync Center", href: "/dashboard/sync", parent: "/dashboard/orders", section: "quick", icon: "sync", loader: "spin", keywords: "offline connection waiting sales conflicts install app update device" },
  { label: "Manager Hub", href: "/dashboard/manager", section: "quick", icon: "briefcase", loader: "breathe", keywords: "operations manager dashboard", home: "MANAGER" },
  { label: "Waiter Hub", href: "/dashboard/waiter", section: "quick", icon: "bell", loader: "swing", keywords: "tables calls serve waiter", home: "WAITER" },
  { label: "Cashier Counter", href: "/dashboard/cashier", section: "quick", icon: "card", loader: "pulse", keywords: "billing cashier shift counter", home: "CASHIER" },
  { label: "Rider Console", href: "/dashboard/rider", section: "quick", icon: "bike", loader: "drive", keywords: "delivery rider assigned", home: "RIDER" },
  { label: "Reception Desk", href: "/dashboard/reception", section: "quick", icon: "calendar", loader: "sequence", keywords: "receptionist check-in waitlist booking", home: "RECEPTIONIST" },
  { label: "Cleaning Queue", href: "/dashboard/cleaning", section: "quick", icon: "sparkles", loader: "breathe", keywords: "cleaning staff tables", home: "CLEANING" },

  { label: "Live Floor Map", href: "/dashboard/floor-map", section: "service", icon: "map", loader: "unfold", keywords: "tables layout occupancy" },
  { label: "Kitchen Display", href: "/dashboard/kitchen", section: "service", icon: "chef", loader: "steam", keywords: "kds tickets prep cooking", ownTabs: true },
  { label: "Delivery", href: "/dashboard/delivery", section: "service", icon: "truck", loader: "drive", keywords: "riders dispatch live map zones settlements delivery orders history analytics cash on delivery tracking", ownTabs: true },
  { label: "Payments", href: "/dashboard/payments", section: "service", icon: "card", loader: "pulse", keywords: "receipts bills cash split" },
  { label: "Bookings & Waitlist", href: "/dashboard/bookings", section: "service", icon: "calendar", loader: "sequence", keywords: "reservations queue" },

  { label: "Menu & Combos", href: "/dashboard/menu", section: "menu", icon: "utensils", loader: "draw", keywords: "dishes items", ownTabs: true, tab: "Dishes" },
  { label: "Menu Categories", href: "/dashboard/menu?tab=categories", parent: "/dashboard/menu", section: "menu", icon: "utensils", keywords: "menu sections" },
  { label: "Combo Deals", href: "/dashboard/menu?tab=combos", parent: "/dashboard/menu", section: "menu", icon: "bag", keywords: "bundles offers" },
  { label: "Tables & QR", href: "/dashboard/tables", section: "menu", icon: "qr", loader: "scan", keywords: "qr codes print" },
  { label: "Kitchen Stations", href: "/dashboard/kitchen?tab=stations", section: "menu", icon: "layers", loader: "steam", keywords: "grill bar routing setup", roles: OWNERS_AND_MANAGERS },

  { label: "Customers", href: "/dashboard/customers", section: "customers", icon: "customer", loader: "sequence", keywords: "crm guests visits customer analytics" },
  { label: "Guest Reviews", href: "/dashboard/reviews", section: "customers", icon: "review", loader: "twinkle", keywords: "ratings feedback" },
  { label: "Complaints", href: "/dashboard/customers/complaints", section: "customers", icon: "clipboard", loader: "pulse", keywords: "complaints recovery follow-up returning guest" },
  { label: "Loyalty & Rewards", href: "/dashboard/loyalty", section: "customers", icon: "gift", loader: "sequence", keywords: "points rewards membership levels coupons stamp cards referrals happy hour members", ownTabs: true },
];

const STOCK: NavEntry[] = [
  { label: "Inventory Overview", href: INVENTORY, section: "inventory", icon: "package", loader: "pulse", keywords: "stock inventory dashboard" },
  { label: "Ingredients", href: `${INVENTORY}/ingredients`, section: "inventory", icon: "boxes", loader: "sequence", keywords: "stock levels low" },
  { label: "Categories & Storage", href: `${INVENTORY}/categories`, parent: `${INVENTORY}/ingredients`, section: "inventory", icon: "warehouse", loader: "unfold", keywords: "storage locations ingredients" },
  { label: "Recipes & Costing", href: `${INVENTORY}/recipes`, section: "inventory", icon: "pot", loader: "steam", keywords: "recipe ingredients dish cost", tab: "Recipes" },
  { label: "Food Costing", href: `${INVENTORY}/reports?type=recipes`, parent: `${INVENTORY}/recipes`, section: "inventory", icon: "chart", loader: "steam", keywords: "recipe cost gross profit margin" },
  { label: "Stock Management", href: `${INVENTORY}/movements`, section: "inventory", icon: "arrows", loader: "swing", keywords: "stock movements history", tab: "Stock Movements" },
  { label: "Stock Adjustments", href: `${INVENTORY}/adjustments`, parent: `${INVENTORY}/movements`, section: "inventory", icon: "sliders", loader: "sequence", keywords: "corrections approve" },
  { label: "Stocktaking", href: `${INVENTORY}/stocktaking`, parent: `${INVENTORY}/movements`, section: "inventory", icon: "checklist", loader: "draw", keywords: "stock count physical" },
  { label: "Suppliers & Purchases", href: `${INVENTORY}/suppliers`, section: "inventory", icon: "factory", loader: "drive", keywords: "supplier vendors", tab: "Suppliers" },
  { label: "Purchase Orders", href: `${INVENTORY}/purchases`, parent: `${INVENTORY}/suppliers`, section: "inventory", icon: "clipboardCheck", loader: "draw", keywords: "po supplier orders receive" },
  { label: "Waste & Expiry", href: `${INVENTORY}/wastage`, section: "inventory", icon: "recycle", loader: "spin", keywords: "food wastage spoiled", tab: "Food Wastage" },
  { label: "Expiry Management", href: `${INVENTORY}/expiry`, parent: `${INVENTORY}/wastage`, section: "inventory", icon: "alarm", loader: "rewind", keywords: "expired expiring stock batches" },
  { label: "Inventory Reports", href: `${INVENTORY}/reports`, parent: `${INVENTORY}/movements`, section: "inventory", icon: "package", loader: "unfold", keywords: "stock valuation consumption report", tab: "Reports" },
];

const MONEY: NavEntry[] = [
  { label: "Financial Overview", href: FINANCE, section: "finance", icon: "wallet", loader: "sequence", keywords: "finance money profit sales accounting" },
  { label: "Expenses", href: `${FINANCE}/expenses`, section: "finance", icon: "receipt", loader: "sequence", keywords: "expense bills rent salary approvals" },
  { label: "Cash & Banking", href: `${FINANCE}/accounts`, section: "finance", icon: "bank", loader: "sequence", keywords: "bank accounts wallet", tab: "Cash & Bank" },
  { label: "Transactions", href: `${FINANCE}/transactions`, parent: `${FINANCE}/accounts`, section: "finance", icon: "arrows", loader: "sequence", keywords: "transfers money in out" },
  { label: "Cash Drawer", href: `${FINANCE}/drawer`, parent: `${FINANCE}/accounts`, section: "finance", icon: "drawer", loader: "sequence", keywords: "till float count shift" },
  { label: "Money Owed", href: `${FINANCE}/receivable`, section: "finance", icon: "coins", loader: "sequence", keywords: "receivable outstanding customers owe", tab: "Receivable" },
  { label: "Payable", href: `${FINANCE}/payable`, parent: `${FINANCE}/receivable`, section: "finance", icon: "coins", loader: "sequence", keywords: "money owed supplier bills outstanding" },
  { label: "Financial Settings", href: `${FINANCE}/settings`, unless: SETTINGS_HREF, section: "finance", icon: "sliders", loader: "sequence", keywords: "finance settings lock period" },
];

const PEOPLE: NavEntry[] = [
  { label: "Workforce Overview", href: WORKFORCE, section: "workforce", icon: "users", loader: "sequence", keywords: "hr employees workforce dashboard" },
  { label: "Team & Roles", href: STAFF, section: "workforce", icon: "shield", loader: "sequence", keywords: "employee staff accounts", tab: "Employees", ownTabs: true },
  { label: "Live Team", href: `${STAFF}?tab=live`, parent: STAFF, section: "workforce", icon: "users", keywords: "employee on duty now" },
  { label: "Assignments", href: `${STAFF}?tab=assignments`, parent: STAFF, section: "workforce", icon: "clipboard", keywords: "employee tables stations zones" },
  { label: "Roles & Permissions", href: `${STAFF}?tab=roles`, parent: STAFF, section: "workforce", icon: "shield", keywords: "access custom role security", roles: ["OWNER"] },
  { label: "Preview as Role", href: `${STAFF}?tab=preview`, parent: STAFF, section: "workforce", icon: "shield", keywords: "view as employee", roles: ["OWNER"] },
  { label: "Shifts & Attendance", href: `${STAFF}?tab=shifts`, parent: STAFF, unless: WORKFORCE, section: "workforce", icon: "alarm", keywords: "clock in out" },
  { label: "Staff Activity", href: `${STAFF}?tab=activity`, parent: STAFF, section: "workforce", icon: "checklist", keywords: "audit log employee history", tab: "Activity" },
  { label: "Attendance & Shifts", href: `${WORKFORCE}/attendance`, section: "workforce", icon: "alarm", loader: "pulse", keywords: "clock in clock out", tab: "Attendance" },
  { label: "Duty Schedule", href: `${WORKFORCE}/schedule`, parent: `${WORKFORCE}/attendance`, section: "workforce", icon: "calendar", loader: "unfold", keywords: "roster shift calendar" },
  { label: "Shift History", href: `${WORKFORCE}/shifts`, parent: `${WORKFORCE}/attendance`, section: "workforce", icon: "alarm", loader: "rewind", keywords: "attendance hours past shifts" },
  { label: "Payroll", href: `${WORKFORCE}/payroll`, section: "workforce", icon: "wallet", loader: "draw", keywords: "salary salaries payslip overtime deductions" },
  { label: "Leave Management", href: `${WORKFORCE}/leave`, section: "workforce", icon: "leave", loader: "breathe", keywords: "time off absence holiday" },
  { label: "Tasks & Announcements", href: `${WORKFORCE}/tasks`, section: "workforce", icon: "checklist", loader: "sequence", keywords: "checklist to do", tab: "Tasks" },
  { label: "Announcements", href: `${WORKFORCE}/announcements`, parent: `${WORKFORCE}/tasks`, section: "workforce", icon: "review", loader: "pulse", keywords: "team notices" },
  { label: "HR Documents", href: `${WORKFORCE}/documents`, section: "workforce", icon: "clipboardCheck", loader: "unfold", keywords: "cv resume contracts certificates employee" },
];

const PROMOTION: NavEntry[] = [
  { label: "Marketing Studio", href: MARKETING, section: "marketing", icon: "sparkles", loader: "pulse", keywords: "ai post poster social media instagram gemini", tab: "Create Post" },
  { label: "My Designs", href: `${MARKETING}/designs`, parent: MARKETING, section: "marketing", icon: "boxes", loader: "sequence", keywords: "saved posters drafts" },
  { label: "Templates", href: `${MARKETING}/templates`, parent: MARKETING, section: "marketing", icon: "checklist", loader: "unfold", keywords: "poster templates styles" },
  { label: "Campaigns", href: `${MARKETING}/campaigns`, section: "marketing", icon: "chart", loader: "breathe", keywords: "promotions offers automations customer segments email whatsapp message templates scheduled", ownTabs: true },
  { label: "Brand Kit", href: `${MARKETING}/brand-kit`, section: "marketing", icon: "sliders", loader: "pulse", keywords: "logo colors fonts brand" },
  { label: "Marketing Settings", href: `${MARKETING}/settings`, unless: SETTINGS_HREF, section: "marketing", icon: "cog", loader: "spin", keywords: "ai gemini provider" },
  { label: "AI Usage", href: `${MARKETING}/usage`, unless: SETTINGS_HREF, section: "marketing", icon: "columns", loader: "draw", keywords: "gemini tokens cost marketing analytics" },
];

const PAGE_LOOK: Record<PageKey, Pick<NavEntry, "icon" | "loader" | "keywords">> = {
  overview: { icon: "chart", loader: "sequence", keywords: "business intelligence bi executive dashboard kpi reports" },
  sales: { icon: "receipt", loader: "draw", keywords: "sales reports revenue channels" },
  profit: { icon: "columns", loader: "sequence", keywords: "pnl income margin" },
  menu: { icon: "utensils", loader: "steam", keywords: "dish margin best sellers" },
  operations: { icon: "package", loader: "unfold", keywords: "stock kitchen staff delivery tables reports" },
  customers: { icon: "customer", loader: "sequence", keywords: "customer analytics marketing results" },
  reports: { icon: "clipboardCheck", loader: "unfold", keywords: "export schedule excel pdf report" },
};
const TAB_KEYWORDS: Record<string, string> = {
  "overview.health": "score", "overview.insights": "alerts anomalies unusual", "overview.targets": "goals", "overview.forecast": "prediction kitchen preparation planner", "sales.peak": "heatmap busy hours", "sales.zreport": "end of day closing", "profit.simulator": "what if", "menu.engineering": "stars dogs plowhorses puzzles", "menu.simulator": "what if ingredient price",
};

/** One sidebar link per analytics page. Its tabs are listed below it for search, favourites and breadcrumbs. */
const REPORTS: NavEntry[] = PAGE_KEYS.flatMap((page) => {
  const root: NavEntry = { label: ANALYTICS[page].label, href: ANALYTICS[page].path, section: "reports", ownTabs: true, ...PAGE_LOOK[page] };
  return [root, ...tabsFor(page).slice(1).map(([key, tab]): NavEntry => ({ label: tab.label, href: hrefOf(page, key), parent: root.href, section: "reports", icon: root.icon, any: tab.any, keywords: TAB_KEYWORDS[`${page}.${key}`] }))];
}).concat({ label: "Today's Z-Report", href: "/dashboard?view=z-report", parent: ANALYTICS.sales.path, section: "reports", icon: "receipt", loader: "draw", keywords: "daily closing end of day report till" });

const STATEMENTS = `${FINANCE}/profit-loss`;
const statement = (label: string, href: string, tab: string, keywords: string, icon = "chart"): NavEntry => ({ label, href, parent: STATEMENTS, section: "finance", icon, tab, keywords });
const financeReport = (report: string) => `${FINANCE}/reports?report=${report}`;
/** The books: official statements and the reports made from the ledger. */
const BOOKS: NavEntry[] = [
  { label: "Financial Statements", href: STATEMENTS, section: "finance", icon: "columns", loader: "sequence", keywords: "pnl income statement balance sheet report profit loss", tab: "Statements" },
  statement("Menu Profitability", `${FINANCE}/menu-profit`, "Menu Profit", "dish margin report", "utensils"),
  statement("Budgets", `${FINANCE}/budgets`, "Budgets", "budget performance", "coins"),
  statement("Ledger", `${FINANCE}/ledger`, "Ledger", "general ledger journal", "receipt"),
  statement("Daily Sales Report", financeReport("daily_sales"), "Daily Sales", "daily revenue report"),
  statement("Weekly Sales Report", financeReport("weekly_sales"), "Weekly Sales", "sales report"),
  statement("Monthly Sales Report", financeReport("monthly_sales"), "Monthly Sales", "sales report"),
  statement("Annual Sales Report", financeReport("annual"), "Annual Sales", "yearly sales report"),
  statement("Workforce Cost Report", financeReport("salary"), "Workforce", "salary cost payroll report", "users"),
  statement("All Financial Reports", `${FINANCE}/reports`, "All Reports", "tax cash flow trial balance discounts refunds report"),
];

const inSettings = (label: string, section: string, icon: string, keywords: string, extra: Partial<NavEntry> = {}): NavEntry => ({
  label, href: settingsHref(section), parent: SETTINGS_HREF, section: "settings", icon, keywords, ...extra,
});

const CONFIGURATION: NavEntry[] = [
  { label: "Settings", href: SETTINGS_HREF, section: "settings", icon: "cog", loader: "spin", keywords: "workspace preferences", ownTabs: true },
  inSettings("General & Restaurant Profile", "general", "building", "restaurant name logo address hours wifi theme appearance motion plan subscription"),
  inSettings("Orders & Service", "orders", "clipboard", "booking rules waitlist table sessions qr waiting alerts public reviews"),
  inSettings("Delivery", "delivery", "truck", "delivery fee hours map pickup riders gps cash on delivery code proof scheduled", { rule: "/dashboard/delivery" }),
  inSettings("Customer Experience", "experience", "heart", "guest ordering group split language allergy games complaints service recovery returning customer escalation compensation"),
  inSettings("Loyalty & Rewards", "loyalty", "gift", "points earning redeem expiry membership levels stacking birthday referral message limit", { rule: "/dashboard/loyalty" }),
  inSettings("Payments & Receipts", "payments", "card", "currency timezone tax service charge bank iban easypaisa jazzcash receipt footer printer"),
  inSettings("POS Settings", "pos", "bag", "point of sale discount limit receipt paper barcode"),
  inSettings("Local Network", "local-network", "wifi", "local hub offline internet outage kitchen screen pair device printer router lan synchronization"),
  inSettings("Inventory Settings", "inventory", "package", "stock deduct expiry warning", { rule: `${INVENTORY}/settings` }),
  inSettings("Financial Settings", "finance", "wallet", "accounting lock period approval limit", { rule: `${FINANCE}/settings` }),
  inSettings("Workforce Settings", "workforce", "users", "staff employee pin devices sign-in", { rule: STAFF }),
  inSettings("Marketing & AI", "marketing", "sparkles", "ai assistant smart menu"),
  { label: "Gemini Integration", href: `${settingsHref("marketing")}&view=gemini`, parent: settingsHref("marketing"), rule: MARKETING, section: "settings", icon: "sparkles", keywords: "ai key marketing settings limits" },
  { label: "AI Usage", href: `${settingsHref("marketing")}&view=usage`, parent: settingsHref("marketing"), rule: MARKETING, section: "settings", icon: "columns", keywords: "gemini tokens cost spend marketing analytics" },
  inSettings("SEO & Search Visibility", "seo", "globe", "google search engine index public profile title description cuisine city social preview whatsapp facebook instagram link address slug url"),
  inSettings("Notifications & Integrations", "notifications", "bell", "whatsapp gmail smtp email sound webhooks printer hardware audit log"),
  inSettings("Security", "security", "shield", "password two-factor devices sign out idle lock"),
  inSettings("Backup & Restore", "backup", "archive", "export import data copy"),
  inSettings("Demo & Testing", "demo", "flask", "demo workspace sample data simulation", { roles: ["OWNER"] }),
  { label: "Security", href: "/dashboard/security", unless: SETTINGS_HREF, section: "settings", icon: "shield", loader: "pulse", keywords: "password two-factor devices sign out" },
];

const HELP: NavEntry[] = [
  { label: "FAQ & Help", href: "/dashboard/faq", section: "help", icon: "help", loader: "pulse", keywords: "support questions guide" },
  { label: "About TableOS", href: "/dashboard/about", section: "help", icon: "info", loader: "ripple", keywords: "plans features version" },
];

export const RESTAURANT_NAV: NavEntry[] = [
  ...HEAD_OFFICE,
  ...SERVICE, ...STOCK, ...MONEY, ...BOOKS, ...PEOPLE, ...PROMOTION, ...REPORTS, ...CONFIGURATION, ...HELP,
];

export const ADMIN_NAV: NavEntry[] = [
  { label: "Platform Overview", href: "/admin", section: "platform", icon: "shield", loader: "breathe" },
  { label: "Restaurants", href: "/admin#tenants", section: "platform", icon: "building" },
];

function isAllowed(viewer: AccessSubject, item: NavEntry): boolean {
  if (item.home && item.home !== viewer.role) return false;
  if (item.roles && !item.roles.includes(viewer.role) && !(isOwner(viewer.role) && item.roles.includes("OWNER"))) return false;
  if (item.any && !can(viewer, ...item.any)) return false;
  if (item.unless && canVisit(viewer, item.unless)) return false;
  return canVisit(viewer, item.href) && (!item.rule || canVisit(viewer, item.rule));
}

/** Destinations this person may open. Pages still check access on the server. */
export function visibleNav(viewer: AccessSubject, variant: "restaurant" | "admin" = "restaurant"): NavEntry[] {
  return variant === "admin" ? ADMIN_NAV : RESTAURANT_NAV.filter((item) => isAllowed(viewer, item));
}

/** The page's tabs, starting with the page itself. Empty when there is nothing to switch between. */
export function tabsOf<T extends NavEntry>(active: T | null, items: readonly T[]): T[] {
  const root = trailOf(active, items)[0];
  if (!root || root.ownTabs) return [];
  const tabs = [root, ...items.filter((item) => item.parent === root.href)];
  return tabs.length > 1 ? tabs : [];
}

export interface Crumb {
  label: string;
  href?: string;
}

/** "Inventory & Suppliers / Stock Management / Stocktaking". */
export function breadcrumbsOf<T extends NavEntry>(active: T | null, items: readonly T[]): Crumb[] {
  const trail = trailOf(active, items);
  if (!trail.length) return [];
  const group = NAV_SECTION_LABELS[trail[0].section];
  const crumbs: Crumb[] = trail.map(({ label, href }) => ({ label, href }));
  return trail[0].label === group ? crumbs : [{ label: group }, ...crumbs];
}

export { topLevelItems };
