# Phase 03: Finance, Expenses and Profit

**Status:** **Testing** (built, checked on a throwaway local database, awaiting owner review). Nothing is committed or applied to the live database.

## Turn it on

1. **Take a backup** from Settings.
2. Stop the dev server.
3. Apply the tables:

```powershell
pnpm exec prisma db execute --file prisma/phase03.sql --schema prisma/schema.prisma
```

4. Rebuild the client:

```powershell
pnpm exec prisma generate
```

5. Turn on live updates:

```powershell
pnpm db:realtime
```

6. Start the app, open **Finance → Financial Settings**, review the **preview** and press **Activate**.
7. **Record opening balances** (Transactions → Opening balance) for cash and bank. Past records do not contain them.

**Until step 4 is done**, finance pages and backup will fail against the live database.

**Undo:** `prisma/phase03.rollback.sql` removes the finance tables and their data. The `ACCOUNTANT` role value stays (PostgreSQL cannot drop it).

**New environment variables:** none.

## Status by stage

| Stage | Status |
| --- | --- |
| 03-A Ledger engine | **Verified** |
| 03-B Expenses, accounts, cash drawer | **Verified** (no attachments) |
| 03-C Costing and menu profitability | **Verified** |
| 03-D Overview, statements, exports | **Verified** (exports not opened in Excel) |
| 03-E Budgets, alerts, forecasts | **Implemented** |
| 03-F Permissions, realtime, backup, assistant | **Verified**, except realtime delivery (**Blocked** locally) |
| 03-G Demo data and testing | **Verified** |

## Not built yet

1. **Attachments** on expenses (needs private storage).
2. **Emailed or scheduled** reports.
3. **Bank reconciliation** and pending settlement tracking. Only drawer counts are reconciled.
4. **Payroll**: advances, deductions, overtime. Salaries are plain expenses (Phase 05).
5. **Customer credit limits** and a dedicated collections screen.
6. **Clickable and filterable charts**, and a monthly profit chart.
7. **Daily Z-Report** is unchanged; the new Daily Closing report sits beside it.
8. **Branding and logo** on exports. PDF is through the browser's print.
9. **Alerts** show on the overview. Only expense approvals reach the notification bell. No salary-due or ingredient-price alerts.
10. **Input tax** (tax paid on purchases).
11. **Assistant** answers headline figures only.
