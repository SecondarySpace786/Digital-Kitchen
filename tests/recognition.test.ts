import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyServiceAttention,
  matchCustomer,
  normalizeEmail,
  normalizePhone,
} from "../lib/cx/recognition";
import {
  DEFAULT_ESCALATION_CONFIG,
  detectRecurringDishIssues,
  evaluateEscalationLevel,
  parseComplaintPayload,
  serializeComplaintPayload,
} from "../lib/cx/complaints";

test("normalizePhone normalizes Pakistani and international numbers", () => {
  assert.equal(normalizePhone("0300-1234567"), "+923001234567");
  assert.equal(normalizePhone("+92 300 1234567"), "+923001234567");
  assert.equal(normalizePhone("00923001234567"), "+923001234567");
  assert.equal(normalizePhone("3001234567"), "+923001234567");
  assert.equal(normalizeEmail("  Bilal@Example.COM "), "bilal@example.com");
});

test("matchCustomer refuses name-only matches and flags shared phone numbers", () => {
  const dir = [
    { id: "c1", name: "Bilal Ahmed", phone: "03001111111", email: "b1@test.com", totalVisits: 3 },
    { id: "c2", name: "Bilal Ahmed", phone: "03001111111", email: "b2@test.com", totalVisits: 1 },
    { id: "c3", name: "Ayesha Khan", phone: "+923219999999", email: "ayesha@test.com", totalVisits: 5 },
  ];

  // Shared phone -> UNCERTAIN, no automatic customer selection
  const shared = matchCustomer({ phone: "0300-1111111", isVerifiedIdentity: true }, dir);
  assert.equal(shared.confidence, "UNCERTAIN");
  assert.equal(shared.requiresVerification, true);
  assert.equal(shared.customer, null);
  assert.equal(shared.candidates.length, 2);

  // Verified unique phone -> HIGH
  const unique = matchCustomer({ phone: "00923219999999", isVerifiedIdentity: true }, dir);
  assert.equal(unique.confidence, "HIGH");
  assert.equal(unique.customer?.id, "c3");

  // Unverified phone -> UNCERTAIN
  const unverified = matchCustomer({ phone: "03219999999", isVerifiedIdentity: false }, dir);
  assert.equal(unverified.confidence, "UNCERTAIN");
  assert.equal(unverified.requiresVerification, true);
});

test("classifyServiceAttention prioritizes critical > unresolved > follow-up > recovered", () => {
  assert.equal(classifyServiceAttention([]), "NORMAL");
  assert.equal(
    classifyServiceAttention([{ status: "RESOLVED", priority: "HIGH", followUpCompleted: true }]),
    "RECOVERED"
  );
  assert.equal(
    classifyServiceAttention([{ status: "RESOLVED", priority: "LOW", followUpCompleted: false }]),
    "FOLLOW_UP_PENDING"
  );
  assert.equal(
    classifyServiceAttention([{ status: "IN_PROGRESS", priority: "MEDIUM" }]),
    "ATTENTION_REQUIRED"
  );
  assert.equal(
    classifyServiceAttention([{ status: "NEW", priority: "CRITICAL" }]),
    "CRITICAL"
  );
});

test("evaluateEscalationLevel respects thresholds and stops when resolved", () => {
  const now = Date.now();
  const minAgo = (m: number) => new Date(now - m * 60_000).toISOString();

  assert.equal(
    evaluateEscalationLevel(minAgo(1), "NEW", "CRITICAL", DEFAULT_ESCALATION_CONFIG, now),
    "OWNER"
  );
  assert.equal(
    evaluateEscalationLevel(minAgo(6), "NEW", "MEDIUM", DEFAULT_ESCALATION_CONFIG, now),
    "SUPERVISOR"
  );
  assert.equal(
    evaluateEscalationLevel(minAgo(12), "ASSIGNED", "MEDIUM", DEFAULT_ESCALATION_CONFIG, now),
    "MANAGER"
  );
  assert.equal(
    evaluateEscalationLevel(minAgo(25), "IN_PROGRESS", "MEDIUM", DEFAULT_ESCALATION_CONFIG, now),
    "OWNER"
  );
  assert.equal(
    evaluateEscalationLevel(minAgo(40), "RESOLVED", "CRITICAL", DEFAULT_ESCALATION_CONFIG, now),
    "NONE"
  );
});

test("detectRecurringDishIssues calculates rate per 100 orders", () => {
  const issues = detectRecurringDishIssues(
    [
      { dishName: "Chicken Burger", category: "Cold food" },
      { dishName: "Chicken Burger", category: "Cold food" },
      { dishName: "Chicken Burger", category: "Missing item" },
      { dishName: "Mint Margarita", category: "Incorrect taste" },
    ],
    200,
    3
  );
  assert.equal(issues.length, 1);
  assert.equal(issues[0].dishName, "Chicken Burger");
  assert.equal(issues[0].count, 3);
  assert.equal(issues[0].complaintRatePer100Orders, 1.5);
});

test("parseComplaintPayload handles both V1 and V2 formats backward-compatibly", () => {
  const v1 = parseComplaintPayload("[COMPLAINT:CMP-ABC|Cold food|SUBMITTED] Food arrived cold");
  assert.equal(v1?.reference, "CMP-ABC");
  assert.equal(v1?.status, "NEW");

  const rawV2 = serializeComplaintPayload({
    v: 2,
    reference: "CMP-2026-0001",
    title: "Cold Burger",
    category: "Cold food",
    priority: "HIGH",
    status: "IN_PROGRESS",
    source: "QR_FORM",
    description: "Served cold at T-08",
    internalNotes: "Check fryer timing",
    publicResolution: "",
    history: [],
    recoveries: [],
    followUps: [],
  });
  const parsed = parseComplaintPayload(rawV2);
  assert.equal(parsed?.reference, "CMP-2026-0001");
  assert.equal(parsed?.priority, "HIGH");
});
