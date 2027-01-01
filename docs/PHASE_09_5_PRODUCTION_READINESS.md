# Phase 09.5 Report: Performance, Security, Scalability and Production Readiness

**Date**: 1 January 2027. **Base**: commit `b98afe8`. **Verdict**: **READY WITH LIMITATIONS** (see Section 19)

---

## 1. Executive summary

1. The whole application was **audited, repaired and tested** on isolated local databases with made-up data.
2. **Money was at risk** in the base version: a repeated request could record a payment, supplier payment or stock change twice, and a clash of receipt numbers cancelled a payment. This was seen in a real test run. All are fixed.
3. **Two serious security holes** are closed: a stolen or ended login could take over an account, and a rider could read the customer's delivery code.
4. **Slowest screens** are 4 to 10 times faster. Customer search: **915 ms to 88 ms**, and 2.7 MB to 4 kB.
5. **Tests**: 392 unit and 280 integration tests pass. Every page was opened in a real browser as six roles and as a guest.
6. **Load, on one laptop**: **50 people at once meet every target**. Up to 500 people there were **no errors, no double payments and no lost orders**, but answers became too slow above 50.
7. **Not measured**: Vercel, Neon, real phones, and real email, WhatsApp, card and map services.
8. The live Neon database was **not read and not changed**. Nothing was committed or deployed.

## 2. Architecture assessment

```
 Guests, staff, riders (browser)
      |  pages + API            |  live updates (one stream per tab)
      v                         v
 +---------------------------------------------+
 | Next.js 16 on Vercel (Singapore)            |
 |  per-restaurant memory cache, version-checked|
 |  request keys, limits, time limits           |
 +-----+------------------------+--------------+
       | pooled connections      | direct connection (LISTEN)
       v                         v
 +---------------------------------------------+
 | Neon PostgreSQL: data, triggers -> NOTIFY,  |
 | RequestKey, RateLimit                        |
 +---------------------------------------------+
       |  with time limits, after the reply
       v
  Email, WhatsApp, Cloudinary, Stripe, Gemini, maps
```

1. **The structure is sound**: one app, one database, live updates from database triggers. It needs no rebuild.
2. **Redis was not added.** The cache asks PostgreSQL for a version number before each use, so a menu change on any server is seen at once. Shared limits and request keys live in PostgreSQL too. Redis would add cost and a second place that can fail.
3. **No separate queue was added.** Campaigns already have a database queue with retries. Other messages now run after the reply.
4. **Limit of this design**: every open screen keeps one stream open, which costs memory time on Vercel (Section 12).

## 3. Issues discovered

### 3.1 Critical and high

| # | Issue | Place |
|---|---|---|
| 1 | Ended or stolen login could **set a new password** | `app/api/auth/credential/route.ts` |
| 2 | Rider could read the **customer's delivery code** | `services/delivery/tracking.service.ts` |
| 3 | **Part payment recorded twice** when the reply was lost | `services/operations.service.ts` |
| 4 | **Till sale repeated** after a server fault | `features/pos/usePosActions.ts` |
| 5 | **Two card payments** possible for one order; refunded payment could return to paid | `lib/payments/index.ts`, `stripe.ts` |
| 6 | **Supplier payment, goods received, stock change** applied twice | `services/inventory/purchasing.service.ts`, `operations.service.ts` |
| 7 | **Cancelled order came back**, with stock already returned | `services/operations.service.ts` |
| 8 | **Reservations overbooked** when no table was chosen | `services/booking.service.ts` |
| 9 | **Receipt number clash** cancelled a payment (reproduced) | `lib/receipt-number.ts` (new) |
| 10 | **One lost request froze** a live screen, such as the kitchen | `lib/realtime/coalesce.ts` |
| 11 | **Messages could be lost** on Vercel | `lib/background.ts` (new) |
| 12 | **Daily jobs** could skip the same restaurants every day and still report success | `lib/each-restaurant.ts` (new) |

### 3.2 Medium and low

1. **Booking lookup** by phone number showed other people's bookings.
2. **No limits** on public bookings, delivery orders, registration, or logins per address.
3. **Expense** could be changed and approved by the same manager.
4. **Rider pay** was visible to waiters and cashiers.
5. **Customers page** sent every customer with 15 orders each to the browser. Its "total spent" counted only the last 15 orders.
6. **Review summary** counted only part of the reviews.
7. **No error pages**, no security headers, no central error log.
8. **Uploads** allowed 5 and 10 MB, but Vercel stops at 4.5 MB.
9. **Page buttons** on the reviews page: one for every page, so the screen scrolled sideways.
10. **Files written to Vercel's disk** would disappear when Cloudinary is not set up.

## 4. Critical issues fixed

1. **Request keys** (`lib/idempotency.ts`, `lib/request-key.ts`): each write carries a key. A repeat gets the first answer and is not done again. This covers payments, delivery orders, finance, stock and supplier payments.
2. **Locks**: the order, table, booking list, stocktake, purchase, shift and settlement are locked and read again before they change.
3. **Online payments**: one valid payment page per order. A refunded payment stays refunded. If a customer still pays twice, both are recorded and staff are told.
4. **Receipt numbers** are random enough never to clash.
5. **Restore** stops, and changes nothing, when a new order arrived in the meantime.
6. **A slow email service** no longer keeps the cashier waiting: the reply comes within 2.5 seconds and the email continues.

## 5. Performance improvements

1. **Customers**: paging, search and totals in the database.
2. **Menus** for guests, till and delivery are cached per restaurant and renewed on every change.
3. **Search boxes** wait 250 ms, cancel the older request and never show an older answer. Eight fast keystrokes caused 2 requests.
4. **Sales reports**: later discounts are read once instead of once per order.
5. **Dashboard**: top dishes and unpaid bills are counted in the database.
6. **Live updates**: bell and badges are spread over time. A login no longer reloads everyone's screens.
7. **Pictures** come in the needed size, and load when they are scrolled to.
8. **Kitchen screen** redraws only the timers, not everything.
9. **Order export** is read in parts of 2,000.

## 6. Security improvements

1. **Logins**: a limit per address as well as per account. Changing a password ends other logins.
2. **Limits shared by all servers** for login, reset, codes, registration, public orders, bookings, reviews, complaints, uploads and AI. They count per person or table where possible, so shared Wi-Fi keeps working.
3. **Headers**: clickjacking protection, HSTS, no content guessing, referrer and permission rules.
4. **Restaurant checks** added for complaint bookings and stock locations.
5. **AI assistant** answers only from areas the person may open.
6. **Unsigned WhatsApp messages** are refused in production. Logs contain no phone numbers or message text.
7. **Till cart and device settings** are stored per person or restaurant in the browser.
8. **Print windows** escape names, so a name cannot run a script.

**Checked by direct requests** (`tests/load/access.mjs`):

1. **101 private routes** refused a stranger.
2. **109 routes** called by another owner showed nothing of the first restaurant.
3. **273 write attempts** at another restaurant's records changed nothing. Most were stopped by the form check, so the integration tests cover the deeper rules.
4. **No role** caused a server error.

## 7. Database optimisations

`prisma/phase09_5.sql` adds **2 tables and 12 indexes** on existing tables. Each index was measured first (median, local, 50,000 orders):

| Query | Before | After |
|---|---|---|
| Payments list | 15.9 ms | 0.12 ms |
| Payments of a week | 26.1 ms | 0.61 ms |
| Points of an order | 5.7 ms | 0.05 ms |
| Deliveries list | 2.1 ms | 0.11 ms |
| Customer picker | 2.7 ms | 0.06 ms |
| Sales of one dish | 18.1 ms | 0.34 ms |

1. **Four planned indexes were left out** because they did not help. One of them made six-month reports slower.
2. **Text search index** (`pg_trgm`) was not added: search takes 8 to 24 ms.
3. **Migration history**: the project has no `prisma/migrations`. Changes are SQL files, so this one follows the same method.

## 8. Real-time results

Local, separate sessions, production build:

| Measurement | Median | Slowest 5% |
|---|---|---|
| Database change to open screen | 35 ms | 75 ms |
| Guest order to owner's screen, 50 people active | 132 ms | 239 ms |
| Guest order to owner's screen, 100 people active | 138 ms | 872 ms |
| **Return after the live connection is cut** | 1.3 s | 1.3 s |

1. **15 of 15 screens** came back after the cut and loaded what they had missed.
2. **0 of 120** changes were missed. **0** reached another restaurant.

## 9. Load results

**Measured locally**: one laptop (4 cores, 16 GB) running the server, PostgreSQL 17 and the simulated people together. Production build, 10 restaurants, 50,006 orders, thinking time between clicks, outside services off. **Not staging, not Vercel.**

| Concurrent Users | Requests/s | Average | P95 | P99 | Error Rate | Database Connections | Real-Time Sync Latency (P95) | CPU | Memory | Pass/Fail |
|---|---|---|---|---|---|---|---|---|---|---|
| 10 | 2.7 | 118 ms | 255 ms | 562 ms | 0% | 30 | 551 ms | 32% | 263 MB | **Pass** |
| 25 | 7.0 | 105 ms | 261 ms | 392 ms | 0% | 30 | 241 ms | 65% | 288 MB | **Pass** |
| 50 | 15.0 | 132 ms | 323 ms | 683 ms | 0% | 30 | 239 ms | 121% | 347 MB | **Pass** |
| 100 | 27.3 | 364 ms | 1,408 ms | 2,241 ms | 0% | 30 | 872 ms | 196% | 395 MB | **Fail** (speed) |
| 250 | 37.9 | 2,604 ms | 7,111 ms | 8,804 ms | 0% | 30 | 1,438 ms | 236% | 573 MB | **Fail** (speed) |
| 500 | 40.3 | 7,092 ms | 13,416 ms | 15,316 ms | 0% | 31 | 1,089 ms | 243% | 641 MB | **Fail** (speed) |
| 1,000 | - | - | - | - | - | - | - | - | - | **Not run** |

CPU: 100% is one of 8 processor threads, server only.

1. **Highest stable load**: **50 people** with every target met.
2. **Why it stops**: the laptop's processor is full. Queries stay short.
3. **1,000 was not run** because 500 was already past the stop limit (P95 over 8 seconds).
4. **Spike**: 20 people, then 200, then 20 again. No errors. At 200 the slowest 5% took 5.7 s; back at 20 it was 0.39 s again.
5. **Sustained**: 25 people for 10 minutes. P95 stayed between 174 and 234 ms, and memory between 386 and 550 MB without growing.
6. **After all runs** (`tests/load/consistency.mjs`): 12 checks on money, stock, receipts and relations found **0 faults** in 2,099 new orders, 249 payments and 148 bookings.

## 10. Before and after

Both versions ran on the same laptop in turn, on copies of the same data.

| Screen, largest restaurant | Before | After |
|---|---|---|
| Customer search | 915 ms, 2,676 kB | **88 ms, 4 kB** |
| Customers page | 1,183 ms, 3,395 kB | **248 ms, 346 kB** |
| Unpaid bills | 408 ms | **132 ms** |
| Overview, six months | 731 ms | **490 ms** |
| Dish profit, six months | 995 ms | **799 ms** |
| Loyalty, first opening | 33.5 s | **1.6 s** |
| Middle value of 45 screens | 58 ms | 62 ms (no real change) |

| People at once | P95 before | P95 after | Writes P95 before | Writes P95 after |
|---|---|---|---|---|
| 50 | 642 ms | **484 ms** | 442 ms | 539 ms |
| 100 | 2,315 ms | **1,697 ms** | 1,422 ms | **1,329 ms** |
| 250 | 12,201 ms | **11,660 ms** | 9,523 ms | **5,806 ms** |

1. **The laptop's speed varied by more than 2 times** between runs. The first measurement of the old version reached 100 people at 484 ms. Compare only rows measured together.
2. **Figures**: 221,205 values from 324 answers were compared. All money figures are the same. Two things differ on purpose: the review summary now counts all reviews, and payment methods have a fixed order. Clock times and card numbers made at random also differ. Top dishes differed only because some made-up orders were dated in the future.
3. **Customer totals** (separate check): they now count all orders, not the last 15.

## 11. Known limitations

1. **Dish profit over six months** takes 0.8 s for 19,000 orders, above the 500 ms target.
2. **Supplier balances** and complaint figures still read the full history.
3. **Inventory lists** show at most 300 to 1,000 rows.
4. **Expired login**: an open screen keeps trying to reconnect instead of saying "signed out".
5. **Repeat protection** works only after the SQL script is applied (Section 14).
6. **Registration** says when an email is already registered.
7. **Webhook settings** in the browser must be entered once again, because they are now stored per restaurant.
8. **Database time zone** must be UTC, which is Neon's default. With another zone, "today" is wrong after midnight.
9. **Two known package warnings** (`deepmerge-ts`, `effect`) come with the Prisma command-line tool, not with code that visitors reach. Update Prisma when a fixed version is out.

## 12. Hosting recommendations

From the official documentation, December 2026. **Nothing was bought or changed.**

| Topic | Free plan | Paid plan | Meaning here |
|---|---|---|---|
| **Vercel jobs** | Once a day | Every minute | The 5 daily jobs fit. More frequent jobs need Pro |
| **Vercel run time** | 300 s | 800 s | Live stream (270 s) and jobs (up to 240 s) fit |
| **Vercel rollback** | Previous version only | Any earlier version | Pro is safer |
| **Vercel memory** | 360 GB-hours a month | Pay by use | **Open streams count for their whole time** |
| **Neon sleep** | After 5 minutes, always | Can be switched off | First visitor after a break waits on the free plan |
| **Neon history** | 6 hours | 7 days (Launch), 30 days (Scale) | Paid plan advised for real money |
| **Neon connections** | 112 at the smallest size | 225 at 0.5, 450 at 1 | Use the pooled address for the app |

1. **To start**: Vercel Pro and Neon Launch, with sleep switched off during opening hours.
2. **Before growth**: repeat the load test on a Vercel preview with a **separate Neon branch**.
3. Commercial use of Vercel's free plan was not stated on the pages read. Check the terms.

## 13. Environment variables

1. **No new variable is needed** and no value was changed.
2. **Check that these are set** on Vercel: `DATABASE_URL` (pooled), `AUTH_SECRET`, `CRON_SECRET`, `BACKUP_ENCRYPTION_KEY`, the three `CLOUDINARY_*`, the email settings, and `STRIPE_WEBHOOK_SECRET` when cards are used.
3. **`REALTIME_DATABASE_URL`** (optional): a direct address. Without it the app derives one from `DATABASE_URL`.
4. **`WHATSAPP_APP_SECRET`** is now required in production to receive WhatsApp events.

## 14. Migration instructions

1. **Make a backup** first (Settings, Backup) or a Neon branch.
2. **Outside opening hours**, run the script. It adds tables and indexes and changes no existing row. It can be run twice.

```powershell
pnpm exec prisma db execute --file prisma/phase09_5.sql --schema prisma/schema.prisma
```

3. **Renew the live-update triggers**, so that logins stop reloading all screens:

```powershell
pnpm db:realtime
```

4. **Verify**: open `/api/health`. It must say `"status":"ok"` and `"liveUpdates":"on"`.
5. **Order**: the app also works before the script. Until then repeats are not recognised, and limits count per server.

## 15. Rollback strategy

1. **App**: Vercel, Deployments, previous version, Instant Rollback. The old version works with the new tables.
2. **Database**, only if needed. This removes only what the script added:

```powershell
pnpm exec prisma db execute --file prisma/phase09_5.rollback.sql --schema prisma/schema.prisma
```

3. **Data**: restore from the app's backup, or from Neon's history.
4. **Tested**: apply, roll back and apply again, on two local databases.

## 16. Files modified

**154 changed and 34 new files**, this report included. Most important:

1. **Payments and orders**: `lib/payments/`, `services/operations.service.ts`, `services/pos/`, `services/receipt.service.ts`
2. **Safety**: `lib/idempotency.ts`, `lib/request-key.ts`, `lib/rate-limit.ts`, `lib/outside.ts`, `lib/background.ts`
3. **Speed**: `lib/tenant-cache.ts`, `services/menu-cache.service.ts`, `services/customer.service.ts`, `services/analytics/facts.service.ts`
4. **Live updates**: `lib/realtime/`, `components/realtime/hooks.ts`, `prisma/realtime.sql`
5. **Errors**: `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx`, `instrumentation.ts`, `lib/log.ts`
6. **Database**: `prisma/phase09_5.sql`, `prisma/phase09_5.rollback.sql`, `prisma/schema.prisma`
7. **Tests**: `tests/hardening.test.ts`, `tests/integration/hardening.itest.ts`, `tests/load/`

## 17. Tests performed

| Test | Result |
|---|---|
| Prisma validate and generate, type check | Pass |
| ESLint on all changed files | Pass. **2 older errors** remain in `ShiftClockPill.tsx` and `AiSettingsPanel.tsx`, which were not changed |
| Unit tests | **392 of 392** |
| Integration tests, 21 suites | **280 of 280** |
| Production build | Pass |
| Browser: 34 staff pages as 6 roles, 7 guest pages, desktop and phone | Pass, no script errors |
| Browser memory over 60 page changes | 6, 9, 9, 9 MB |
| Backup and restore: records, relations, totals | 24 of 24 |

**The ten business scenarios**:

| # | Scenario | Evidence |
|---|---|---|
| 1 | **Rush hour** | Mixed guests and staff, 10 to 500 people, no errors |
| 2 | **Last stock** | 8 tills, 3 portions: 3 sales, 5 clear refusals |
| 3 | **Same table booked together** | 6 parties, 1 booking |
| 4 | **Duplicate payment** | 8 devices, 1 payment. Same event 6 times, 1 credit |
| 5 | **Network interruption** | Live connection cut, all 15 screens back in 1.3 s |
| 6 | **External failure** | Silent mail server: payment saved, quick reply, failure recorded |
| 7 | **Several owners** | 109 reads and 273 writes across restaurants, nothing leaked or changed |
| 8 | **Financial consistency** | 12 checks after the load runs, 0 faults |
| 9 | **Demo workspace** | 4 demo suites, 64 tests |
| 10 | **Long running** | 10 minutes of steady use, no slowdown, no memory growth |

**Run them again**, on a local database only:

```powershell
pnpm test
```

The load tools in `tests/load/` refuse any address that is not this computer.

## 18. Tests not performed

1. **Vercel and Neon**: speed, connection limits, cold starts, network delay.
2. **Real services**: email, WhatsApp, Stripe, Cloudinary, Gemini, maps.
3. **Real phones, printers and slow mobile networks.** Phone size was tested in a desktop browser.
4. **1,000 people**, and runs longer than 10 minutes.
5. **Failover** to a second server. The shared parts were tested in the database only.

## 19. Production blockers and readiness

**Verdict: READY WITH LIMITATIONS**

1. **Before opening**: apply `prisma/phase09_5.sql` and run `pnpm db:realtime` on Neon. Your approval is needed.
2. **Before opening**: one real test of email, card payment with refund, and picture upload on Vercel.
3. **Before more than a few restaurants**: a load test on a Vercel preview with its own Neon branch.
4. **Advised**: the project has **no automatic checks**. Add a GitHub workflow with type check, lint, unit tests, build and `pnpm audit`, and a pre-commit hook with lint and a secret scan.

No known critical error remains open.

## 20. Commit message

```text
perf(core): harden payments, security and speed for production (Phase 09.5)

- Recognise repeated requests for payments, stock, finance and delivery
- Lock orders, tables, bookings, stocktakes and settlements while they change
- Close account takeover by ended logins and the delivery code leak
- Add shared request limits, security headers and time limits for services
- Page and search customers in the database, cache menus per restaurant
- Recover live screens after lost requests and spread reloads
- Add error pages, structured error logs and safe daily jobs
- Add indexes and tables in prisma/phase09_5.sql with rollback
- Add hardening, access, outage and load tests

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
```
