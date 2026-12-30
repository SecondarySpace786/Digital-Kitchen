import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attentionOf, instructionsFor, type AttentionComplaint } from "@/lib/cx/attention";
import { DEFAULT_COMPLAINT_SETTINGS, escalationLevel, isOverdue, parseComplaintSettings } from "@/lib/cx/complaint-settings";
import { canMoveComplaint, complaintRate, parseComplaintPayload } from "@/lib/cx/complaints";
import { matchCustomer, normalizeEmail, normalizePhone } from "@/lib/cx/recognition";

const now = new Date("2026-06-15T12:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const daysAgo = (d: number) => minutesAgo(d * 1440);

describe("contact details", () => {
  it("reads every common form of one Pakistani number the same way", () => {
    for (const form of ["03001234567", "+923001234567", "00923001234567", "0300-1234567", "+92 300 1234567", "3001234567"]) assert.equal(normalizePhone(form), "+923001234567", form);
    assert.equal(normalizePhone("+44 7123 456789"), "+447123456789");
    assert.equal(normalizeEmail("  Bilal@Example.COM "), "bilal@example.com");
    assert.equal(normalizeEmail("not an email"), "");
  });
});

describe("matching a customer", () => {
  const known = [
    { id: "c1", name: "Bilal Ahmed", phone: "03001111111", email: "b1@test.com" },
    { id: "c2", name: "Bilal Ahmed", phone: "+923001111111", email: "b2@test.com" },
    { id: "c3", name: "Ayesha Khan", phone: "+923219999999", email: "ayesha@test.com" },
  ];
  it("confirms a proven email or a customer staff chose", () => {
    assert.deepEqual(matchCustomer({ verifiedEmail: "AYESHA@test.com" }, known), { confidence: "CONFIRMED", matchedBy: "VERIFIED_EMAIL", customerId: "c3", candidates: ["c3"] });
    assert.equal(matchCustomer({ customerId: "c1" }, known).customerId, "c1");
  });
  it("treats typed details as a suggestion only", () => {
    const match = matchCustomer({ phone: "0321 9999999" }, known);
    assert.deepEqual([match.confidence, match.customerId, match.candidates], ["UNCERTAIN", null, ["c3"]]);
  });
  it("never picks one of several people sharing a phone", () => {
    assert.deepEqual(matchCustomer({ phone: "00923001111111" }, known).candidates, ["c1", "c2"]);
  });
  it("ignores a customer id that is not in this restaurant", () => {
    assert.equal(matchCustomer({ customerId: "elsewhere" }, known).confidence, "NONE");
  });
});

describe("service attention", () => {
  const complaint = (fields: Partial<AttentionComplaint>): AttentionComplaint => ({ id: "x", category: "Cold food", categoryGroup: "Food Quality", status: "NEW", priority: "MEDIUM", satisfaction: null, resolvedAt: null, followUps: [], ...fields });
  const state = (...list: Partial<AttentionComplaint>[]) => attentionOf(list.map(complaint), 90, now).state;

  it("shows the most urgent complaint and clears once the customer is satisfied", () => {
    assert.equal(state(), "NORMAL");
    assert.equal(state({ status: "NEW", priority: "CRITICAL" }, { status: "NEW" }), "CRITICAL");
    assert.equal(state({ status: "IN_PROGRESS" }), "ATTENTION_REQUIRED");
    assert.equal(state({ status: "RESOLVED", resolvedAt: daysAgo(2), followUps: [{ completedAt: null }] }), "FOLLOW_UP_PENDING");
    assert.equal(state({ status: "CLOSED", resolvedAt: daysAgo(2), satisfaction: "SATISFIED" }), "RECOVERED");
    assert.equal(state({ status: "CLOSED", resolvedAt: daysAgo(100) }), "NORMAL");
  });

  it("gives each team practical steps without the complaint itself", () => {
    const active = [complaint({ category: "Cold food" })];
    assert.match(instructionsFor(active, ["KITCHEN"])[0], /hot/);
    assert.equal(instructionsFor(active, ["RECEPTION"]).length, 1);
    assert.deepEqual(instructionsFor(active, ["BILLING"]), []);
    assert.deepEqual(instructionsFor([], ["RECEPTION"]), []);
  });
});

describe("complaint rules", () => {
  const open = { status: "NEW", priority: "MEDIUM", reopenedAt: null, firstResponseAt: null };
  it("escalates by waiting time until someone responds", () => {
    const level = (createdAt: Date, extra = {}) => escalationLevel({ ...open, createdAt, ...extra }, DEFAULT_COMPLAINT_SETTINGS, now);
    assert.deepEqual([1, 6, 12, 25].map((m) => level(minutesAgo(m))), ["NONE", "SUPERVISOR", "MANAGER", "OWNER"]);
    assert.equal(level(minutesAgo(1), { priority: "CRITICAL" }), "OWNER");
    assert.equal(level(minutesAgo(60), { firstResponseAt: minutesAgo(50) }), "NONE");
    assert.equal(level(minutesAgo(60), { status: "RESOLVED" }), "NONE");
    assert.equal(level(minutesAgo(600), { firstResponseAt: minutesAgo(500), reopenedAt: minutesAgo(12) }), "MANAGER");
  });
  it("marks only open complaints as overdue", () => {
    assert.equal(isOverdue({ status: "NEW", dueAt: minutesAgo(1) }, now), true);
    assert.equal(isOverdue({ status: "CLOSED", dueAt: minutesAgo(1) }, now), false);
  });
  it("moves complaints only along allowed steps", () => {
    assert.ok(canMoveComplaint("NEW", "RESOLVED") && canMoveComplaint("RESOLVED", "REOPENED") && canMoveComplaint("CLOSED", "REOPENED"));
    assert.ok(!canMoveComplaint("CLOSED", "IN_PROGRESS") && !canMoveComplaint("NEW", "REOPENED") && !canMoveComplaint("ASSIGNED", "NEW"));
  });
  it("compares complaints with the orders that could have caused them", () => {
    assert.equal(complaintRate(8, 1000), 0.8);
    assert.equal(complaintRate(8, 20), 40);
    assert.equal(complaintRate(3, 0), null);
  });
  it("keeps valid saved settings and replaces broken ones", () => {
    const settings = parseComplaintSettings({ complaintRecovery: { followUpDays: 7, managerMinutes: "soon" } });
    assert.deepEqual([settings.followUpDays, settings.managerMinutes], [7, DEFAULT_COMPLAINT_SETTINGS.managerMinutes]);
  });
  it("still reads complaints older versions stored as text", () => {
    assert.equal(parseComplaintPayload("[COMPLAINT:CMP-ABC|Cold food|SUBMITTED] Food arrived cold")?.status, "NEW");
    assert.equal(parseComplaintPayload("Extra napkins please"), null);
  });
});
