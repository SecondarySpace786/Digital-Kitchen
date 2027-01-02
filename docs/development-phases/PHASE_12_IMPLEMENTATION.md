# Phase 12: Multi-Branch Management & Head Office

**State:** built and tested **locally**. **Not** deployed or applied to the live database.
**Audited afterwards:** 53 faults were found and repaired, see [PHASE_12_AUDIT_REPORT.md](../audit-reports/PHASE_12_AUDIT_REPORT.md). Its numbers replace those in section 4.
How it is built: [MULTI_BRANCH_ARCHITECTURE.md](../architecture/MULTI_BRANCH_ARCHITECTURE.md).

## 1. Stages

| Stage | Content | State |
| --- | --- | --- |
| 12.1 | Organizations, migration, existing data | **Done** |
| 12.2 | Branches, branch switcher, roles | **Done** |
| 12.3 | Orders, kitchen, tables, QR, bookings per branch | **Done** |
| 12.4 | Shared menu, warehouse, transfers, purchasing | **Done** |
| 12.5 | Combined finance, staff, payroll | **Done** |
| 12.6 | Customers, complaints, points, delivery, campaigns | **Done** |
| 12.7 | Comparison, assistant, Hub, branch health | **Done** |
| 12.8 | Demo, backup, speed, final checks | **Done**, see section 5 for what is open |

## 2. What was built

| Area | Result |
| --- | --- |
| **Head Office menu** | One group in the sidebar with 16 pages. Visible only with the right role |
| **Branches** | Add with a guided form, copy the set-up (never history, stock or payments), close, suspend, plan, archive. No branch is deleted |
| **Switcher** | Search, city, status, recent branches. Each browser tab keeps its own branch. Warns about unsaved work |
| **Roles** | 15 roles for all, chosen or regional branches, also temporary |
| **Shared menu** | Preview, publish, planned changes, price changes, own prices kept, full history |
| **Shared settings** | Free, shared or locked: tax, service charge, receipts, payment methods, hours, bookings, guest features, alerts |
| **Warehouse and transfers** | Ask, approve, send, receive, damaged, missing, returned. Printable papers |
| **Purchasing** | Requests of several branches become one order. Every quantity keeps its branch |
| **Finance** | Profit, balance sheet, cash flow, budgets, payroll. PDF, Excel, CSV, print |
| **Customers** | Joined by verified contact only, after the owner allows it. Complaints seen across branches |
| **Points** | Per branch, chosen branches or all |
| **Delivery** | Branch suggestion for guests by time, distance or fee. Moving an unpaid order |
| **Campaigns** | One campaign for several branches. Each person is reached once |
| **Comparison and health** | Ranking with its own measures, last contact, Hub state, alerts without repeats |
| **Assistant** | Questions about branches. It suggests transfers and never makes them |
| **Backup** | Whole organization, chosen branches or set-up only |
| **Demo** | Five branches, a warehouse and seven situations. Messages of demo branches are held back |

## 3. Database

Migration `20270104090000_add_organizations`: **17 new tables**, no change to an existing table or row.

| Rehearsal on a local copy | Result |
| --- | --- |
| Empty database | Complete |
| **Phase 11.5** with 7 restaurants, 63,747 records | Complete. Every total **identical** |
| **Phase 11** with the same history (two updates waiting) | Complete. Every total **identical** |
| Half applied by hand | Refused and undone. Works after the stray table is removed |
| A busy table | Stops after 5 seconds, leaves nothing behind, second try works |
| `rollback.sql` without new data | Works. Every total **identical** |
| `rollback.sql` with new data | **Refuses**, so nothing is lost |

1. Time: about **3 seconds**. No downtime is expected.
2. **Lock:** new orders and sign-ins may wait for a moment while links to `Restaurant`, `User` and `Customer` are made. Choose a quiet hour.

## 4. Tests

Everything ran on **local** databases on 2 January 2027. No test reached a live service.

| Check | Result |
| --- | --- |
| Unit tests | **602** of 602 |
| Integration, 39 suites | **449** of 449 |
| Local Hub, 6 suites with a real Hub process | **62** of 62 |
| ESLint, TypeScript, Prisma validation | No errors, no warnings |
| Production build | Succeeded |
| Browser | All 16 head office pages, 8 widths from 320 to 1920 |

1. Two tests failed in the first full run and were put right. The **undo** test did not know the new migration. The **installer** test ran out of time while the PC was overloaded; alone and in the full Hub run it passed.
2. Checked **by hand** in the browser: switching, two tabs in two branches, a transfer from request to receipt, adding a branch, moving an order, the phone menu, and the pages that a waiter, an accountant and a regional manager can open.

### Speed

Measured with **2,000 orders per branch** on one PC, database on the same PC. Middle value, and database queries per page.

| Page | 1 branch | 10 | 25 | 50 | 100 |
| --- | --- | --- | --- | --- | --- |
| Open a branch | 12 ms, 13 | 9 ms, 13 | 24 ms, 13 | 42 ms, 13 | 26 ms, 13 |
| Overview, today | 36 ms, 48 | 78 ms, 48 | 0.3 s, 48 | 0.4 s, 48 | 1.1 s, 49 |
| Overview, 30 days | 38 ms, 48 | 0.3 s, 48 | 0.9 s, 95 | 2.0 s, 234 | **4.4 s**, 420 |
| Comparison, month | 14 ms, 27 | 51 ms, 27 | 0.2 s, 73 | 0.3 s, 27 | 0.8 s, 28 |
| Balance sheet | 70 ms, 40 | 0.4 s, 370 | 0.7 s, 4 | 0.9 s, 96 | **3.8 s**, 202 |
| Branch health | 4 ms, 13 | 14 ms, 13 | 54 ms, 13 | 0.1 s, 13 | 0.3 s, 13 |
| Ten overviews at once | 0.2 s | 0.5 s | 2.7 s | 6.5 s | **16 s** |

1. Columns 1 and 10 are from **before** two improvements, 25 to 100 from after them. The balance sheet of 100 branches went from **3,702** queries to **202**, and people who ask at the same time now share the work (40 s before, 16 s after).
2. **Up to 25 branches** pages open in about a second. **Above 50**, profit pages are slow: daily totals stored ahead of time would be the next step.
3. Times on Neon and Vercel will **differ**. Browser memory was not measured.

## 5. What is not finished or not proven

| Item | State |
| --- | --- |
| Shared settings for branding, delivery charges, loyalty rules, stock rules, kitchen and offline rules | **Partly:** copied when a branch is added, then kept per branch |
| Real restaurants, real Hubs in two buildings | **Needs a manual test** |
| Real phones, tablets and printers | **Needs a manual test.** Widths were checked in a browser |
| Real WhatsApp and email to branch customers | **Needs your providers.** Tests never contact anybody |
| Map distances | Need the coordinates of each branch, entered by you |
| Gemini answers about branches | Tested with a **stand-in**, not with the paid service |
| Branches with different currencies | Combined figures are **refused** |

## 6. Release steps

Everything here is for **later**, after your review. The app works with and without the new tables, so the **database goes first**.

1. In Neon, make a backup branch named `before-phase-12`.
2. Look at what waits. This changes nothing:

```powershell
pnpm db:deploy
```

3. Save the present totals:

```powershell
pnpm db:verify --save before.json
```

4. Apply. Take the **target** from the output of step 2:

```powershell
pnpm db:deploy --confirm <target> --backup before-phase-12
```

5. Check, compare and remove the file with totals:

```powershell
pnpm db:check
```

```powershell
pnpm db:verify --against before.json
```

```powershell
Remove-Item before.json
```

6. Wait for a **green** CI run, then publish the app.
7. Sign in, open **Head Office, Branches** and check that your restaurant is the main branch.
8. Add **one** branch, make one small test order there, and compare the overview.

The live database is still at **Phase 11**, so step 2 lists **both** updates and step 4 applies them in order. It runs PostgreSQL **18**: rehearse on a Neon branch first, see section 15 of the audit report.

## 7. Going back

1. **App:** publish the former version. It ignores the new tables.
2. **Database, only if no branch was added:** first the former app, then:

```powershell
pnpm exec prisma db execute --file prisma/migrations/20270104090000_add_organizations/rollback.sql --schema prisma/schema.prisma
```

3. **Branches already in use:** keep the tables. Restoring the Neon backup loses everything saved after it, so it is the **last** resort.
