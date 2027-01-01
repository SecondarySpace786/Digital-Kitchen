import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UserRole } from "@prisma/client";
import { canVisit, type AccessSubject } from "@/lib/access";
import { findActiveNavHref, topLevelItems, trailOf } from "@/lib/nav-match";
import { followDestination, toggleGroup, type AccordionState } from "@/lib/navigation/accordion";
import { formatBadge, sumBadges } from "@/lib/navigation/badges";
import { cleanFavourites, moveFavourite, toggleFavourite } from "@/lib/navigation/favourites";
import { breadcrumbsOf, MAIN_GROUPS, RESTAURANT_NAV, settingsHref, tabsOf, visibleNav } from "@/lib/navigation/items";
import { highlightParts, searchItems } from "@/lib/navigation/search";
import { SETTINGS_INDEX } from "@/lib/navigation/settings-index";
import { resolveEffectivePermissions } from "@/lib/rbac";

const as = (role: UserRole): AccessSubject => ({ role, permissions: resolveEffectivePermissions(role) });
const owner = visibleNav(as("OWNER"));
const labels = (role: UserRole) => topLevelItems(visibleNav(as(role))).map((item) => item.label);
const trailAt = (location: string, items = owner) =>
  breadcrumbsOf(findActiveNavHref(location, items), items).map((crumb) => crumb.label).join(" / ");

describe("accordion", () => {
  const start: AccordionState = { expandedGroup: null, destination: "/dashboard" };

  it("never keeps two groups open, for every pair of groups", () => {
    for (const from of [...MAIN_GROUPS, "help"]) {
      const opened = toggleGroup(start, from);
      assert.equal(opened.expandedGroup, from);
      assert.equal(toggleGroup(opened, from).expandedGroup, null);
      for (const to of [...MAIN_GROUPS, "help"]) {
        if (to !== from) assert.equal(toggleGroup(opened, to).expandedGroup, to);
      }
    }
  });

  it("follows a new page but leaves a group closed by hand alone", () => {
    const onKitchen = followDestination(start, "/dashboard/kitchen", "service");
    assert.equal(onKitchen.expandedGroup, "service");
    const closed = toggleGroup(onKitchen, "service");
    assert.equal(followDestination(closed, "/dashboard/kitchen", "service"), closed);
    const other = toggleGroup(onKitchen, "finance");
    assert.equal(followDestination(other, "/dashboard/kitchen", "service"), other);
  });

  it("keeps the open group when moving to a Quick Access page", () => {
    const open = toggleGroup(start, "finance");
    assert.equal(followDestination(open, "/dashboard/orders", null).expandedGroup, "finance");
  });
});

describe("active page and breadcrumbs", () => {
  it("names the group, page and tab", () => {
    assert.equal(trailAt("/dashboard/inventory/stocktaking"), "Inventory & Suppliers / Stock Management / Stocktaking");
    assert.equal(trailAt("/dashboard/workforce/schedule"), "Team & Workforce / Attendance & Shifts / Duty Schedule");
    assert.equal(trailAt("/dashboard/marketing/templates"), "Marketing / Marketing Studio / Templates");
    assert.equal(trailAt("/dashboard/settings?section=marketing&view=gemini"), "Settings / Marketing & AI / Gemini Integration");
    assert.equal(trailAt("/dashboard/finance/profit-loss"), "Finance & Accounting / Financial Statements");
    assert.equal(trailAt("/dashboard/analytics/profit?tab=breakeven&period=last_month"), "Reports & Analytics / Profit & Loss / Break-even Calculator");
    assert.equal(trailAt("/dashboard/analytics?period=today"), "Reports & Analytics / Business Overview");
  });

  it("separates destinations that share a path by their query", () => {
    assert.equal(findActiveNavHref("/dashboard/kitchen", owner)?.label, "Kitchen Display");
    assert.equal(findActiveNavHref("/dashboard/kitchen?tab=stations", owner)?.label, "Kitchen Stations");
    assert.equal(findActiveNavHref("/dashboard/loyalty?tab=coupons", owner)?.label, "Loyalty & Rewards");
    assert.equal(findActiveNavHref("/dashboard?view=z-report", owner)?.label, "Today's Z-Report");
    assert.equal(findActiveNavHref("/dashboard?error=forbidden", owner)?.label, "Overview");
    assert.equal(findActiveNavHref("/dashboard/marketing?templateId=eid", owner)?.label, "Marketing Studio");
  });

  it("makes every destination the active one at its own address", () => {
    for (const item of owner) assert.equal(findActiveNavHref(item.href, owner)?.href, item.href);
  });
});

describe("navigation list", () => {
  it("has unique addresses, and parents that exist and are not tabs of others", () => {
    const hrefs = RESTAURANT_NAV.map((item) => item.href);
    assert.equal(new Set(hrefs).size, hrefs.length);
    for (const item of RESTAURANT_NAV) {
      if (item.parent) assert.ok(hrefs.includes(item.parent), item.href);
    }
  });

  it("lists the agreed structure for an owner", () => {
    const inGroup = (section: string) => topLevelItems(owner).filter((i) => i.section === section).map((i) => i.label);
    assert.deepEqual(inGroup("quick"), ["Overview", "Point of Sale", "Orders"]);
    assert.deepEqual(inGroup("service"), ["Live Floor Map", "Kitchen Display", "Delivery", "Payments", "Bookings & Waitlist"]);
    assert.deepEqual(inGroup("menu"), ["Menu & Combos", "Tables & QR", "Kitchen Stations"]);
    assert.deepEqual(inGroup("customers"), ["Customers", "Guest Reviews", "Complaints", "Loyalty & Rewards"]);
    assert.deepEqual(inGroup("inventory"), ["Inventory Overview", "Ingredients", "Recipes & Costing", "Stock Management", "Suppliers & Purchases", "Waste & Expiry"]);
    assert.deepEqual(inGroup("finance"), ["Financial Overview", "Expenses", "Cash & Banking", "Money Owed", "Financial Statements"]);
    assert.deepEqual(inGroup("reports"), ["Business Overview", "Sales & Orders", "Profit & Loss", "Menu Intelligence", "Operations", "Customers & Marketing", "Custom Reports"]);
    assert.deepEqual(inGroup("workforce"), ["Workforce Overview", "Team & Roles", "Attendance & Shifts", "Payroll", "Leave Management", "Tasks & Announcements", "HR Documents"]);
    assert.deepEqual(inGroup("marketing"), ["Marketing Studio", "Campaigns", "Brand Kit"]);
    assert.deepEqual(inGroup("settings"), ["Settings"]);
    assert.deepEqual(inGroup("help"), ["FAQ & Help", "About TableOS"]);
  });

  it("joins related pages as tabs", () => {
    const tabs = (href: string) => tabsOf(owner.find((i) => i.href === href)!, owner).map((t) => t.tab ?? t.label);
    assert.deepEqual(tabs("/dashboard/inventory/adjustments"), ["Stock Movements", "Stock Adjustments", "Stocktaking", "Reports"]);
    assert.deepEqual(tabs("/dashboard/workforce/attendance"), ["Attendance", "Duty Schedule", "Shift History"]);
    assert.deepEqual(tabs("/dashboard/marketing"), ["Create Post", "My Designs", "Templates"]);
    assert.deepEqual(tabs("/dashboard/pos"), []);
    assert.deepEqual(tabs("/dashboard/orders"), ["Orders", "Sync Center"]);
  });
});

describe("permissions", () => {
  it("applies a page's rule to the pages below it", () => {
    for (const role of ["WAITER", "KITCHEN", "CASHIER", "RIDER"] as UserRole[]) {
      assert.equal(canVisit(as(role), "/dashboard/workforce/payroll"), false, role);
      assert.equal(canVisit(as(role), "/dashboard/marketing/designs"), false, role);
    }
    assert.equal(canVisit(as("MANAGER"), "/dashboard/workforce/payroll"), true);
    assert.equal(canVisit(as("WAITER"), "/dashboard/faq"), true);
    assert.equal(canVisit(as("WAITER"), "/dashboard?view=z-report"), false);
  });

  it("offers a waiter no management, finance or marketing destination", () => {
    const sections = new Set(visibleNav(as("WAITER")).map((item) => item.section));
    for (const section of ["finance", "workforce", "marketing", "reports"] as const) assert.ok(!sections.has(section), section);
  });

  it("lists a tab directly when its parent page is not allowed", () => {
    for (const role of ["OWNER", "MANAGER", "WAITER", "KITCHEN", "CASHIER", "RIDER", "RECEPTIONIST", "CLEANING", "ACCOUNTANT"] as UserRole[]) {
      const items = visibleNav(as(role));
      const roots = topLevelItems(items);
      for (const item of items) assert.ok(roots.includes(trailOf(item, items)[0]), `${role} ${item.href}`);
    }
  });

  it("shows an analytics tab only to those who may open it", () => {
    const reports = (role: UserRole) => visibleNav(as(role)).filter((i) => i.section === "reports").map((i) => i.label);
    assert.ok(reports("ACCOUNTANT").includes("Break-even Calculator"));
    for (const role of ["WAITER", "KITCHEN", "RIDER", "CLEANING"] as UserRole[]) assert.ok(!reports(role).some((label) => ["Business Overview", "Profit & Loss", "Menu Engineering", "Payment Analysis"].includes(label)), role);
  });

  it("keeps Security reachable without access to Settings", () => {
    assert.ok(labels("WAITER").includes("Security"));
    assert.ok(!labels("OWNER").includes("Security"));
  });
});

describe("favourites", () => {
  const allowed = new Set(["/a", "/b", "/c", "/d", "/e", "/f"]);

  it("drops unknown, forbidden, repeated and surplus pages", () => {
    assert.deepEqual(cleanFavourites(["/a", "/a", "/x", 3, "/b"], allowed), ["/a", "/b"]);
    assert.equal(cleanFavourites([...allowed], allowed).length, 5);
    assert.deepEqual(cleanFavourites("broken", allowed), []);
  });

  it("pins, unpins, refuses a sixth page and reorders", () => {
    assert.deepEqual(toggleFavourite(["/a"], "/b"), ["/a", "/b"]);
    assert.deepEqual(toggleFavourite(["/a", "/b"], "/a"), ["/b"]);
    assert.equal(toggleFavourite(["/a", "/b", "/c", "/d", "/e"], "/f"), null);
    assert.deepEqual(moveFavourite(["/a", "/b", "/c"], "/c", -1), ["/a", "/c", "/b"]);
    assert.deepEqual(moveFavourite(["/a", "/b"], "/a", -1), ["/a", "/b"]);
  });
});

describe("search", () => {
  const first = (query: string) => searchItems(owner, query).map((item) => item.label);

  it("finds the expected page for everyday words", () => {
    const expected: Record<string, string> = {
      stock: "Stock Management", ingredients: "Ingredients", supplier: "Suppliers & Purchases", salary: "Payroll",
      attendance: "Attendance & Shifts", employee: "Team & Roles", kitchen: "Kitchen Display", booking: "Bookings & Waitlist",
      expense: "Expenses", backup: "Backup & Restore", security: "Security", ai: "AI Usage", gemini: "Gemini Integration",
      receipt: "Payments & Receipts",
    };
    for (const [query, label] of Object.entries(expected)) assert.ok(first(query).slice(0, 4).includes(label), `${query}: ${first(query).slice(0, 4)}`);
  });

  it("returns nothing for nonsense and never offers a forbidden page", () => {
    assert.deepEqual(first("zzzz"), []);
    assert.deepEqual(searchItems(visibleNav(as("WAITER")), "payroll"), []);
  });

  it("marks matching text safely", () => {
    assert.deepEqual(highlightParts("Stock Movements", "mov"), [{ text: "Stock ", match: false }, { text: "Mov", match: true }, { text: "ements", match: false }]);
    assert.deepEqual(highlightParts("Tax (GST)", "(g"), [{ text: "Tax ", match: false }, { text: "(G", match: true }, { text: "ST)", match: false }]);
  });

  it("points every setting at an existing category", () => {
    const hrefs = RESTAURANT_NAV.map((item) => item.href);
    for (const entry of SETTINGS_INDEX) {
      assert.ok(hrefs.includes(entry.view ? `${settingsHref(entry.section)}&view=${entry.view}` : settingsHref(entry.section)), entry.label);
    }
  });
});

describe("badges", () => {
  it("shortens large counts and adds up a group", () => {
    assert.equal(formatBadge(99), "99");
    assert.equal(formatBadge(100), "99+");
    assert.equal(sumBadges({ "/a": 2, "/c": 5 }, ["/a", "/b"]), 2);
  });
});
