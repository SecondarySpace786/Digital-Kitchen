# Phase 06 and 06.5 Audit Report

1. **Date:** 30 December 2026. **Base commit:** `9d474e4`.
2. **State:** all changes are in the working tree. **Nothing is committed, pushed or deployed.**
3. **Live database:** never contacted. **One SQL step is waiting for you** (Section E).
4. This report **replaces** the status claims in `PHASE_06_PROGRESS.md` and `PHASE_06_5_PROGRESS.md`.

```
Guest review or complaint -> Complaint (one per review) -> Staff fix it -> Recovery + follow-up
                                                                              |
Guest returns (QR / delivery / booking / counter) -> Identity proven? --yes--> Each team sees
                                                          |                    only its own task
                                                          no -> manager asked to confirm
```

## How results are labelled

1. **Unit tested:** automated test of one function.
2. **Integration tested:** automated test against a local PostgreSQL database.
3. **Browser tested:** real Edge browser, production build, synthetic data, local database.
4. **Live environment tested:** **none**. Nothing ran against Neon, Vercel, Gmail, WhatsApp or Gemini.

---

# Section A: Review of the first implementation

1. **Correct and kept:** page design, sidebar entry, roles, translation structure, allergen matching idea, status names.
2. **Incomplete:** settings were saved but **changed nothing**; escalation existed as a function but **never ran**; most service requests had no lifecycle.
3. **Missing:** group ordering on separate phones, per-person payment shares, complaint tables, customer sign-in, review-to-complaint, real compensation, demo data, backup coverage.
4. **Incorrect:**
   1. **Complaint JSON leaked** to guests, the floor map and notifications.
   2. Recognition **trusted a flag sent by the browser**.
   3. Anyone could open **loyalty data** by typing an email.
   4. Saving visit settings **erased** customer experience settings.
   5. Closing a visit **resolved** its complaints.
   6. Staff could **approve their own** compensation.
   7. Tapping twice could create **two orders**.
5. **Duplicated:** two complaint screens and several copies of guest panels.
6. **Needed restructuring:** complaints were stored as text inside service requests; the guest screen was one file of over 2,000 lines.

---

# Section B: What was done

1. **Bugs fixed:** every item in A.4, equal-split rounding, closed visits hiding receipts, partial refunds missing from reports, friends stuck at "Join this table first", shared Wi-Fi hitting a join limit of 8.
2. **Features completed:** everything in A.2 and A.3.
3. **Integration:** compensation reaches **orders, stock and finance**; refunds are **recorded, never sent**.
4. **Visual:** floor map, orders, bookings and delivery fit phones; guest tabs fit 320 px; dark mode tints corrected. **Original design kept.**
5. **Database:** 18 new tables with 45 indexes. **No existing table is changed.**
6. **Performance:** large guest file split; 15-second polling only when live updates are disconnected.
7. **Permissions:** approval limits, owner-only above the limit, **no self-approval**.
8. **Privacy:** each role receives only its own instruction, **filtered on the server**.

---

# Section C: Feature verification

| Feature | Before | Main change | Tested | Final status |
| --- | --- | --- | --- | --- |
| Welcome, menu, dish details | Partial | Filters, translated welcome, real availability | Browser | **Fixed and verified** |
| Recommendations | Partial | Based on real orders | Unit, browser (shown) | **Fixed and verified** |
| Group ordering, 4 phones | Missing | Shared cart, per-person dishes | Browser | **Implemented and verified** |
| Cart: edit, undo, reload | Partial | Kept on the phone | Browser | **Fixed and verified** |
| Orders sent once, server prices | Incorrect | Request ID, server pricing | Browser | **Fixed and verified** |
| Live order tracking | Partial | Item-level status | Browser (main steps) | **Fixed and verified** |
| Service requests, 11 types | Partial | Lifecycle, no duplicates | Browser (water), integration | **Fixed and verified** |
| Split bill, 7 modes | Incorrect | Server-calculated shares | Unit, browser | **Fixed and verified** |
| Receipt page and PDF | Partial | Only the payer's phone can open it | Browser | **Fixed and verified** |
| Receipt email | Partial | Ownership check, no fixed recipient | Code inspected | **Implemented but unverified** (no real mail sent) |
| Favourites, reorder | Partial | Rechecks price and availability | Code inspected | **Implemented but unverified** in the browser |
| Allergies | Partial | Never claims a dish is safe | Unit | **Fixed and verified** |
| English, Urdu, Roman Urdu | Partial | Saved choice, right-to-left | Unit, browser | **Fixed and verified** |
| Games | Partial | Pause and resume, table members only | Browser (quiz) | **Fixed and verified** |
| Complaints, six tabs | Incorrect | Real tables, workflow, history | Browser | **Fixed and verified** |
| Complaint CSV and PDF | Missing | Both exports | Server response checked | **Implemented and verified** |
| Reviews become complaints | Missing | One linked complaint per review | Unit, integration, browser | **Implemented and verified** |
| Scan Previous Reviews | Missing | Owner-started scan | Integration | **Implemented and verified** |
| Returning customer recognition | Incorrect | Proven identity only | Unit, integration, browser | **Fixed and verified** |
| Email code, Remember Me | Missing | httpOnly cookie, 30 days | Browser (mail mocked) | **Implemented and verified**, real mail unverified |
| Phone code | Missing | WhatsApp template | Code inspected | **Blocked**: needs an approved template |
| Attention badges for staff | Missing | All staff screens | Browser | **Implemented and verified** |
| Recovery and approvals | Incorrect | Limits, stock, finance | Integration, browser | **Fixed and verified** |
| Escalation | Not running | Daily job plus check when staff are online | Browser | **Implemented and verified** locally; Vercel job unverified |
| Complaint analytics | Partial | Rates against real order counts | Unit, browser | **Fixed and verified** |
| Settings change behaviour | Incorrect | Server enforces them | Browser (main switches) | **Fixed and verified** |
| Demo data and 27 controls | Missing | Isolated workspace | Integration, browser | **Implemented and verified** |
| Backup and restore | Partial | All 72 backed-up tables | Integration | **Fixed and verified** |
| Gemini assistance | Missing | Optional, details removed first | Unit (no real call) | **Implemented but unverified** with Google |
| Live updates | Partial | Correct audience for each change | Browser with a test relay | **Partially completed**: Neon speed not measured |

---

# Section D: Test results

## Automated

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| **Unit** | 248 | 0 | 0 |
| **Backup integration** | 23 | 0 | 0 |
| **POS integration** | 12 | 0 | 0 |
| **Demo and care integration** | 29 | 0 | 0 |
| **Total** | **312** | **0** | **0** |

1. **TypeScript:** no errors. **Prisma schema:** valid. **Production build:** passes.
2. **ESLint:** 2 errors, **both there before**: `ShiftClockPill.tsx` and `AiSettingsPanel.tsx`.

## Browser

1. **Ordering journey, 20 steps:** 18 of 18 checks pass.
2. **Group ordering, 4 phones:** 13 of 13. Three taps on Send made **one order**; total PKR 3,000.
3. **Split payment:** 6 of 6. Your example gives exactly **750 / 1,300 / 950**. Payments stay **pending** until staff confirm.
4. **Recognition:** dine-in, bookings, delivery, POS, same name, shared family phone and groups all pass.
5. **Privacy:** public pages and guest data hold no staff information; staff addresses refuse strangers.
6. **Phones:** guest tabs and main staff screens fit **320 to 1920 px**.
7. **Before the SQL is applied:** ordering, bookings, delivery, staff pages and backups **still work**. Complaint screens say an update is needed.
8. Some checks **failed first because the test was wrong** (old test data, wrong button name). Each was corrected or replaced by another check that passed.
9. The final small edits (phone layouts, complaint edit, receipt sharing) came **after** the group, split and scenario runs. The areas they touch were tested again.

## Live update speed

1. Measured **locally through a test relay**, because the local database does not deliver change messages.

| Change | Time |
| --- | --- |
| Guest order to staff | 0.8 to 1.6 s |
| Approval to kitchen | 1.0 to 1.3 s |
| Water request to waiter | 0.5 to 0.8 s |
| Complaint to manager | 0.7 to 1.1 s |
| Kitchen ready to guest | 2.1 to 7.0 s |

2. **Real speed on Neon is not measured.**

---

# Section E: Database

1. **Prisma schema:** valid, and matches `phase06.sql` applied to a local database.
2. **Missing on live, as far as the project records show:** the 18 tables below, and `NavigationPreference` from earlier navigation work.
3. **Data safety:** the SQL only **creates** tables. It changes no existing rows and is safe to run twice.

**Tables:** GuestParticipant, SharedCartItem, OrderItemShare, PaymentShare, PaymentRefund, ServiceRequestDetail, ContactVerification, CustomerSession, ReviewScreening, CustomerPreference, CustomerRecognition, ComplaintCategory, Complaint, StaffAlert, ComplaintEvent, ComplaintAttachment, ServiceRecovery, ComplaintFollowUp.

## Steps, in order

1. **Take a backup** (Settings, Backup & Restore) and a Neon branch.
2. **Stop the dev server**, then update the Prisma client:

```powershell
pnpm db:generate
```

3. **Create the tables:**

```powershell
pnpm exec prisma db execute --file prisma/phase06.sql --schema prisma/schema.prisma
```

4. **Turn on live updates for them:**

```powershell
pnpm db:realtime
```

5. **Verify** in the Neon SQL editor. The answer must be **18**:

```sql
SELECT count(*) FROM information_schema.tables
WHERE table_schema = 'public' AND table_name IN (
  'GuestParticipant','SharedCartItem','OrderItemShare','PaymentShare','PaymentRefund',
  'ServiceRequestDetail','ContactVerification','CustomerSession','ReviewScreening',
  'CustomerPreference','CustomerRecognition','ComplaintCategory','Complaint','StaffAlert',
  'ComplaintEvent','ComplaintAttachment','ServiceRecovery','ComplaintFollowUp');
```

## Undo

1. **Warning:** this deletes all complaints, recoveries and group orders stored in the new tables. **Back up first.**

```powershell
pnpm exec prisma db execute --file prisma/phase06.rollback.sql --schema prisma/schema.prisma
```

**Never use** `prisma migrate reset`, `--force-reset` or `--accept-data-loss` on this database.

---

# Section F: Remaining work

1. **Critical:** none known.
2. **High:**
   1. **Apply the SQL** in Section E.
   2. After that, test **one real email code**, one receipt email, and live update speed on Neon.
   3. **No CI or pre-commit checks exist.** Add lint, types, tests, dependency audit and secret scanning.
3. **Medium:**
   1. **Escalation timing:** the job runs **once a day**. Between runs, checks happen only while a staff member has the dashboard open. On Vercel Pro, change `/api/cron/complaints` in `vercel.json` to `*/5 * * * *`. It needs `CRON_SECRET`.
   2. **Phone codes** need WhatsApp keys, an approved template and `WHATSAPP_OTP_TEMPLATE`.
   3. **Urdu letters print as "?" in PDFs.** Use Print in the browser instead.
4. **Low:**
   1. The two old ESLint errors.
   2. The public rider page, opened by code, has **no attention badge**.
   3. Bookings do not have the double-tap protection that orders have.
   4. Quiz words stay in English.
   5. A guest's complaint status refreshes every **30 seconds**.
   6. **Internet Download Manager** on this PC intercepts PDF links, so a PDF may open there instead of the browser.
5. **Not received:** your screenshot of the Register Complaint window. That form was improved from its code.

---

# Section G: Readiness

1. **Phase 06:** **ready**, once the SQL is applied.
2. **Phase 06.5:** **ready**, once the SQL is applied. Phone codes stay off until WhatsApp is set up.
3. **Combined integration:** **verified locally** by the full journey.
4. **Production deployment:** **not ready yet**. Do Section E and item F.2.2 first, ideally on a Neon branch.
5. **Starting Phase 07:** **reasonable** after Section E.

---

# Your 13 questions

1. **Already there:** the design, menu, basic ordering, games, status names and an early complaint screen.
2. **Missing:** see A.2 and A.3.
3. **Fixed:** see Section B.
4. **Reviews to complaints:**
   1. **1 to 2 stars** always become a complaint.
   2. **3 to 5 stars** are read for problems in English, Urdu and Roman Urdu.
   3. **Unclear** reviews wait for a manager.
5. **Identity:** a 6-digit code by email. Wrong attempts are limited. **Guests can always order without it.**
6. **Recognition:** only a **proven contact**, a customer chosen by staff, or a staff confirmation counts. **Names never do.** A typed phone number only asks a manager to check.
7. **Channels:** table QR, delivery, bookings and waitlist, and the counter (POS).
8. **No duplicates:** the database allows **one complaint per review**, and repeated taps share one request ID.
9. **Staff information:** removed **on the server**. Guests receive no flags; the kitchen sees the task, never the complaint.
10. **Gemini unavailable:** the review is saved and the **built-in rules** decide. Gemini is **off by default**.
11. **Database changes:** Section E.
12. **Tests passed:** Section D.
13. **Limits:** Section F.

---

# How to test it yourself

1. Use **Settings, Demo & Testing**. It is a separate workspace and sends nothing real.
2. Press **Run** on "Complaint and recognition tests" 1 to 12, then **Open** to see each result.
3. Run the automated tests:

```powershell
pnpm test
```

4. Run integration tests **only** with `DATABASE_URL` set to a **local** database.

**Screenshots:** [docs/phase06-screenshots](docs/phase06-screenshots/)
