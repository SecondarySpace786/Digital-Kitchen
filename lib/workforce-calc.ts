/**
 * Pure, deterministic HR, Attendance & Payroll calculation helpers for TableOS Phase 05.
 * Safe to import in both server services and client previews.
 */

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function calculateShiftMinutes(
  clockIn: Date | string,
  clockOut: Date | string | null,
  breakMinutes = 0,
  nowMs = Date.now()
): number {
  const startMs = new Date(clockIn).getTime();
  const endMs = clockOut ? new Date(clockOut).getTime() : nowMs;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return 0;
  const raw = Math.floor((endMs - startMs) / 60_000);
  return Math.max(0, raw - Math.max(0, Math.floor(breakMinutes)));
}

export function calculateOvertimeMinutes(
  actualMinutes: number,
  scheduledMinutes = 480
): number {
  return Math.max(0, Math.floor(actualMinutes) - Math.max(0, Math.floor(scheduledMinutes)));
}

export function formatMinutesAsHours(minutes: number): string {
  const safe = Math.max(0, Math.floor(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}

export interface PayrollCalcInput {
  basicSalary: number;
  allowances?: number;
  bonus?: number;
  workingDaysInMonth?: number;
  presentDays?: number;
  unpaidLeaveDays?: number;
  lateCount?: number;
  latePenaltyPerOccurrence?: number;
  overtimeHours?: number;
  overtimeMultiplier?: number;
  advanceDeduction?: number;
  taxPercent?: number;
}

export interface PayrollCalcResult {
  basicSalary: number;
  dailyRate: number;
  hourlyRate: number;
  earnedBasic: number;
  allowances: number;
  bonus: number;
  overtimePay: number;
  grossEarnings: number;
  absentDeduction: number;
  lateDeduction: number;
  advanceDeduction: number;
  taxDeduction: number;
  totalDeductions: number;
  netSalary: number;
}

export function calculateEmployeePayroll(input: PayrollCalcInput): PayrollCalcResult {
  const basicSalary = Math.max(0, Number(input.basicSalary) || 0);
  const workingDays = Math.max(1, Number(input.workingDaysInMonth) || 26);
  const presentDays =
    input.presentDays !== undefined
      ? Math.max(0, Math.min(workingDays, Number(input.presentDays)))
      : workingDays;
  const unpaidLeaveDays = Math.max(0, Number(input.unpaidLeaveDays) || 0);
  const dailyRate = round2(basicSalary / workingDays);
  const hourlyRate = round2(dailyRate / 8);

  const earnedBasic = round2(Math.min(basicSalary, dailyRate * presentDays));
  const allowances = round2(Math.max(0, Number(input.allowances) || 0));
  const bonus = round2(Math.max(0, Number(input.bonus) || 0));
  const otHours = Math.max(0, Number(input.overtimeHours) || 0);
  const otMult = Math.max(1, Number(input.overtimeMultiplier) || 1.5);
  const overtimePay = round2(hourlyRate * otMult * otHours);

  const grossEarnings = round2(earnedBasic + allowances + bonus + overtimePay);

  const absentDeduction = round2(dailyRate * unpaidLeaveDays);
  const lateDeduction = round2(
    Math.max(0, Number(input.lateCount) || 0) *
      Math.max(0, Number(input.latePenaltyPerOccurrence) || 0)
  );
  const advanceDeduction = round2(Math.max(0, Number(input.advanceDeduction) || 0));
  const taxPercent = Math.max(0, Math.min(100, Number(input.taxPercent) || 0));
  const taxDeduction = round2((grossEarnings * taxPercent) / 100);

  const totalDeductions = round2(
    absentDeduction + lateDeduction + advanceDeduction + taxDeduction
  );
  const netSalary = Math.max(0, round2(grossEarnings - totalDeductions));

  return {
    basicSalary: round2(basicSalary),
    dailyRate,
    hourlyRate,
    earnedBasic,
    allowances,
    bonus,
    overtimePay,
    grossEarnings,
    absentDeduction,
    lateDeduction,
    advanceDeduction,
    taxDeduction,
    totalDeductions,
    netSalary,
  };
}

/**
 * Default baseline monthly salary guide (PKR) when an employee has no explicit salary set yet.
 */
export const DEFAULT_ROLE_BASE_SALARY_PKR: Record<string, number> = {
  OWNER: 0,
  MANAGER: 85000,
  KITCHEN: 55000,
  CASHIER: 48000,
  WAITER: 42000,
  RIDER: 40000,
  RECEPTIONIST: 45000,
  CLEANING: 32000,
  ACCOUNTANT: 75000,
};
