# Phase 12 Audit Report: Multi-Branch Management

Independent audit of commit `2f0d038`, and what was repaired after it. Date: **2 January 2027**.
Earlier report: [PHASE_12_IMPLEMENTATION.md](../development-phases/PHASE_12_IMPLEMENTATION.md).

## 1. Executive Summary

1. The **design holds**: one branch is one restaurant, every request is checked against one branch, and the migration changes **no existing row**.
2. The audit found **53 faults** that the earlier tests did not see. **Six were critical**. All 53 are repaired.
3. **612** unit tests and **580** integration tests in **50** suites pass. None was skipped, switched off or weakened.
4. **Nothing** was deployed, published, committed or applied to the live database.
5. **Important:** the live database is still at **Phase 11**. **Two** updates wait, Phase 11.5 **and** Phase 12. It also runs PostgreSQL **18.7**, while every rehearsal ran on **17**.

```
proven here                                     still needs you
real app, real Hub programs, real PostgreSQL 17,  ->  PostgreSQL 18 rehearsal, real phones and
built production version, one Windows computer        printers, two buildings, WhatsApp, email, Gemini
```

## 2. Requirement Matrix

| # | Requirement | State after the audit | Evidence |
| --- | --- | --- | --- |
| 1 | Organizations, branches, warehouse | **Fully** | `organization-branches`, `-practical` |
| 2 | Migration without loss | **Fully** on PostgreSQL 17. **Unverified** on 18 | Section 4 |
| 3 | Isolation of organizations and branches | **Fully**, after repair | `organization-access`, 108 write routes over HTTP |
| 4 | 15 roles, temporary and regional rights | **Fully**, after repair | `-access`, `-practical` |
| 5 | Branch switcher | **Fully**, after repair | Browser, unit tests |
| 6 | Shared menu, own prices, planned prices | **Fully**, after repair | `-practical`, `-branches`, unit tests |
| 7 | Recipes that differ per branch | **Partly**: a branch may keep its own recipe. There is no central editor for it | Code review |
| 8 | Warehouse, transfers A to G | **Fully**, after repair | `-transfers`, `-books` |
| 9 | Combined finance | **Fully**, after repair | `-figures`, `-books`, own recount |
| 10 | Shared staff and payroll | **Fully**, after repair | `-figures`, `-books` |
| 11 | Customer recognition across branches | **Fully**, after repair | `-customers`, `-people` |
| 12 | Complaint alerts across branches | **Fully**, after repair | `-practical`: five ways to arrive |
| 13 | Shared points and vouchers | **Fully**, after repair | `-customers`, `-people` |
| 14 | Delivery, bookings, QR per branch | **Fully**, after repair | `-delivery`, `-practical` |
| 15 | Order numbers and labels | **Fully** | `-practical` |
| 16 | Several Local Hubs | **Fully** with simulated tills | `local-hub-branches`, new |
| 17 | A suspended branch stops selling | **Partly**: online at once, its Hub sells on until somebody stops it | Section 14 |
| 18 | Assistant about branches | **Requires external verification** | Tested with a stand-in for Gemini |
| 19 | Shared settings for branding, delivery charges, loyalty and stock rules | **Partly**: copied when a branch is added, then kept per branch | Code review |
| 20 | Backup of one branch or all | **Fully**, after repair | `-backup`, `-books` |
| 21 | 100 branches | **Partly**: works, but profit pages are slow | Section 12 |

## 3. Critical Issues Found and Fixed

**Critical**

| # | Area | Issue | Fix |
| --- | --- | --- | --- |
| 1 | Sign-in | A branch manager could change the **sign-in of a person with head office rights** | Nobody manages a person who ranks higher anywhere |
| 2 | Rights | The owner of **one** branch could act for the **whole** organization | Organization rights need an organization role |
| 3 | Customers | A typed contact could open the record that **somebody else** had proven | A proven contact always wins |
| 4 | Payroll | **Salaries** were visible to roles without that right, in analytics, staff pages and reports | Hidden everywhere without the payroll right |
| 5 | Points | A refund after points had moved to another branch **kept the points** | They are taken back from wherever they are |
| 6 | Finance | Books opened on **different days** left the account between branches open | Earlier entries go against opening equity |

**High and medium**

| # | Area | Issue and fix |
| --- | --- | --- |
| 7 | Rights | The last owner of all branches could be removed. **Refused** now |
| 8 | Rights | Changing a role had wider limits than giving it. **Same** limits now |
| 9 | Rights | A small role for all branches replaced the **job at home**. The home job stays |
| 10 | Hub | The Hub used the rights of the **home** branch. It uses those of its own branch |
| 11 | Rights | A former manager kept access after a handover. It **ends** at once |
| 12 | Backup | People from other branches could open the backup of a branch. From outside, only the **owner of all branches** can |
| 13 | Live data | Live screens of a **suspended** branch stayed connected. They end |
| 14 | Setup | Two runs at once could make an organization **twice**. Only one is made |
| 15 | Auditor | Reading pages that use a POST were refused, or changes slipped through. Each route now **says** which it is |
| 16 | Complaints | No alert when a contact was only **typed**. Managers hear "possible returning guest", without details |
| 17 | Complaints | The guest was **missing from the list** that the alert opened |
| 18 | Complaints | Alerts stayed open in **other** branches after the complaint ended |
| 19 | Campaigns | **Birthday and welcome gifts** once per branch. Now once per person |
| 20 | Loyalty | **Levels** rose in one branch only. They rise in all that share points |
| 21 | Loyalty | A head office **coupon** worked once per branch. Now once per person |
| 22 | Loyalty | Invitations were counted per branch. Now per person |
| 23 | Bookings | Accepted on a branch **holiday**. Refused, also for planned deliveries |
| 24 | Delivery | A branch that was not checked was called **too far away** |
| 25 | Delivery | Moving an order did not show a **lost discount** |
| 26 | Menu | An own price **ended** when head office happened to send the same one |
| 27 | Menu | A failed planned update gave **no reason**, a waiting one said "0 changes" |
| 28 | Stock | Items were matched by **number before name**, so two goods could be mixed |
| 29 | Stock | Goods for an item that was put away were **lost from view** |
| 30 | Transfers | After a refusal the **request stayed closed** |
| 31 | Transfers | One branch could book its loss on the **other** branch |
| 32 | Transfers | A branch could not be archived after goods **came back** |
| 33 | Purchasing | Odd amounts lost a **remainder**, and a short delivery could not be handed on |
| 34 | Stock value | The value on an earlier day **ignored transfers** |
| 35 | Finance | An entry on a deleted account **stopped** the books |
| 36 | Finance | Bank accounts with the same number were **mixed** |
| 37 | Riders | After a move the **pay agreement** and open pay were gone |
| 38 | Payroll | **Overtime** in another branch was not paid |
| 39 | Payroll | Somebody who left was counted to the **end of the month** |
| 40 | Backup | A restore **failed** when a number had been given again |
| 41 | Backup | No **warning** when goods had moved after the backup |
| 42 | Settings | Saving sent **all** rules: an administrator was refused, and another person's change was undone |
| 43 | Screens | 13 pages kept showing **old figures** without saying so |
| 44 | Offline till | One copy per device: after a switch the **other branch's menu** opened offline |
| 45 | Offline till | Waiting sales were marked for **review** because the wrong person was signed in. They wait now |
| 46 | Offline till | The reason shown for that was **wrong** |
| 47 | Health | Work in another branch counted as contact from the **home** branch |
| 48 | Switcher | Asked **twice** about unsaved work and could stay busy |
| 49 | Switcher | Every failure was blamed on the **connection** |
| 50 | Switcher | A new person in the same tab saw a false "**branch was changed**" |
| 51 | Forms | A double click could **skip the review** when adding a branch. Campaign text had one line |
| 52 | Dark mode | Red and amber words had a contrast of **3.0 and 2.6**. Now 6.8 and 11 |
| 53 | Phone | Inventory was **31 px too wide** at 320 px, and the dish search was squeezed |

No fabricated statistics, hidden demo figures or false success messages were found in the Phase 12 pages. One older fixed value remains, see section 14.

## 4. Database Migration Results

**This audit adds no migration.** The live database was only **read**, once, with `pnpm db:check`.

| Rehearsal, PostgreSQL 17.12 | Result |
| --- | --- |
| Empty database | 158 tables, 492 indexes, 267 foreign keys, 101 triggers. Check **OK** |
| Phase 11 shape | Exactly 135 tables, 418 indexes, 230 foreign keys, 98 triggers, as expected |
| Phase 11 to 12, **four unrelated restaurants**, 64,032 records | 10.0 s. Totals **identical** |
| Phase 11 to 12, one restaurant, 20,872 records | 9.4 s. Totals **identical** |
| Phase 11.5 to 12, with Hub and device | 3.4 s. Totals **identical** |
| Half applied by hand | **Refused** and undone. Works after the stray table is removed |
| Rollback, then apply again | Totals **identical** |
| Second run | Nothing waiting |

**State of the live database**

1. Missing: 23 tables, 51 indexes, 60 links, 3 triggers. Nothing unexpected.
2. Waiting: `20270103090000_add_local_hub` and `20270104090000_add_organizations`.
3. Server: PostgreSQL **18.7**. CI now uses **18** as well. That change has **not run yet**.

## 5. Historical Data Integrity

1. Counts and money totals were compared before and after every rehearsal. **No difference.**
2. Four unrelated restaurants became **four** organizations, each with one main branch. **Nothing is ever merged.**
3. A new head office price changed **no** old order. Checked on every sold item.
4. No historic figure was changed to make a total fit.

## 6. Organization and Branch Isolation

| Check | Result |
| --- | --- |
| 15 roles against 15 head office areas, two organizations | No foreign record. Foreign branch **refused** |
| Auditor against every staff write route over HTTP | **108 of 108** refused |
| Waiter: head office, other branch, switching | **Refused** |
| Unrelated owner: branch of the other organization | **Refused**, and not listed |
| Nobody signed in | **401** |
| Right taken away while signed in | The **next** request is refused |
| Two tabs in two branches at the same time | Each answer from its **own** branch |
| Four switches at the same moment | The last one counts, no mixed page |
| Open till sale, then a switch | Stays with its branch, is **not** in the other one |

## 7. Financial Reconciliation

| Check | Result |
| --- | --- |
| Revenue in the app against an **own recount** from raw rows, yesterday | PKR 184,973.81 on both sides |
| Same, seven days | PKR 841,852.30 on both sides |
| Sum of the branches against the total | **Equal** |
| Money or stock between branches | Changes **no** total |
| Debits and credits in both branches | **Equal** |
| Average order value | Weighted: 9,900 over 10 orders is 990 |
| Salary, 15 days in Gujrat and 10 in Lahore | 60 % and 40 %, exactly **one** salary |

## 8. Inventory Transfers

```
warehouse 100 kg --20 kg--> Lahore: 18 arrive, 2 open --> decided: loss, or sent back
          80 kg left                18 kg              value between branches: 0
```

1. Dispatch or receipt pressed twice, or by two people at once, counts **once**.
2. Partial, damaged, missing, refused, cancelled and returned goods are tested.
3. Branch to branch and branch to warehouse work. No transfer appears as a **sale** or a cost.

## 9. Customer Recognition and Complaints

**Tested with a real bad review in Gujrat.** The guest then came to Lahore in five ways:

| The guest | Staff in Lahore are told | Private words shown |
| --- | --- | --- |
| Scans a table | **Yes** | No |
| Orders a delivery | **Yes** | No |
| Books a table | **Yes** | No |
| Buys at the till | **Yes**, a moment after the sale | No |
| Takes food away | **Yes**, a moment after the sale | No |
| Has given no contact | No alert | No |
| Visits another organization | No alert | No |

1. People with the same **name** are never joined. Only a **proven** phone or email joins records.
2. Each branch keeps its own record, and the complaint stays with its branch.
3. Points: 200 earned in Gujrat, 100 spent in Lahore, exactly **100** left. Two branches cannot spend the same points.

## 10. Local Hub and Offline

| What | How it was tested |
| --- | --- |
| Two branches, two Hubs, one without internet | **Real Hub programs**, simulated tills |
| Sales of the offline branch | Arrive **once**, numbers `ORD-` and six digits |
| Head office meanwhile | Shows only what the cloud knows, and says the branch is **silent** |
| Sale of another branch sent to a Hub | **Refused** |
| Till copy per branch on one device | Real browser |
| Phones, tablets, printers, a real router | **Not tested** |

## 11. UI and Mobile

1. **16** head office pages and **24** other pages and tabs at **320, 360, 390, 430, 768, 1024, 1366 and 1920** px, light and dark: no page moves sideways after the repair.
2. No "undefined", "NaN" or "Table DELIVERY" on any page.
3. One sidebar group is open at a time.
4. The design is unchanged apart from rows 51 to 53.

## 12. Performance Benchmarks

**p50 / p95 in milliseconds**, 20 runs each, 2,000 orders per branch in 90 days, throwaway database on the same PC.

| Page | 1 | 5 | 10 | 25 | 50 | 100 | Queries at 100 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Open a branch (sign-in of a request) | 8 / 9 | 8 / 15 | 8 / 13 | 8 / 13 | 9 / 16 | 10 / 16 | 13 |
| Overview, today | 29 / 59 | 37 / 45 | 85 / 107 | 231 / 317 | 340 / 407 | 589 / 668 | 48 |
| Overview, last 30 days | 31 / 52 | 123 / 199 | 242 / 298 | 655 / 874 | 1342 / 1882 | 2484 / 4240 | 235 |
| Comparison, this month | 11 / 12 | 28 / 46 | 48 / 58 | 118 / 129 | 194 / 247 | 377 / 460 | 27 |
| Trends, 3 months | 17 / 25 | 59 / 64 | 119 / 165 | 251 / 306 | 528 / 663 | 1114 / 1256 | 31 |
| Dishes, last month | 10 / 11 | 40 / 45 | 80 / 92 | 186 / 204 | 253 / 303 | 483 / 550 | 3 |
| Profit and loss, last month | 15 / 24 | 73 / 114 | 173 / 237 | 654 / 785 | 854 / 1106 | 1695 / 2153 | 7 |
| Balance sheet | 15 / 20 | 69 / 99 | 110 / 146 | 350 / 568 | 622 / 921 | 1683 / 2802 | 189 |
| Cash flow, last month | 12 / 19 | 48 / 61 | 99 / 148 | 349 / 534 | 663 / 793 | 1566 / 2769 | 189 |
| Branches | 3 / 4 | 4 / 5 | 5 / 7 | 10 / 12 | 11 / 16 | 21 / 23 | 5 |
| Branch health | 3 / 5 | 6 / 9 | 12 / 14 | 25 / 31 | 47 / 55 | 97 / 133 | 13 |
| Stock of all branches | 2 / 6 | 6 / 6 | 11 / 12 | 31 / 42 | 47 / 52 | 105 / 117 | 3 |
| Transfers | 2 / 3 | 3 / 9 | 3 / 10 | 4 / 11 | 4 / 10 | 5 / 11 | 6 |
| Customers, first page | 6 / 8 | 16 / 28 | 39 / 49 | 90 / 129 | 198 / 232 | 475 / 594 | 2 |
| Shared menu | 7 / 17 | 18 / 26 | 43 / 69 | 75 / 91 | 153 / 174 | 320 / 340 | 13 |
| Staff | 3 / 5 | 5 / 7 | 7 / 8 | 10 / 11 | 14 / 15 | 26 / 35 | 4 |
| Ten overviews at once | 142 | 255 | 443 | 1813 | 4496 | 4585 | - |

1. **Up to 25 branches** every page, opened alone, takes under a second, also at p95. The last row is the time until **all ten** are answered.
2. **At 100 branches** the 30-day overview takes 2.5 s and up to 4.2 s. Opening a branch stays at 10 ms.
3. The number of queries **does not grow** with branches, except on the overview, balance sheet and cash flow above 10 to 50.
4. Other tests used the same PC while 1 to 25 were measured, so those values are rather too **high**.
5. **Next step above 50 branches:** daily totals stored ahead of time. That is new work and no paid service is needed.
6. Not measured: Neon, Vercel and memory in the browser.

## 13. Automated Test Counts

| Check | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Unit tests, 46 files | 612 | 0 | 0 |
| Integration, 50 suites, including 7 Local Hub suites | 580 | 0 | 0 |
| The 29 general suites again on a **Phase 11** database, like live today | 371 | 0 | 0 |
| ESLint, TypeScript, Prisma validation, secret scan | Clean | | |
| Production build | Succeeded | | |
| Hub program build | Succeeded | | |

1. New: 69 integration tests in 5 files and 10 unit tests.
2. The first 39 of them were also run on the **old** code: **36 failed**. Some failed only because a function did not exist yet.
3. Two of the new tests first failed by **their own** fault: they looked for an alert before it was written.

## 14. Remaining Unverified Scenarios

| Item | State |
| --- | --- |
| **PostgreSQL 18** | Not rehearsed. The first step in section 15 closes this |
| CI with the new suites and PostgreSQL 18 | Runs at the next push |
| Real phones, tablets, printers, two buildings | Needs a manual test |
| WhatsApp, email, card payments, Gemini | Not contacted on purpose. Needs your test accounts |
| Hub of a **suspended** branch | Sells on locally until it is stopped. Its sales wait for a decision |
| Base salary when none is entered | A **fixed** amount per role in the code, older than Phase 12. Enter real salaries |
| Speed on Neon and Vercel | Not measured. Live was not to be loaded |
| Branches with different currencies | Combined figures are **refused** |

## 15. Required Production Database Commands

Run by **you**, after approval. The database goes **first**; the app works with and without the new tables.

1. In Neon, make a branch named `rehearsal`. Put its address in `DATABASE_URL` and do steps 3 to 7 there. This proves **PostgreSQL 18**.
2. When all is well, make a backup branch named `before-phase-12` and use the live address.
3. Save the present totals:

```powershell
pnpm db:verify --save before.json
```

4. Look at what waits. It must list **exactly two** updates and changes nothing:

```powershell
pnpm db:deploy
```

5. Apply with the **target** that step 4 shows:

```powershell
pnpm db:deploy --confirm <target> --backup before-phase-12
```

6. Check, then compare:

```powershell
pnpm db:check
```

```powershell
pnpm db:verify --against before.json
```

7. Remove the file with totals:

```powershell
Remove-Item before.json
```

**Never** use `migrate reset`, `--accept-data-loss` or `--force-reset`.

## 16. Backup and Recovery Instructions

1. **Before:** the Neon branch, and a full backup in the app, **Settings, Backup**. Keep the encryption key apart from it.
2. **App only is wrong:** publish the former version. It ignores the new tables.
3. **Database, as long as no branch was added:** first the former app, then `rollback.sql` of `20270104090000_add_organizations`. It **refuses** when it would lose data.
4. **Branches already in use:** keep the tables. The Neon backup is the **last** resort, because newer orders are lost.
5. **One branch:** Head Office, Backup adds only what is **missing** and never overwrites another branch. Read its warning about transfers.

## 17. Production Deployment Checklist

1. [ ] Changes reviewed and committed
2. [ ] CI **green** on PostgreSQL 18
3. [ ] Rehearsal on a Neon branch without a difference
4. [ ] Backup branch and app backup made
5. [ ] Quiet hour chosen
6. [ ] Both updates applied, check and comparison clean
7. [ ] App published
8. [ ] Each restaurant has its **own** organization with one main branch
9. [ ] One test branch, one order, one transfer, compared with the overview
10. [ ] First weeks with **two** branches only, daily comparison of the cash

## 18. Files Changed

**102** files. No migration, no change to `package.json`.

| Place | Files |
| --- | --- |
| `.github/workflows` | `ci.yml` |
| `app` | `globals.css` |
| `app/api` | `account/password/route.ts`, `account/security/route.ts`, `account/two-factor/route.ts`, `analytics/export/route.ts`, `branches/route.ts`, `realtime/route.ts`, `workforce/route.ts` |
| `app/dashboard` | `workforce/[section]/page.tsx`, `workforce/page.tsx` |
| `components/navigation` | `unsaved.ts` |
| `docs` | `README.md` |
| `docs/architecture` | `DEVELOPMENT_ROADMAP.md` |
| `docs/audit-reports` | `PHASE_12_AUDIT_REPORT.md` |
| `docs/development-phases` | `PHASE_12_IMPLEMENTATION.md` |
| `features/inventory` | `FormModal.tsx`, `Overview.tsx`, `parts.tsx`, `useResource.ts` |
| `features/organization` | `Backup.tsx`, `BranchForm.tsx`, `BranchSwitcher.tsx`, `Branches.tsx`, `Campaigns.tsx`, `Customers.tsx`, `Funds.tsx`, `Health.tsx`, `History.tsx`, `Menu.tsx`, `MoveOrder.tsx`, `Purchases.tsx`, `Settings.tsx`, `Staff.tsx`, `Transfers.tsx`, `Warehouse.tsx`, `switch.ts` |
| `features/pos` | `TillNotice.tsx` |
| `features/sync` | `useTillCopy.ts` |
| `features/workforce` | `WorkforceHub.tsx` |
| `lib` | `access.ts`, `staff-guard.ts`, `tenant.ts`, `viewer.ts` |
| `lib/backup` | `http.ts` |
| `lib/finance` | `posting.ts` |
| `lib/offline` | `engine.ts`, `till.ts` |
| `lib/organization` | `menu.ts`, `roles.ts`, `tab-branch.ts` |
| `services` | `backup.service.ts`, `booking.service.ts`, `credential.service.ts`, `public-delivery.service.ts`, `restore.service.ts`, `staff.service.ts`, `visit.service.ts`, `workforce.service.ts` |
| `services/analytics` | `context.ts`, `report-facts.service.ts`, `schedules.service.ts`, `sheets/operations.ts` |
| `services/campaigns` | `automation.service.ts` |
| `services/cx` | `identity.service.ts`, `public-identity.service.ts`, `recognition.service.ts` |
| `services/delivery` | `checkout.service.ts`, `payroll.service.ts` |
| `services/finance` | `ledger.service.ts`, `reports.service.ts` |
| `services/loyalty` | `checkout.service.ts`, `customer-rewards.service.ts`, `order-loyalty.service.ts`, `wallet.service.ts` |
| `services/organization` | `access.service.ts`, `backup.service.ts`, `branches.service.ts`, `catalogue.service.ts`, `context.ts`, `due.service.ts`, `funds.service.ts`, `guests.ts`, `health.service.ts`, `people.service.ts`, `purchases.service.ts`, `routing.service.ts`, `settings.service.ts`, `setup.service.ts`, `sheets/finance.ts`, `staff.service.ts`, `transfers.service.ts` |
| `tests` | `integration/local-hub-branches.itest.ts`, `integration/organization-access.itest.ts`, `integration/organization-books.itest.ts`, `integration/organization-customers.itest.ts`, `integration/organization-people.itest.ts`, `integration/organization-practical.itest.ts`, `integration/organization-world.ts`, `offline-sync.test.ts`, `organization-tab.test.ts` |
| `types` | `index.ts` |

## 19. Recommended Git Commit Message

```
fix(organization): close access, finance and customer gaps found in the Phase 12 audit

- keep branch roles away from head office accounts, salaries and backups
- open a customer record only for the person who proved the contact
- take refunded points back in every branch and give gifts once per person
- balance books opened on different days and value stock with transfers
- keep overtime, rider agreements and own prices when people or menus move
- keep one offline till copy per branch and let sales wait for the right person
- show stale data, one unsaved-changes question and readable dark mode
- add 79 tests, including two branches with real Local Hubs
- run CI on PostgreSQL 18, like the live database

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
```

## 20. Final Release Verdict

**READY FOR CONTROLLED PILOT TESTING**

1. **Why not production:** PostgreSQL 18 is not rehearsed, CI has not run on these changes, and no real phone, printer or second building took part.
2. **Why not more repairs first:** every fault that was found is repaired and has a passing check, and money, stock and isolation agree.
3. **Largest remaining risk:** two database updates at once on the live system. Steps 1 to 6 of section 15 keep it small.
4. **Pilot:** two branches, one owner, two weeks, cash compared every day.
