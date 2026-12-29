import test from "node:test";
import assert from "node:assert/strict";
import {
  findActiveNavHref,
  formatBreadcrumbSubSegment,
  isSegmentPrefix,
  isSingleActiveNavItem,
  normalizeRoutePath,
} from "@/lib/nav-match";

const SAMPLE_NAV = [
  { href: "/dashboard", label: "Overview", section: "service" },
  { href: "/dashboard/pos", label: "Point of Sale", section: "service" },
  { href: "/dashboard/orders", label: "Orders", section: "service" },
  { href: "/dashboard/marketing", label: "Marketing Studio", section: "marketing" },
  { href: "/dashboard/marketing/designs", label: "My Designs", section: "marketing" },
  { href: "/dashboard/marketing/templates", label: "Templates", section: "marketing" },
  { href: "/dashboard/marketing/campaigns", label: "Campaigns", section: "marketing" },
  { href: "/dashboard/marketing/brand-kit", label: "Brand Kit", section: "marketing" },
  { href: "/dashboard/marketing/usage", label: "AI Usage", section: "marketing" },
  { href: "/dashboard/marketing/settings", label: "Marketing Settings", section: "marketing" },
  { href: "/dashboard/finance", label: "Financial Overview", section: "finance" },
  { href: "/dashboard/finance/expenses", label: "Expenses", section: "finance" },
  { href: "/dashboard/inventory", label: "Ingredients", section: "inventory" },
  { href: "/dashboard/inventory/suppliers", label: "Suppliers", section: "inventory" },
  { href: "/dashboard/menu", label: "Menu & Combos", section: "restaurant" },
];

test("normalizeRoutePath strips query, hash, and trailing slash", () => {
  assert.equal(normalizeRoutePath("/dashboard/marketing/designs/"), "/dashboard/marketing/designs");
  assert.equal(normalizeRoutePath("/dashboard/marketing?itemId=123#top"), "/dashboard/marketing");
  assert.equal(normalizeRoutePath("/"), "/");
});

test("isSegmentPrefix enforces segment boundaries", () => {
  assert.equal(isSegmentPrefix("/dashboard/menu/edit", "/dashboard/menu"), true);
  assert.equal(isSegmentPrefix("/dashboard/menu-extra", "/dashboard/menu"), false);
});

test("Marketing subpages activate only their own link", () => {
  assert.equal(findActiveNavHref("/dashboard/marketing", SAMPLE_NAV)?.label, "Marketing Studio");
  assert.equal(findActiveNavHref("/dashboard/marketing/designs", SAMPLE_NAV)?.label, "My Designs");
  assert.equal(findActiveNavHref("/dashboard/marketing/templates", SAMPLE_NAV)?.label, "Templates");
  assert.equal(findActiveNavHref("/dashboard/marketing/campaigns", SAMPLE_NAV)?.label, "Campaigns");
  assert.equal(findActiveNavHref("/dashboard/marketing/brand-kit", SAMPLE_NAV)?.label, "Brand Kit");
  assert.equal(findActiveNavHref("/dashboard/marketing/usage", SAMPLE_NAV)?.label, "AI Usage");
  assert.equal(findActiveNavHref("/dashboard/marketing/settings", SAMPLE_NAV)?.label, "Marketing Settings");

  // Parent must NOT stay active on child page
  assert.equal(isSingleActiveNavItem("/dashboard/marketing/designs", "/dashboard/marketing", SAMPLE_NAV), false);
  assert.equal(isSingleActiveNavItem("/dashboard/marketing/designs", "/dashboard/marketing/designs", SAMPLE_NAV), true);
});

test("Only one link matches Finance, Inventory, and Overview", () => {
  assert.equal(findActiveNavHref("/dashboard", SAMPLE_NAV)?.label, "Overview");
  assert.equal(findActiveNavHref("/dashboard/finance/expenses", SAMPLE_NAV)?.label, "Expenses");
  assert.equal(isSingleActiveNavItem("/dashboard/finance/expenses", "/dashboard/finance", SAMPLE_NAV), false);
  assert.equal(findActiveNavHref("/dashboard/inventory/suppliers", SAMPLE_NAV)?.label, "Suppliers");
  assert.equal(isSingleActiveNavItem("/dashboard/inventory/suppliers", "/dashboard/inventory", SAMPLE_NAV), false);
});

test("formatBreadcrumbSubSegment skips raw IDs and formats readable segments", () => {
  assert.equal(
    formatBreadcrumbSubSegment("/dashboard/marketing/designs/cmy3e62zn0004kz08k93v8a26/edit-design", "/dashboard/marketing/designs"),
    "Edit Design"
  );
  assert.equal(
    formatBreadcrumbSubSegment("/dashboard/marketing/designs", "/dashboard/marketing/designs"),
    null
  );
});
