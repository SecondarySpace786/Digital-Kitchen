import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generatePassword, generatePin, isStrongPassword, isWeakPin } from "@/lib/credentials";
import { contactEmail, nextEmployeeId, placeholderEmail } from "@/lib/employee";
import { renderLoginCard } from "@/lib/login-card";
import { afterFailedAttempt, isLocked, MAX_ATTEMPTS } from "@/lib/login-guard";
import { createToken, readToken } from "@/lib/signed-token";
import { createDeviceToken, DEVICE_COOKIE, isTrustedDevice } from "@/lib/trusted-device";
import { createEmployeeSchema } from "@/lib/validations/employee";

process.env.AUTH_SECRET = "test-secret";

describe("employee IDs and email", () => {
  it("continues from the highest number and ignores other formats", () => {
    assert.equal(nextEmployeeId([]), "EMP-001");
    assert.equal(nextEmployeeId(["EMP-002", null, "RDR-9", "emp-010"]), "EMP-011");
  });

  it("never shows a placeholder address", () => {
    assert.equal(contactEmail(placeholderEmail()), "");
    assert.equal(contactEmail("old@restored.invalid"), "");
    assert.equal(contactEmail("a@b.com"), "a@b.com");
  });
});

describe("credentials", () => {
  it("generates secrets that pass their own rules", () => {
    for (let i = 0; i < 50; i++) {
      assert.match(generatePin(), /^\d{6}$/);
      assert.ok(isStrongPassword(generatePassword()));
    }
  });

  it("rejects predictable PINs", () => {
    for (const pin of ["000000", "123456", "654321"]) assert.ok(isWeakPin(pin), pin);
    assert.equal(isWeakPin("481920"), false);
  });

  it("locks after repeated failures and unlocks later", () => {
    const now = new Date();
    assert.equal(afterFailedAttempt(0, now).lockedUntil, null);
    const { lockedUntil } = afterFailedAttempt(MAX_ATTEMPTS - 1, now);
    assert.ok(isLocked(lockedUntil, now));
    assert.equal(isLocked(lockedUntil, new Date(now.getTime() + 16 * 60_000)), false);
  });
});

describe("signed links and devices", () => {
  it("rejects a tampered, expired or already used token", () => {
    const token = createToken("u1", Date.now() + 1000, "v1");
    assert.ok(readToken(token)?.matches("v1"));
    assert.equal(readToken(token)?.matches("v2"), false);
    assert.equal(readToken(token.replace("u1", "u2"))?.matches("v1"), false);
    assert.equal(readToken(createToken("u1", Date.now() - 1, "v1")), null);
  });

  it("trusts a device only for its restaurant and current version", () => {
    const cookie = `${DEVICE_COOKIE}=${createDeviceToken("r1", 1)}`;
    assert.ok(isTrustedDevice(cookie, "r1", 1));
    assert.equal(isTrustedDevice(cookie, "r2", 1), false);
    assert.equal(isTrustedDevice(cookie, "r1", 2), false);
  });
});

describe("new employee rules", () => {
  const base = {
    name: "Ali", email: "", phone: "", avatarUrl: "", joinedAt: "", address: "",
    role: "WAITER", customRoleId: null, permissionOverrides: null,
    tableIds: [], zones: [], stationIds: [], riderCode: null, schedule: null,
    pin: "481920", password: null, mustChangeCredential: false, status: "ACTIVE", sendInvite: false,
  };
  const accepts = (patch: object) => createEmployeeSchema.safeParse({ ...base, ...patch }).success;

  it("allows an employee without email who signs in with a PIN", () => {
    assert.ok(accepts({}));
  });

  it("needs a way in, and an address for invitations", () => {
    assert.equal(accepts({ pin: null }), false);
    assert.equal(accepts({ pin: null, status: "PENDING" }), false);
    assert.ok(accepts({ pin: null, status: "PENDING", email: "ali@example.com" }));
  });

  it("cannot create an owner", () => {
    assert.equal(accepts({ role: "OWNER" }), false);
  });
});

it("escapes names on the printed login card", () => {
  const html = renderLoginCard({
    restaurantName: "<script>", restaurantCode: "r", employeeName: 'A"B',
    employeeId: "EMP-001", loginUrl: "http://x", qrDataUrl: "data:,",
  });
  assert.equal(html.includes("<script>"), false);
});
