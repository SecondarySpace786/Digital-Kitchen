# Phase 02.5 Audit Report

## 1. Verdict on the earlier implementation

It was an **unsafe prototype**, not a finished phase.

1. **Data loss:** the demo was identified only by the slug `tableos-demo`. A real restaurant with that slug would have been wiped by **Reset**.
2. **Cross-tenant:** one shared demo; any owner could view, generate or reset it.
3. **Shared password:** every demo staff account, including Manager, used PIN `246810`.
4. **No switching:** nobody could actually enter the demo or return.
5. **Broken inventory:** wrong field names made the whole step fail, and the error was swallowed.
6. **Unlinked data:** random table states, deliveries on non-delivery orders, loyalty points with no history.
7. **Simulation** wrote statuses directly, skipping stock, payments and sessions.
8. **No tests**, no demo inbox, email sandbox not connected.

## 2. What was rebuilt or added

1. One demo workspace **per owner**, identified by a database row.
2. Real **role sign-ins** with no password, and a safe return.
3. Central **sandbox** for email, WhatsApp and online checkout.
4. Deterministic **generators** with a module registry.
5. **Simulation** and 28 **scenarios** that call the normal business services.
6. New control panel and banner in the existing design.

**Database:** two new tables (`DemoWorkspace`, `DemoMessage`), with rollback. No existing table changes.

**Also touched:** `lib/bill-totals.ts` now holds the guest bill calculation, shared with the generator.

## 3. Verification

| Check | Result |
| --- | --- |
| `prisma validate`, `tsc`, `next build` | Pass |
| Unit tests | 94 pass |
| End-to-end scenarios against the built app | 119 of 119 pass on the final code |
| `pnpm lint` | **Fails** on 6 older errors in `ShiftClockPill.tsx`, `GuestAiMenuChat.tsx`, `AiSettingsPanel.tsx` |
| Browser: panel, generate, enter, switch, return, mobile, dark | Pass, no console errors seen |

**Covered end to end:** isolation between two owners, unchanged real records, refused direct and forged sign-ins, role restrictions, QR order to clean table, stock deducted once, concurrent ticks, stop, reset, delete, demo backup refused.

## 4. Requirement coverage

| Area | Status |
| --- | --- |
| Data protection and tenant isolation | **Verified** |
| Workspace, generate, reset, delete | **Verified** |
| Selected modules, custom counts | **Verified** (limits and one module) |
| Role testing and switching | **Verified** for access; not every button of every role |
| Customer journey | **Verified** by API; guest menu screen not clicked through |
| Simulation start, pause, resume, stop, limits | **Verified**; server restart not exercised |
| 28 scenarios | **Run without errors**; each screen's end state not individually checked |
| Demo inbox and sandbox | **Verified** |
| Backup refusal into real restaurant | **Verified** |
| ZIP, encrypted, CSV, selective and merge backups of the demo | **Untested** |
| Realtime push latency | **Blocked**: the test database has no `LISTEN/NOTIFY` |
| Performance on Neon or Vercel | **Untested** |
| Employee pictures, documents and CVs | **Missing** |
| Expenses, finance, review replies, complaint records | **Not applicable** (no such module) |

## 5. Limitations and next steps

1. **Large preset** took 230 s locally. Hosting with a short function limit will time out; nothing is left half-written.
2. **Realtime:** the app falls back to a 15 s refresh. Measure push latency on a real Postgres.
3. The **simulation** needs an open page; there is no background worker.
4. **Add records** creates today's activity through the live flow, not backdated history.
5. Files **uploaded** inside the demo are not deleted by reset.
6. Demo restaurants appear in the **platform admin** lists.
7. Refunds exist only as historical records; there is no refund action to simulate.
8. **No CI or pre-commit checks** exist. Recommended: lint, type check, tests and secret scanning.
