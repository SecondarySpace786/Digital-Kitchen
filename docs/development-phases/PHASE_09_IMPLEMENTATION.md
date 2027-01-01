# Phase 09 Design Notes: Business Analytics

Results and remaining issues: [PHASE_09_AUDIT_REPORT.md](PHASE_09_AUDIT_REPORT.md). Formulas: [ANALYTICS_METRICS.md](ANALYTICS_METRICS.md).

## 1. How a figure reaches the user

```
records / ledger
      │
      ▼
services/analytics/*.service.ts      one function per figure
      │
      ▼
services/analytics/sheets/*.ts       one "Sheet" per tab: cards, charts, tables
      │
      ├──► screen          /dashboard/analytics/...?tab=
      ├──► PDF, Excel, CSV
      ├──► saved reports
      └──► scheduled reports
```

**Rule**: a figure is calculated in one place. Screens and files only show it.

## 2. Where things are

1. **Pure rules** without database: `lib/analytics/` (simulator, forecast, health, menu groups, targets, alert rules, schedule dates).
2. **Queries**: `services/analytics/`. **Every query is limited to one restaurant.**
3. **Sheets**: `services/analytics/sheets/`. A new tab needs an entry in `lib/analytics/pages.ts` and one sheet builder.
4. **API**: `/api/analytics/sheet`, `/api/analytics/export`, `/api/analytics/[resource]`, `/api/cron/reports`.
5. **Screens**: `features/analytics/`.

## 3. Decisions

1. **Ledger first**: from the day the books were opened, profit comes from Finance. Before that day the same rules are applied to the records.
2. **Rights per tab**: `lib/analytics/pages.ts` names the right each tab needs. Menu, page, API, files and schedules all read it from there.
3. **Saved reports** store choices, never results. Rights are checked again at every opening.
4. **Report builder** accepts only names from a fixed list. A browser can never send a query.
5. **Schedules** are built with the rights of **each recipient**. A period is sent once. An interrupted sending is marked **unclear** and not repeated.
6. **Restored schedules** are paused and have no recipients.
7. **Forecast** is plain statistics, tested on past days. **No AI service** is used.
8. **Without the new tables** every page still calculates. Only saving is off, with a notice.
9. **Live updates** use the existing triggers. A change makes open screens load again; no figures travel in the message.

## 4. Database

1. **New tables**: `AnalyticsSettings`, `SavedReport`, `BusinessTarget`, `SavedScenario`, `BusinessAlert`, `ReportSchedule`, `ReportRun`, `ReportExport`.
2. **Script**: `prisma/phase09.sql`. **Undo**: `prisma/phase09.rollback.sql`.
3. No existing table or column is changed.

## 5. Tests

```powershell
pnpm test
```

The tests in `tests/integration/` need `BACKUP_TEST_DATABASE_URL`. It must point to an **empty local database, never to Neon**.
