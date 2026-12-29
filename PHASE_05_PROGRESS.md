# PHASE_05_PROGRESS.md — Workforce, HR & Payroll Management

## Status: Implemented & Verified

| Stage | Status | Notes |
| :--- | :--- | :--- |
| 05.1 Audit & Architecture | Verified | Reuses `User`, `StaffShift`, `StaffActivityLog`, `CustomRole`, and private document storage |
| 05.2 Workforce Overview | Implemented | Live KPIs, On Shift, Present/Absent, Monthly Payroll estimate, Live Team, Role Distribution |
| 05.3 Attendance & Shifts | Implemented | 30-day shift logs, overnight shift duration calculation, overtime detection, CSV export |
| 05.4 Duty Schedule | Implemented | Weekly schedules derived from `User.workProfile.schedule` |
| 05.5 Payroll & Payslips | Implemented | Pure deterministic engine (`lib/workforce-calc.ts`), overtime 1.5x, printable payslip modal, CSV export |
| 05.6 Tasks, Leave & Announcements | Implemented | Persisted via `StaffActivityLog` via `POST /api/workforce` |
| 05.7 HR Documents Vault | Implemented | Unified CV & supporting docs viewer with authenticated Preview & Download |
| 05.8 Navigation & RBAC | Implemented | `Workforce` sidebar group, exact-root matching in `lib/nav-match.ts`, `OWNER`/`MANAGER`/`ACCOUNTANT` access |
| 05.9 Automated Tests & Build | Verified | Unit tests + `tsc --noEmit` + `next build` |
