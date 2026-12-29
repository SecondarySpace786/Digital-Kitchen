# PAYROLL_CALCULATIONS.md

Pure deterministic formulas implemented in `lib/workforce-calc.ts` and covered by `tests/workforce-calc.test.ts`:

- **Daily Rate:** `basicSalary / workingDaysInMonth` (default `26`)
- **Hourly Rate:** `dailyRate / 8`
- **Overtime Pay:** `hourlyRate * overtimeMultiplier * overtimeHours` (default `1.5x`)
- **Gross Earnings:** `earnedBasic + allowances + bonus + overtimePay`
- **Total Deductions:** `absentDeduction + lateDeduction + advanceDeduction + taxDeduction`
- **Net Payable:** `max(0, grossEarnings - totalDeductions)`
