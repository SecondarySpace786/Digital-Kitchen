import test from "node:test";
import assert from "node:assert/strict";
import { accessKey } from "../lib/access-key";
import { roleAccess } from "../lib/viewer";
import type { TenantSession } from "../types";

test("the access key follows what a person may see, not when they signed in", () => {
  const session = { ...roleAccess("WAITER"), userId: "u", email: "e", name: "N", authMode: "traditional", restaurantId: "r", restaurantSlug: "s", restaurantName: "R" } as TenantSession;
  const key = accessKey(session);
  assert.equal(accessKey({ ...session, loginId: "other", authAt: 5 }), key);
  for (const change of [{ role: "MANAGER" }, { zones: ["Patio"] }, { restaurantId: "r2" }, { permissions: { ...session.permissions, "orders.approve": !session.permissions["orders.approve"] } }]) {
    assert.notEqual(accessKey({ ...session, ...change } as TenantSession), key, JSON.stringify(change).slice(0, 60));
  }
});
