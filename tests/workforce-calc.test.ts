import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateEmployeePayroll,
  calculateOvertimeMinutes,
  calculateShiftMinutes,
  formatMinutesAsHours,
} from "@/lib/workforce-calc";

test("calculateShiftMinutes handles overnight shifts and breaks", () => {
  const mins = calculateShiftMinutes(
    "2026-12-28T20:00:00Z",
    "2026-12-29T04:00:00Z",
    30
  );
  assert.equal(mins, 450); // 8h - 30m break = 7.5h
  assert.equal(formatMinutesAsHours(mins), "7h 30m");
});

test("calculateOvertimeMinutes only counts minutes above scheduled shift", () => {
  assert.equal(calculateOvertimeMinutes(540, 480), 60);
  assert.equal(calculateOvertimeMinutes(420, 480), 0);
});

test("calculateEmployeePayroll computes exact deterministic salary", () => {
  const res = calculateEmployeePayroll({
    basicSalary: 52000,
    allowances: 5000,
    bonus: 2000,
    workingDaysInMonth: 26,
    presentDays: 26,
    unpaidLeaveDays: 1,
    lateCount: 2,
    latePenaltyPerOccurrence: 250,
    overtimeHours: 4,
    overtimeMultiplier: 1.5,
    advanceDeduction: 3000,
    taxPercent: 0,
  });

  // dailyRate = 52000/26 = 2000, hourlyRate = 250
  // overtimePay = 250 * 1.5 * 4 = 1500
  // grossEarnings = 52000 + 5000 + 2000 + 1500 = 60500
  // totalDeductions = 2000 (unpaid) + 500 (late) + 3000 (advance) = 5500
  // netSalary = 55000
  assert.equal(res.dailyRate, 2000);
  assert.equal(res.hourlyRate, 250);
  assert.equal(res.overtimePay, 1500);
  assert.equal(res.grossEarnings, 60500);
  assert.equal(res.totalDeductions, 5500);
  assert.equal(res.netSalary, 55000);
});
