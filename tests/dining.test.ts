import assert from "node:assert/strict";
import { test } from "node:test";
import { alertLevel, DEFAULT_THRESHOLDS, readThresholds } from "@/lib/alert-thresholds";
import { getAuthMode } from "@/lib/auth-mode";
import { assertFreshLogin } from "@/lib/fresh-login";
import { describeDevice } from "@/lib/device";
import { createGuestPass, guestAccessState, readGuestPass } from "@/lib/guest-access";
import { assertRateLimit } from "@/lib/rate-limit";
import {
  balanceDue,
  canMoveDelivery,
  canMoveOrder,
  isVisitFinished,
  statusAfterPayment,
  visitStage,
} from "@/lib/settlement";
import { parseZonedDateTime } from "@/lib/timezone";
import { totpCode, verifyTotp, base32Encode } from "@/lib/totp";

process.env.AUTH_SECRET = "unit-test-secret";

test("paying early keeps an order in the kitchen until it is served", () => {
  assert.equal(statusAfterPayment("PREPARING", 100, 100), "PREPARING");
  assert.equal(statusAfterPayment("SERVED", 100, 99.99), "SERVED");
  assert.equal(statusAfterPayment("SERVED", 100, 100), "COMPLETED");
  assert.equal(balanceDue(0.3, 0.1 + 0.2), 0);
});

test("orders move forward only and finished work stays finished", () => {
  assert.ok(canMoveOrder("APPROVED", "PREPARING"));
  assert.ok(canMoveOrder("READY", "CANCELLED"));
  assert.ok(!canMoveOrder("SERVED", "PREPARING"));
  assert.ok(!canMoveOrder("CANCELLED", "COMPLETED"));
  assert.ok(!canMoveDelivery("CANCELLED", "DELIVERED"));
  assert.ok(canMoveDelivery("PICKED_UP", "DELIVERED"));
});

test("a visit ends only when everything is settled", () => {
  assert.ok(!isVisitFinished([]));
  assert.ok(!isVisitFinished(["CANCELLED"]));
  assert.ok(!isVisitFinished(["COMPLETED", "SERVED"]));
  assert.ok(isVisitFinished(["COMPLETED", "CANCELLED"]));
  assert.equal(visitStage(100, 40, true), "PARTIALLY_PAID");
  assert.equal(visitStage(100, 0, true), "BILL_REQUESTED");
});

test("an earlier visitor cannot act in the next visit", () => {
  const state = (passSessionIds: string[], mode: "OPEN" | "CODE" | "STAFF" = "OPEN") =>
    guestAccessState({ mode, sessionId: "next", passSessionIds });
  assert.equal(state(["next"]), "MEMBER");
  assert.equal(state(["previous"]), "ENDED");
  assert.equal(state([], "CODE"), "CODE");
  assert.equal(guestAccessState({ mode: "STAFF", sessionId: null, passSessionIds: [] }), "STAFF");
});

test("guest passes are tied to their table and cannot be edited", () => {
  const { value, guestKey } = createGuestPass("session1", "table1");
  assert.deepEqual(readGuestPass(value, "table1"), { sessionId: "session1", guestKey });
  assert.equal(readGuestPass(value, "table2"), null);
  assert.equal(readGuestPass(value.replace("session1", "session2"), "table1"), null);
});

test("authenticator codes match the RFC 6238 vectors", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  assert.equal(totpCode(secret, 59_000), "287082");
  assert.equal(totpCode(secret, 1_111_111_109_000), "081804");
  assert.ok(verifyTotp(secret, "287082", 80_000));
  assert.ok(!verifyTotp(secret, "287082", 200_000));
});

test("reservation times are read on the restaurant's clock", () => {
  assert.equal(parseZonedDateTime("2026-01-31T19:00", "Asia/Karachi").toISOString(), "2026-01-31T14:00:00.000Z");
  assert.equal(parseZonedDateTime("2026-01-31T19:00:00.000Z", "Asia/Karachi").toISOString(), "2026-01-31T19:00:00.000Z");
});

test("waiting alerts warn, then turn critical", () => {
  const since = new Date(0).toISOString();
  assert.equal(alertLevel(since, DEFAULT_THRESHOLDS.request, 60_000), null);
  assert.deepEqual(alertLevel(since, DEFAULT_THRESHOLDS.request, 3 * 60_000), { waited: 3, critical: false });
  assert.deepEqual(alertLevel(since, DEFAULT_THRESHOLDS.request, 6 * 60_000), { waited: 6, critical: true });
  assert.deepEqual(readThresholds({ bad: true }), DEFAULT_THRESHOLDS);
});

test("repeated requests are limited per window", () => {
  assertRateLimit("test", 2, 1000, 0);
  assertRateLimit("test", 2, 1000, 1);
  assert.throws(() => assertRateLimit("test", 2, 1000, 2), /Too many/);
  assertRateLimit("test", 2, 1000, 1001);
});

test("password-free PIN access has to be asked for", () => {
  delete process.env.AUTH_MODE;
  assert.equal(getAuthMode(), "traditional");
  process.env.AUTH_MODE = "pin";
  assert.equal(getAuthMode(), "pin");
});

test("devices are named from the user agent", () => {
  assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537 Edg/130"), "Edge on Windows");
});

test("sensitive actions need a recent sign-in", () => {
  assert.doesNotThrow(() => assertFreshLogin({ authAt: 0 }, 29 * 60_000));
  assert.throws(() => assertFreshLogin({ authAt: 0 }, 31 * 60_000), /sign in again/);
});
