# Phase 09 Audit Report: Business Intelligence and Advanced Analytics

**Date**: 1 January 2027. **Base**: commit `3a7e78d`. **Design notes**: [PHASE_09_IMPLEMENTATION.md](PHASE_09_IMPLEMENTATION.md). **Formulas**: [ANALYTICS_METRICS.md](ANALYTICS_METRICS.md)

## Summary

1. The first implementation showed **wrong money figures**: refunds were always zero, unserved orders counted as sales, and food cost was never read.
2. Phase 09 was **rebuilt** on one shared calculation for every screen, file and scheduled report.
3. The given financial example matches: **93,000 net, 53,000 gross, 33,000 operating, 56.99%**, with and without the finance module.
4. **377 unit tests and 257 integration tests pass**, on isolated local databases with made-up data.
5. The live Neon database was **not read and not changed**. No real email, WhatsApp message, payment or refund was made.
6. **Not verified**: Vercel, Neon, real email and WhatsApp delivery, real phones.
7. **Before saving works**, the script in Section F must be applied. Until then all pages still calculate.

![Executive dashboard](screenshots/phase09/executive-dashboard.jpg)

---

## A. Review of the first implementation

### A1. Correct

1. **Formulas for single cases**: price simulator, break-even, ingredient price change.
2. **Menu group names** and the 70% popularity rule.
3. **Protection of CSV files** against spreadsheet formulas.
4. Queries were limited to **one restaurant**.

### A2. Incomplete

1. **Targets** covered few figures, ignored their dates ("days left" was always 10) and could not be edited or deleted.
2. **Saved reports** stored only a name. They could not be opened.
3. **Alerts** could not be reviewed.
4. **Tests**: 6 unit tests, none with a database. The document still said "Implemented & Verified".

### A3. Missing

1. **Gross and operating profit** from real costs, cost analysis, cash flow.
2. **PDF and Excel**, scheduled reports, export history, report builder.
3. **Customers, workforce, kitchen, tables, delivery, loyalty and campaign** analysis.
4. **Opening the records** behind a figure, live updates, tabs with their own address.
5. **Saved scenarios**, kitchen plan, smart insights, health history.
6. **Demo data, backup and restore** for analytics.

### A4. Incorrect calculations

1. **Refunds** were fixed at 0.
2. **Net sales** counted orders that were never served, by the time they were placed.
3. **Expenses** included waiting and rejected ones.
4. **Dish cost** was always empty, so every dish said "insufficient data".
5. **Days and hours** used UTC, not the restaurant's time zone.
6. **Health score** used a fixed 78 for delivery and an invented retention factor of 1.4.
7. **Forecast "test"** measured itself on days it had already seen, and skipped days without sales.

### A5. Incorrect connections

1. **Complaints** came from the text of old service requests, not from the complaint module.
2. **Other modules disagreed** with each other: Z-report, sales tables, order-type chart and menu profit each used another rule.
3. **Finance** (older than this phase): giving back a prepaid or later cancelled order lowered net sales a second time.
4. **Settings** were saved without checks into a field shared with other features.
5. **Profit** was shown without checking for finance rights.

### A6. Visual problems

1. One long page with seven tabs. Refresh always returned to the first tab.
2. No empty, error or "estimate" states.

---

## B. Changes made

### B1. Bugs fixed

1. All points of **A4 and A5**.
2. **Server freeze** (older than this phase): opening the main dashboard could block the server for 22 to 25 seconds. The inventory panel took **12,824 ms and now takes 388 ms**, with the same result.
3. **Imported dishes** were all "too new to judge". Their first sale now counts.
4. **Health history** started at the account's creation. It now starts at the first sale.
5. **Shares of a negative total** and **goals below 0%** are no longer shown.
6. **Printing** showed 0 on cards further down the page.
7. **PDF**: headings were partly covered, the key figures came last, and an empty period filled two pages with zeros.
8. **Phones of 320 px**: the header was 1 px too wide after a shift passed one hour.
9. **Rider cash alerts** were visible to waiters. They now need the right to settle rider cash.

### B2. Features completed

1. **Seven pages, 38 tabs** under Reports & Analytics:

```
Business Overview     dashboard, health, insights, targets, forecast
Sales & Orders        overview, orders, payments, peak hours, Z-report, comparisons
Profit & Loss         overview, income, costs, cash flow, break-even, simulator
Menu Intelligence     dishes, engineering, categories, combos, recipes, price simulator
Operations            inventory, suppliers, kitchen, staff, delivery, tables
Customers & Marketing customers, retention, loyalty, campaigns, complaints
Custom Reports        builder, saved, scheduled, history
```

2. **Records behind a figure** open from cards, charts and tables.
3. **Simulators**: save, copy, reset, compare, PDF. They cannot change the menu.
4. **Report builder**, saved and scheduled reports, PDF, Excel, CSV and print.
5. **Alerts** with limits, evidence, review steps and notes.
6. **Demo year** with 14 controls, and **backup and restore**.

### B3. Formulas corrected

1. **Sale date** is the time an order was served.
2. **Refunds** lower sales once, without tax, on the day the money went back.
3. **Cost of goods** is what stock really used, at the cost of that day. Purchases are not a cost.
4. **Net profit** says "Estimated" while records are missing.

### B4. Database, speed and rights

1. **8 new tables**. No existing table was changed.
2. **Repeated loading** of a tab after opening was removed.
3. **One list of rights per tab** is used by menu, page, API, files and schedules.
4. **Wages** show only to people with finance rights.

### B5. Rules to confirm

1. A **night shift** counts on the calendar day of each order, as in Finance.
2. **Service charge and delivery fee** are part of net sales. **Tax and tips** are not.
3. **Health weights and limits** are starting points, not an industry standard.
4. **Rider pay, waste and cash shortages** are operating expenses.

---

## C. Feature matrix

| Feature | Before | Issue | Change | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| **Navigation** | One page | No addresses, no pages | 7 pages, 38 tabs | Browser, unit | Implemented and Verified |
| **Executive dashboard** | Partial | Wrong sales, no profit | 24 figures with trend and records | Browser, database | Fixed and Verified |
| **Financial accuracy** | Wrong | Refunds 0, no cost | Shared profit calculation | Given example | Fixed and Verified |
| **Reconciliation** | Missing | Modules disagreed | Shared rules, check table | Database | Implemented and Verified |
| **Sales analytics** | Partial | UTC, unserved orders | Six tabs | Database, browser | Fixed and Verified |
| **Peak hours** | Partial | UTC, totals only | Averages per weekday | Unit, browser | Fixed and Verified |
| **Menu engineering** | Not working | No cost | Real cost, reasons, rules | Unit, database | Fixed and Verified |
| **Dish and combo profit** | Missing | | Cost per dish and combo | Database | Implemented and Verified |
| **Profit simulator** | Partial | Not saved | Save, copy, compare, PDF | Unit, browser | Fixed and Verified |
| **Ingredient impact** | Partial | One case | All dishes of an ingredient | Unit, database | Fixed and Verified |
| **Break-even** | Partial | One product | Several products, target profit | Unit, browser | Fixed and Verified |
| **Forecast** | Wrong test | Tested on known days | Tested on later days, with yardstick | Unit, database | Fixed and Verified |
| **Kitchen plan** | Missing | | Needed, usable, short, draft order | Unit, database | Implemented and Verified |
| **Inventory, suppliers** | Missing | | Two tabs | Database, browser | Implemented and Verified |
| **Customers, retention** | Missing | | Two tabs | Database, browser | Implemented and Verified |
| **Workforce** | Missing | | Hours, wages, attendance | Database, browser | Implemented and Verified |
| **Kitchen, tables** | Missing | | Two tabs | Database, browser | Implemented and Verified |
| **Delivery** | Fixed number | Invented 78 | From delivery records | Database, browser | Fixed and Verified |
| **Loyalty, marketing** | Missing | | Two tabs, linked sales | Database, browser | Implemented and Verified |
| **Complaints** | Wrong source | Old requests | From the complaint module | Database | Fixed and Verified |
| **Alerts** | Partial | No review | 12 rules, steps, notes | Unit, database, browser | Fixed and Verified |
| **Health score** | Invented parts | Fixed values | Real figures, own weights | Unit, database | Fixed and Verified |
| **Insights** | Missing | | Rules with evidence | Database, browser | Implemented and Verified |
| **Targets** | Partial | Dates ignored | Full dates, edit, delete | Unit, database, browser | Fixed and Verified |
| **Report builder** | Name only | Could not open | 12 data sets, fixed list | Unit, database, browser | Fixed and Verified |
| **Scheduled reports** | Missing | | Daily, weekly, monthly | Database, **test mail only** | Implemented and Verified |
| **Real email and WhatsApp** | Missing | | Uses existing senders | None | Implemented but Unverified |
| **PDF, Excel, CSV** | CSV | | Three formats and print | 19 files opened | Implemented and Verified |
| **Urdu in PDF** | Missing | Font has no Urdu | CSV, Excel and print work | Unit | Partially Completed |
| **Live updates** | Missing | | 10 kinds of record | Two sessions | Implemented and Verified |
| **Demo year** | Missing | | 12 months, 14 controls | Database, browser | Implemented and Verified |
| **Backup and restore** | Missing | | Own module | Database | Implemented and Verified |
| **Roles** | One right | Profit open | Rights per tab | Browser, API, database | Fixed and Verified |
| **Neon and Vercel** | Unknown | No permission to test | | None | Not Tested |

---

## D. Financial accuracy

### D1. The given example

| Figure | Expected | Application | Difference |
| --- | --- | --- | --- |
| **Gross sales** | 100,000 | 100,000 | 0 |
| **Discounts** | 5,000 | 5,000 | 0 |
| **Refunds** | 2,000 | 2,000 | 0 |
| **Net sales** | 93,000 | 93,000 | 0 |
| **Cost of goods** | 40,000 | 40,000 | 0 |
| **Gross profit** | 53,000 | 53,000 | 0 |
| **Operating expenses** | 20,000 | 20,000 | 0 |
| **Operating profit** | 33,000 | 33,000 | 0 |
| **Gross margin** | 56.99% | 56.99% | 0 |

Tested **three times**: without the finance module, with it, and with books opened in the middle of the month.

### D2. Other given examples

| Example | Expected | Application |
| --- | --- | --- |
| **Growth** 100,000 to 125,000 | 25% | 25% |
| **Price** 1,200 to 1,350, cost 550 | 54.17% to 59.26% | Same |
| **75 portions** instead of 100 | −5,000 | −5,000 |
| **Chicken** 700 to 850 per kg, 150 g | +22.50 | +22.50 |
| **Break-even** 300,000, 1,000, 600 | 750 units | 750 units |
| **With profit** 100,000 | 1,000 units | 1,000 units |
| **Target** 1,450,000 of 2,000,000 | 72.5% | 72.5% |
| **Kitchen** 100 burgers, 9 kg usable | 6 kg short | 6 kg short |

### D3. Final reconciliation

1. The page **Profit & Loss > Profit Overview** compares sales, discounts, refunds, food cost, waste, expenses, payments and profit between modules.
2. On the **demo year** every line agreed with **difference 0**.
3. **Normal differences** are named on the screen, for example bills paid on another day.

### D4. Double counting

1. **Cash on delivery** is one sale. Handing it in is a transfer.
2. **Purchases** are not a cost until the food is used.
3. **Tips and tax** are not income.
4. **Free dishes** count their cost, not a sale.
5. **Refunds** never create an expense as well.

### D5. Remaining assumptions

1. **Card fees** count only when entered as an expense.
2. Portions **without a stock record** use today's recipe cost and are labelled as an estimate.
3. Ask your **accountant** to confirm the rules in B5.

---

## E. Test results

### E1. Totals of the last runs

| Check | Total | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| **Unit tests** | 377 | 377 | 0 | 0 |
| **Integration tests**, 20 suites | 257 | 257 | 0 | 0 |
| **All tabs at 8 widths**, 320 to 1920 px | 38 | 38 | 0 | 0 |
| **All tabs in dark mode**, 1366 and 390 px | 38 | 38 | 0 | 0 |
| **Exported files** | 19 | 19 | 0 | 0 |
| **Live update kinds** | 10 | 10 | 0 | 0 |
| **Types, production build** | 2 | 2 | 0 | 0 |
| **Lint** | | | **2 older errors** | |

1. After the last visual fixes, all tabs were checked again at 320, 768 and 1366 px.
2. In **dark mode** one tab first ran into the time limit while three browsers worked at once. Alone it passed.
3. The **lint errors** are in `ShiftClockPill.tsx` and `AiSettingsPanel.tsx`, not part of this phase.

### E2. Forecast accuracy, demo year

1. **Typical error**: 28.62% per day.
2. **Simply repeating last week**: 37.12%.
3. **Average miss**: PKR 17,322 a day.
4. These are **made-up data**. Your own error is shown on the page once enough days exist.

### E3. Speed

Calculation time for **six months, 6,083 orders** in the restaurant, one user, local database:

| Tab | Time |
| --- | --- |
| **Executive dashboard** | 1.9 s |
| **Health score** with six earlier periods | 3.2 s |
| **Insights** | 1.9 s |
| **Forecast** | 0.7 s |
| **Profit overview** | 1.9 s |
| **Staff** | 2.0 s |
| **Sales tabs** | 0.1 to 0.5 s |
| **Menu tabs** | 0.4 to 0.7 s |
| **All others** | below 1.6 s |

1. **Forecast** was 3.7 s before.
2. The local database answers **one question at a time**. Neon will behave differently and was not measured.

### E4. Live updates between two people

Time from saving a record until the second person sees the new figure:

| Record | Time |
| --- | --- |
| **Completed order** | 1.1 s |
| **Payment** | 0.9 s |
| **Refund** | 1.3 s |
| **Expense** | 1.5 s |
| **Payroll** | 1.3 s |
| **Stock** | 0.7 s |
| **Food waste** | 0.6 s |
| **Delivery completed** | 1.4 s |
| **Points used** | 0.7 s |
| **Complaint** | 0.7 s |

### E5. Files

1. **Checked in every PDF**: restaurant, title, dates, currency, time stamp, page numbers. Two were also checked **by eye**.
2. **Excel** keeps numbers as numbers. **CSV** opens with correct letters.
3. **Tested content**: several pages, long names, negative and decimal amounts, empty periods, Urdu in CSV and Excel.

### E6. Roles

| Role | Sees |
| --- | --- |
| **Owner, Manager** | Everything |
| **Accountant** | Sales, profit, menu, stock costs. **No** customers, staff or delivery tabs |
| **Waiter, Kitchen, Cashier, Receptionist, Rider** | Nothing. Page and API refuse |

1. **Marketing, HR, kitchen manager and custom roles** are own roles in this app. They were tested by their **rights** in database tests, not in the browser.
2. A person who **loses a right** stops getting the scheduled report.

### E7. Backup, demo, build

1. **Backup**: 23 of 23. Reports and goals come back. Schedules return **paused**, and nothing old is sent.
2. **Demo**: 12 of 12. No other restaurant was touched.
3. **Production build**: passes.

---

## F. Database status

1. **Prisma schema**: valid, and it matches `prisma/phase09.sql`.
2. **Missing on live**: 8 tables: `AnalyticsSettings`, `SavedReport`, `BusinessTarget`, `SavedScenario`, `BusinessAlert`, `ReportSchedule`, `ReportRun`, `ReportExport`. No missing columns.
3. **Live database**: not read and not changed. It is **unknown** whether Phases 06 to 08 were applied there.
4. **Kept**: every order, payment, expense and account. Goals and report names of the first version are **taken over once**.
5. **Not carried over**: old reports by category or product. Build them again.

### F1. Steps for you

1. **Back up**: create a Neon branch or a full backup.
2. **Check** what exists, in the Neon SQL editor:

```sql
SELECT to_regclass('"ServiceRecovery"') AS phase06, to_regclass('"LoyaltyProgram"') AS phase07, to_regclass('"DeliveryJob"') AS phase08, to_regclass('"SavedReport"') AS phase09;
SELECT (SELECT COUNT(*) FROM "Order") AS orders, (SELECT COUNT(*) FROM "Payment") AS payments, (SELECT COUNT(*) FROM "Expense") AS expenses;
```

3. If `phase06`, `phase07` or `phase08` is empty, apply those files **first, in order**. See [PHASE_08_AUDIT_REPORT.md](PHASE_08_AUDIT_REPORT.md), Section F.
4. Apply Phase 09:

```powershell
pnpm exec prisma db execute --file prisma/phase09.sql --schema prisma/schema.prisma
```

5. Update the live-update triggers:

```powershell
pnpm db:realtime
```

6. **Verify**: run step 2 again. `phase09` must show a name. **The three counts must be the same.**

### F2. Undo

1. `prisma/phase09.rollback.sql` removes the 8 new tables. It **deletes saved reports, goals, scenarios, alerts and schedules**, so back up first.
2. Orders, payments and accounts stay.
3. **Never use** `migrate reset`, `--force-reset` or `--accept-data-loss`.

---

## G. Remaining issues

### Critical

1. None found in local testing.

### High

1. **Database script** is not applied. Saving and schedules stay off until then.
2. **Nothing was tested on Vercel or Neon.** Use a preview with a Neon branch first.
3. **No automatic checks**: there is no CI and no pre-commit hook. Set up lint, types, tests, **secret scanning** and **dependency audit**.

### Medium

1. **Scheduled reports** are sent near the chosen hour only while someone uses the app. Otherwise the daily job sends them at **04:30 UTC**, 09:30 in Pakistan.
2. **`CRON_SECRET`** must be set in Vercel.
3. **Email and WhatsApp**: check the sender domain and the approved template.
4. **Health score** over six months takes about 3 seconds.
5. **Accounting rules** in B5 need your confirmation.

### Low

1. **Urdu in PDF** is not possible with the built-in font. Use print, Excel or CSV.
2. **Holidays and events** are unknown to the forecast unless you mark the days.
3. **Wide tables** scroll sideways on phones and small laptops.
4. **Two older ESLint errors**, see E1.
5. **Demo banner in dark mode**: the text "Return to my restaurant" is hard to read. Older than this phase.

---

## H. Readiness

| Area | Assessment | Reason |
| --- | --- | --- |
| **Executive Dashboard** | Ready for preview | Figures match the records |
| **Financial Analytics** | Ready for preview | Given example matches. Confirm B5 |
| **Sales Analytics** | Ready for preview | Time zone and refunds tested |
| **Menu Engineering** | Ready for preview | Needs recipes for real costs |
| **Profit Simulator** | Ready for preview | Never changes the menu |
| **Forecasting** | Ready for preview | Needs 21 to 56 days of sales |
| **Kitchen Preparation Planner** | Ready for preview | Creates drafts only |
| **Inventory Analytics** | Ready for preview | Matches inventory |
| **Customer Analytics** | Ready for preview | Names need customer rights |
| **Workforce Analytics** | Ready for preview | Wages protected |
| **Delivery Analytics** | Ready for preview | From delivery records |
| **Marketing Analytics** | Ready for preview | Shows links, not proof of cause |
| **Business Health Score** | Ready for preview | Set your own limits |
| **Custom Reports** | Ready for preview | Fixed list, no free queries |
| **Scheduled Reports** | Partly ready | **Real sending not tested** |
| **Demo Simulation** | Ready for preview | Real restaurant untouched |
| **Production Deployment** | **Not ready** | G, High 1 to 3 |
| **Readiness to begin Phase 10** | After G, High 1 to 3 | Phase 10 was not started |

### H1. Check it yourself, in a preview

1. **Profit & Loss > Profit Overview**: read the table "Do the figures agree". Every difference must be explained.
2. Compare **one day** in Sales & Orders with your own till report.
3. Open the **records** behind Refunds and Total expenses.
4. **Menu Engineering**: check three dishes whose cost you know.
5. Export a month as **PDF and Excel**.
6. Schedule a report **to yourself** and open the message.
7. Log in as a **waiter**. Reports & Analytics must not appear.
8. In Vercel, open **Cron Jobs** and run `/api/cron/reports` once. It must answer 200.
