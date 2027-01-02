import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canManageStaff, canSetOrderStatus, canSetTableStatus, canVisit, PAGE_RULES } from "@/lib/access";
import { describeOptions } from "@/lib/order-options";
import { getRoleLandingRoute, resolveEffectivePermissions } from "@/lib/rbac";
import { cookStationIds, tableScope } from "@/lib/scope";
import type { TenantSession } from "@/types";
import type { UserRole } from "@prisma/client";

const STAFF: UserRole[] = ["MANAGER", "KITCHEN", "WAITER", "CASHIER", "RIDER", "RECEPTIONIST", "CLEANING"];

function viewer(role: UserRole, extra: Partial<TenantSession> = {}): TenantSession {
  return {
    userId: "me",
    email: "",
    name: "",
    authMode: "traditional",
    restaurantId: "r1",
    restaurantSlug: "r",
    restaurantName: "R",
    role,
    permissions: resolveEffectivePermissions(role),
    scope: role === "WAITER" ? "ASSIGNED_TABLES" : "ENTIRE_RESTAURANT",
    employeeCode: null,
    assignedZone: null,
    assignedStationId: null,
    zones: [],
    stationIds: [],
    riderCode: null,
    ...extra,
  };
}

describe("page access", () => {
  it("opens every role's own landing page, so a redirect can never loop", () => {
    for (const role of STAFF) {
      assert.ok(canVisit(viewer(role), getRoleLandingRoute(role)), role);
    }
  });

  it("keeps the owner overview and settings away from staff", () => {
    for (const role of STAFF) {
      assert.equal(canVisit(viewer(role), "/dashboard"), false, role);
      assert.equal(canVisit(viewer(role), "/dashboard/settings"), false, role);
    }
  });

  it("lets the owner open everything", () => {
    for (const href of Object.keys(PAGE_RULES)) {
      const rule = PAGE_RULES[href], needed = "org" in rule ? rule.org : undefined;
      assert.ok(canVisit({ ...viewer("OWNER"), ...(needed && { org: [...needed] }) }, href), href);
    }
  });

  it("keeps head office closed to the owner of one restaurant", () => {
    for (const [href, rule] of Object.entries(PAGE_RULES)) if ("org" in rule) assert.equal(canVisit(viewer("OWNER"), href), false, href);
  });
});

describe("actions", () => {
  it("limits order changes to the role doing that step", () => {
    assert.ok(canSetOrderStatus(viewer("KITCHEN"), "READY"));
    assert.equal(canSetOrderStatus(viewer("KITCHEN"), "COMPLETED"), false);
    assert.equal(canSetOrderStatus(viewer("WAITER"), "CANCELLED"), false);
    assert.equal(canSetOrderStatus(viewer("CASHIER"), "APPROVED"), false);
  });

  it("lets cleaners only finish a cleaning", () => {
    const cleaner = viewer("CLEANING");
    assert.ok(canSetTableStatus(cleaner, "NEEDS_CLEANING", "AVAILABLE"));
    assert.equal(canSetTableStatus(cleaner, "OCCUPIED", "AVAILABLE"), false);
    assert.equal(canSetTableStatus(cleaner, "AVAILABLE", "RESERVED"), false);
  });

  it("stops managers creating or changing owners and managers", () => {
    assert.ok(canManageStaff("MANAGER", "WAITER"));
    assert.equal(canManageStaff("MANAGER", "WAITER", "OWNER"), false);
    assert.equal(canManageStaff("MANAGER", "MANAGER"), false);
    assert.ok(canManageStaff("OWNER", "MANAGER", "OWNER"));
  });
});

describe("data scope", () => {
  it("shows a waiter their own and unassigned tables only", () => {
    assert.deepEqual(tableScope(viewer("WAITER")), {
      OR: [{ assignedWaiterId: "me" }, { assignedWaiterId: null }],
    });
    assert.deepEqual(tableScope(viewer("MANAGER")), {});
  });

  it("limits a cook to their station unless allowed all stations", () => {
    assert.deepEqual(cookStationIds(viewer("KITCHEN", { stationIds: ["grill", "bar"] })), ["grill", "bar"]);
    assert.equal(cookStationIds(viewer("MANAGER", { stationIds: ["grill"] })), null);
  });
});

describe("order options", () => {
  it("reads variants and modifiers", () => {
    assert.equal(describeOptions({ name: "Large" }, [{ name: "Extra cheese" }, "No onion"]), "Large, Extra cheese, No onion");
    assert.equal(describeOptions(null, undefined), "");
  });
});
