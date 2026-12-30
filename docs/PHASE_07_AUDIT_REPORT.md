# Phase 07 Audit Report: Loyalty and Marketing Automation

**Date**: 30 December 2026. **Base**: commit `8cc0206`. **Design notes**: [PHASE_07_IMPLEMENTATION.md](PHASE_07_IMPLEMENTATION.md)

## Summary

1. The first implementation was mostly **screens without effect**. No order, payment, till, customer page, finance report, backup or demo used it.
2. Phase 07 was **rebuilt** on real tables and connected to all of these.
3. **All final checks pass** on an isolated local database with made-up data.
4. **Nothing was changed** on the live Neon database, and no real message, payment or AI request was made.
5. **Not verified**: anything on Vercel or Neon, real email or WhatsApp delivery, and Gemini caption requests.
6. **Before use**, the database scripts in Section E must be applied.

---

## A. Review of the first implementation

### A1. Correct

1. **Tab layout** of the loyalty and campaign screens.
2. **Pure formulas** for simple point and coupon cases, with 9 unit tests.
3. **Caution**: it sent nothing and did not touch the database.

### A2. Incorrect

1. **Membership number** was the row position, so it changed with sorting.
2. **Totals** came from the last 150 movements and top 200 customers only.
3. **Spending** counted unpaid orders.
4. **"New customers"** matched everyone.
5. **Level check** stopped at the first level not reached.
6. **Level-only coupons** were accepted when the level was unknown.
7. **Automation run counts** were always 0.

### A3. Missing

1. **Consent**, unsubscribe, sending, approval rights and scheduler.
2. **Referral** records and **stamp** progress.
3. **Customer screens** for joining, rewards, coupons and permissions.
4. **Till**, delivery page and table ordering support.
5. **Finance, backup, restore and demo** support.

### A4. Incomplete

1. **Campaign screen** existed but no page opened it.
2. **Loyalty page** was not linked in the sidebar.
3. **Coupon calculation** was never called at checkout.

### A5. Duplicates

1. Two loyalty screens: `/dashboard/loyalty` and `/dashboard/customers?view=loyalty`. The old address now **redirects**.

### A6. Wrong calculations

1. **Buy one get one** and **free dish** were a fixed amount, not the dish price.
2. The discount limit wrongly included the **delivery fee**.
3. The live rule gave points when an order was **placed**, even if it was never paid.
4. **Delivery orders** earned nothing.
5. A reversal that hit zero left **no trace**.

### A7. Integration risks

1. Everything was loose JSON in `Restaurant.alertThresholds`, **without validation**. Two people saving at once lost one person's work.
2. That JSON is **left in place and not used**. It never had an effect, so **offers typed there must be created again**.

---

## B. Changes made

### B1. Bugs fixed

1. Every point in A2 and A6.
2. Bugs found while testing the new work: campaign builder crash at the audience step, messages waiting one run too long, chart hiding quiet months, first level counted as an upgrade, a value breaking mid-number, too bright chart lines in dark mode, customer wording shown to the cashier.

### B2. Features added

1. **Ledger**, levels, digital card with QR, members, reward store, stamp cards, coupons, happy hours, referrals.
2. **Campaign builder**, automations, segments, templates, consent, unsubscribe, scheduler, analytics.
3. **Customer rewards** in English, Urdu (right to left) and Roman Urdu.
4. **15 loyalty demo controls**.

### B3. Business rules: please confirm

| No. | Rule | Before | Now |
| --- | --- | --- | --- |
| 1 | **Points given** | When ordered | When **paid and finished** |
| 2 | **How many** | 10 per order | 10 per order (can be changed to spending) |
| 3 | **50 points** | 15% off | 15% off, as a reward you can edit |
| 4 | **Delivery orders** | No points | Earn points |
| 5 | **Full refund** | Took back earned points | Also returns used points and vouchers |
| 6 | **Partial refund** | No rule | Keeps points for the part kept |
| 7 | **Review points** | 5 | 5, **whatever the rating** |
| 8 | **Points already spent** | Cut at zero silently | Cut at zero, **shortfall recorded** |

### B4. Finance

1. **No accounting formula changed.**
2. New report: **Promotions and Loyalty**. The daily closing splits discounts by reason.
3. **Service recovery** is never counted as promotion.
4. A free dish is a real order line, so **stock and cost are right**.

### B5. Design

1. Existing colours, cards and components are kept. The sidebar structure is unchanged.
2. Tabs have their own **web address**, so back and links work.

### B6. Database and speed

1. **23 new tables** and one index. **No existing column or row changes.**
2. Totals are calculated **in the database**, lists are paged.
3. Unique keys and row locks stop double use.

---

## C. Feature matrix

**Tests**: **U** unit, **I** integration (real Postgres), **B** browser, **C** code inspected.

| Feature | Before | Problem | Change | Tested | Final status |
| --- | --- | --- | --- | --- | --- |
| **Navigation** | Not linked | Pages unreachable | Sidebar, tabs, redirect | U B | Fixed and Verified |
| **Overview** (14 numbers, 8 charts) | Partial | Wrong totals | Real totals, periods | I B | Fixed and Verified |
| **Points engine** | Formula only | Not used | Connected to orders | U I B | Fixed and Verified |
| **Ledger** | Basic | No before/after | Full history, unique keys | I | Fixed and Verified |
| **Simultaneous use** | None | Double spending | Locks | I B | Implemented and Verified |
| **Levels** | Screen only | Wrong loop | Up, down, grace, by hand | U I B | Fixed and Verified |
| **Digital card and QR** | Mock | Unstable number | Fixed number, secret code | B | Fixed and Verified |
| **Members** | List only | No actions | Search, adjust, pause, export | I B | Fixed and Verified |
| **Reward store** | JSON | No effect | Claim, use, expire, stock | I B | Fixed and Verified |
| **Stamp cards** | JSON | No progress | Automatic stamps | U I B | Fixed and Verified |
| **Coupons** | JSON | Never applied | All order channels | U I B | Fixed and Verified |
| **Combining offers** | Partial | Limit wrong | One order of steps | U I | Fixed and Verified |
| **Birthday, anniversary** | None | Missing | Yearly gift | I | Implemented and Verified |
| **Referrals** | Code only | No link to friend | Bonus after first order | I B | Implemented and Verified |
| **Segments** | Partial | Wrong matches | Rules and presets | U I B | Fixed and Verified |
| **Win-back** | None | Missing | 15, 30, 60 days | I | Implemented and Verified |
| **Happy hours** | None | Missing | Also shown live | U I B | Implemented and Verified |
| **Campaign builder** | Mock | Not mounted | Five steps, approval | I B | Fixed and Verified |
| **Automations** | Mock | Never ran | Real events and actions | I B | Fixed and Verified |
| **Templates** | Mock | Not saved safely | Three languages, preview | U B | Fixed and Verified |
| **In-app messages** | None | Missing | Shown once | I B | Implemented and Verified |
| **Real email delivery** | None | Missing | Uses current provider | I (no real send) | Implemented but Unverified |
| **Real WhatsApp delivery** | None | Missing | Approved template | C | Implemented but Unverified |
| **Consent, unsubscribe** | None | Missing | Checked twice, history | I B | Implemented and Verified |
| **Marketing Studio designs** | None | No link | Choose a saved design | C | Implemented but Unverified |
| **Gemini captions** | Existing | None | Not changed | Not run, to avoid paid requests | Not Tested |
| **Scheduler logic** | None | Missing | Safe to repeat | I B | Implemented and Verified |
| **Scheduler on Vercel** | None | Missing | Daily cron entry | C | Implemented but Unverified |
| **Customer rewards** | None | Missing | Table and delivery | B | Implemented and Verified |
| **Till** | None | Missing | Customer check, coupons | I B | Implemented and Verified |
| **Finance reports** | None | Mixed discounts | Split by reason | I B | Implemented and Verified |
| **Live updates** | None | Missing | Events per customer | I B | Implemented and Verified |
| **Demo workspace** | None | Missing | Data and 15 controls | U I B | Implemented and Verified |
| **Backup and restore** | None | Missing | Included, sends nothing | I | Implemented and Verified |
| **Roles, separate restaurants** | Partial | Broad access | 3 new rights | U I B | Fixed and Verified |
| **Brand Kit page** | Info card | Out of scope | None | C | Partially Completed |

---

## D. Test results

### D1. Totals of the last runs

| Kind | Run | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| **Unit** (whole project) | 294 | 294 | 0 | 0 |
| **Integration** (local Postgres) | 144 | 144 | 0 | 0 |
| **Browser checks** | 80 | 80 | 0 | 0 |
| **Total** | **518** | **518** | **0** | **0** |

1. **Integration**: backup 23, campaigns 14, complaints demo 29, loyalty demo 17, finance 6, offers 19, restore 5, loyalty 19, till 12.
2. **Browser**: full journey 17, live updates 9, campaigns 7, editors 10, layout 19, demo 4, before the database update 14.
3. **TypeScript**: 0 errors. **ESLint** on changed files: 0 errors. **Production build**: succeeded.
4. After the last two **display-only** fixes, these were repeated: TypeScript, ESLint on the affected folders, build, and the live, editor, demo and pre-update browser checks.
5. Some earlier browser runs failed because of **the test scripts** (waiting too briefly, wrong address, reused data). They were corrected and passed.
6. **Not automated**: the browser checks are not part of the project.

### D2. Calculations

| Case | Expected and measured |
| --- | --- |
| 2,000 at multiplier 1.5 | **30 points** |
| Shared table 750, 1,300, 950 | **7, 13, 9 points** |
| 500 + 100 - 200 - 50 + 25 | **375** |
| 2,000 - 200 - 100, plus tax 170 and service 85 | **1,955** in all channels |

### D3. Simultaneous use

1. Two sessions use 400 of 500 points: **one succeeds, 100 left**.
2. **Last reward**, last coupon use, one voucher on two orders: one succeeds each time.
3. Two schedulers at once: **nobody gets a message twice**.

### D4. Marketing

1. Only people who agreed are reached. Unsubscribing **after scheduling** also stops the message.
2. Weekly limit, pause, resume, cancel and weekly repeat work.
3. Birthday gifts come **once a year**, win-back once per quiet period.

### D5. Integration with Phases 06 and 06.5

1. The **23-step journey** passes from QR scan to closed complaint and books.
2. A recovery reward reaches the right customer **once**, without mentioning the complaint.
3. Complaints, staff notes and allergies are **never used for targeting**.
4. Review points do not depend on the rating.

### D6. Live update times

1. **Local measurements only**, through an emulator, because the local database cannot deliver Postgres notifications.

| Change | Seen after |
| --- | --- |
| **Points**: customer | 0.8 s |
| **Points**: owner and manager | 0.5 to 0.7 s |
| **New reward**: customer | 0.8 s |
| **Happy hour** in an open cart | 2.0 s |
| **Reconnect** after being offline | 0.6 s |

2. **Neon and Vercel times are not measured.**

### D7. Mobile, backup, build

1. Every tab was checked at **320, 375, 390, 430, 768, 1024, 1366 and 1920** pixels without sideways scrolling. These are browser sizes, **not real phones**.
2. **Restore**: balances and history match, a repeat changes nothing, old backups still work, and nothing is sent. Permissions stay only if the customer **still allows them today**.

---

## E. Database status

1. **Prisma schema**: valid, and it matches the scripts.
2. **Live database**: not read and not changed. It is **unknown** whether `phase06.sql` and `navigation_favourites.sql` were applied there.
3. **Balances**: every existing balance stays the same and becomes an opening entry.
4. **Without the update**: ordering, payment and the old points rule keep working. The new screens show "One database step left".

### E1. Steps for you

1. **Back up**: create a Neon branch or a full backup.
2. **Check** which tables exist, in the Neon SQL editor:

```sql
SELECT to_regclass('"ServiceRecovery"') AS phase06, to_regclass('"LoyaltyProgram"') AS phase07;
SELECT COUNT(*) AS customers, SUM("loyaltyPoints") AS points FROM "Customer";
```

3. If `phase06` is empty, apply it first:

```powershell
pnpm exec prisma db execute --file prisma/phase06.sql --schema prisma/schema.prisma
```

4. Apply Phase 07:

```powershell
pnpm exec prisma db execute --file prisma/phase07.sql --schema prisma/schema.prisma
```

5. Update the live-update triggers:

```powershell
pnpm db:realtime
```

6. **Verify**: run the two queries from step 2 again. `phase07` must show a name. **Customers and points must be the same.**

### E2. Undo

1. `prisma/phase07.rollback.sql` removes the new tables. It **deletes memberships, rewards, coupons and campaigns**, so back up first.
2. Balances, points movements, orders and payments stay.
3. **Never use** `migrate reset`, `--force-reset` or `--accept-data-loss`.

---

## F. Remaining issues

### Critical

1. None found in local testing.

### High

1. **Database scripts** are not applied. Phase 07 stays off until then.
2. **Nothing was tested on Vercel or Neon.** Try it in a preview with a Neon branch first.

### Medium

1. **`CRON_SECRET`** must be set in Vercel, or daily tasks do not run.
2. **Exact send times**: the free Vercel plan runs tasks once a day. A campaign planned for 18:00 may wait until the next run or until someone presses **Run what is due**.
3. **WhatsApp** needs an approved Meta template with two variables (name, message).
4. **Email**: check the sender domain before sending to customers.
5. **No automatic checks**: there is no CI and no pre-commit hook. Set up lint, types, tests, **secret scanning** and **dependency audit**.

### Low

1. **Two older ESLint errors** in `ShiftClockPill.tsx` and `AiSettingsPanel.tsx`.
2. **Email opens** are not counted.
3. **Phone deliveries** taken by staff get happy hours only. Personal rewards go through the till.
4. **Brand Kit** is still an information card.

---

## G. Readiness

| Area | Assessment | Reason |
| --- | --- | --- |
| **Loyalty System** | Ready for preview | Unit, integration and browser tests pass |
| **Membership System** | Ready for preview | Same |
| **Reward Store** | Ready for preview | Simultaneous use tested |
| **Coupons and Referrals** | Ready for preview | Same total in all channels |
| **Marketing Automation** | Partly ready | Logic tested, real delivery is not |
| **Customer Experience Integration** | Ready for preview | Full journey passes |
| **Complaint Management Integration** | Ready for preview | Recovery and privacy tested |
| **Finance and Inventory Integration** | Ready for preview | Reports match the books |
| **Demo Workspace** | Ready for preview | Real restaurant untouched |
| **Backup and Restore** | Ready for preview | 28 tests pass |
| **Production Deployment** | **Not ready** | Database scripts, preview test and settings are open |
| **Readiness to begin Phase 08** | After F, High 1 and 2 | Phase 08 was not started |

### G1. Check it yourself, in a preview

1. **Settings > Loyalty & Rewards**: confirm the rules in B3.
2. Order at a table, confirm your email, join, pay, finish the order. **Points appear.**
3. Create a coupon and use it at the table, the delivery page and the till. **The discount is the same.**
4. Refund the order. **Points go back.**
5. Allow messages for a test customer. Send an **in-app** campaign.
6. Send one email campaign **only to yourself**. Use the unsubscribe link and send again. **Nothing arrives.**
7. Compare **Finance > Reports > Promotions and Loyalty** with the orders.
8. In Vercel, open **Cron Jobs** and run `/api/cron/loyalty` once. It must answer 200.
