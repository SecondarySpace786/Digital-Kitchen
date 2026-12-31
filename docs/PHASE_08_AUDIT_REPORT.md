# Phase 08 Audit Report: Delivery, Riders and Live Tracking

**Date**: 31 December 2026. **Base**: commit `4c3ceb9`. **Design notes**: [PHASE_08_IMPLEMENTATION.md](PHASE_08_IMPLEMENTATION.md)

## Summary

1. The first implementation was mostly **screens and formulas without effect**. Checkout, orders, riders, finance and backup did not use its zones, prices, assignment, codes or settlements.
2. There was **no map, no GPS and no rider login**.
3. Phase 08 was **rebuilt** on real tables and connected to all of these.
4. **All final checks pass** on an isolated local database with made-up data.
5. **Nothing was changed** on the live Neon database. No real message, payment or refund was made.
6. **Not verified**: real phones with real GPS, Vercel, Neon, real email or WhatsApp.
7. **Before use**, the database script in Section F must be applied. Until then the old delivery screens keep working.

---

## A. Review of the first implementation

### A1. Correct

1. **Straight-line distance** formula and the basic change calculation.
2. **Order placing** without duplicates, delivery chat, WhatsApp alert.
3. Connection of delivery orders to **loyalty, customer recognition and stock**.

### A2. Missing

1. **Map**, rider position, location permission, route, live tracking.
2. **Rider login**. Anyone with the rider's web address could open the rider portal.
3. **Delivery proof**, failed and returned deliveries, scheduled orders, saved addresses.
4. **Drawn zones**, zone hours, zone payment methods.
5. **Settlement** steps: opening balance, partial payment, dispute, approval, bookkeeping.

### A3. Incomplete

1. **Assignment, timeout, delivery code and capacity** existed as functions that nothing called.
2. **Settings switches** were saved without any effect.
3. **Demo** had no moving riders.

### A4. Incorrect

1. All delivery data was **unchecked JSON** in one field. Two people saving at once lost one person's work, and settlements could be overwritten.
2. **Invented sample zones** were shown as if they were real.
3. **Tracking** could be opened with a guessable order number. It showed phone, full address and the rider's phone.
4. Almost **any status jump** was accepted. A status change could make an offline rider available.
5. **Checkout** ignored opening hours and allowed payment methods, and lost the cart on refresh.
6. A **"Fill Demo Address"** button was visible to real customers.

### A5. Incorrect money

1. **Every delivered order** counted as cash with the rider, also card and prepaid ones.
2. Rider pay was always **count x fixed amount**, whatever pay model was set.
3. Settlements used only the **last 200 deliveries** and hid negative amounts.
4. **Revenue** counted the delivery fee twice.
5. **Delivered** completed orders that were never paid.
6. The till counted **rider cash as drawer cash**.
7. Orders taken by staff paid the standard fee even with a **free delivery** benefit.

### A6. Missing connections

1. **Finance, payroll, workforce, backup, restore, kitchen** (scheduled orders) and **demo**.

### A7. Visual issues

1. Delivery settings appeared in **two places**, and the operations panel did not follow the page design.
2. Tabs had **no web address**, so back and refresh lost the place.

---

## B. Changes made

### B1. Bugs fixed

1. Every point in A4 and A5.
2. **Found while testing** the new work:
   1. The till could **freeze** under load: it looked up the delivery zone on a second connection inside the sale.
   2. Two very quick presses of **Place order** made two orders.
   3. Checkout reloaded rewards **endlessly** and never showed the bill.
   4. Dishes **without a size** could not be priced.
   5. Ordering **the same food again** in the same tab returned the first order instead of a new one.
   6. A new rider looked **available** before any shift.
   7. The demo ran for minutes **before any rider moved**, and "Complete delivery" failed for generated orders.
   8. On phones, the open **tab** could be out of sight, and the assistant button covered the rider's **Decline** button.

### B2. Features added

1. **Delivery** page with 8 tabs, each with its own web address.
2. **Rider workspace** with the rider's own staff login: orders, map, cash, earnings, history, alerts, profile.
3. **Live map** for managers, riders and customers.
4. **Zones** as circle, drawn area or area names, with fee, hours, minimum order and payment methods.
5. **Automatic assignment** with the reason shown, answer time and next rider.
6. **Delivery code**, photo proof, failed, returned and repeated deliveries.
7. **Scheduled orders**, saved addresses, honest arrival ranges.
8. **Settlements**, earnings by 5 ways of paying, link to payroll and finance.
9. **Analytics** with CSV and PDF, and **19 demo controls**.

### B3. Business rules: please confirm

| No. | Rule | Before | Now |
| --- | --- | --- | --- |
| 1 | **Delivered** | Order completed | Completed only when **paid** |
| 2 | **Cash** | Every order | Only **cash orders**, booked once at the door |
| 3 | **Unpaid hand-over** | Not noticed | Needs a reason, managers are told |
| 4 | **Part payment at the door** | No rule | **Not possible** |
| 5 | **Fee changed by staff** | Free input | Needs a **reason**, kept in the history |
| 6 | **Approving a settlement** | Anyone | **Not the person who made it** |
| 7 | **Rider pay** | One rule | Settlement **or** payroll, never both |
| 8 | **Tracking an old order** | Number is enough | Number **and phone** |
| 9 | **Service charge** | Differed by channel | **None** on deliveries |

### B4. Finance

1. Customers' cash, rider pay and restaurant income are **three separate accounts**.
2. Cash with riders is **not revenue** and **not drawer cash**.
3. Every booking has a **unique key** and can be reversed. Nothing is overwritten.

### B5. GPS

1. Uses the **browser's location**. Starts only after the rider agrees and is on shift.
2. Without network nothing is queued. The **newest** position is sent when the network is back, and old ones are **marked as old** on the map.
3. A customer sees the rider only when **their order is the next stop**.

### B6. Map

1. **Leaflet**, free and without a key. It loads only on pages with a map.
2. Another map service needs only a changed **environment name**.

### B7. Customer experience

1. Texts in **English, Roman Urdu and Urdu** (right to left).
2. Cart and typed data **survive a refresh**.
3. The confirmed customer's **name** and **addresses** are offered.
4. Complaints, rating and **order again** from the tracking page.

### B8. Database and speed

1. **15 new tables**. **No existing column or row changes.**
2. Totals are calculated **in the database**, lists are paged.
3. Row locks and unique keys stop double use.

---

## C. Feature matrix

**Tests**: **U** unit, **I** integration (real Postgres), **B** browser, **S** simulated GPS, **C** code inspected.

| Feature | Before | Problem | Change | Tested | Final status |
| --- | --- | --- | --- | --- | --- |
| **Navigation, 8 tabs** | Partial | No web address | Tabs in the address | U B | Fixed and Verified |
| **Dashboard, 21 numbers** | Partial | Wrong totals, server time | Real totals, restaurant time | I B | Fixed and Verified |
| **Order list and details** | Partial | No paging, few filters | Search, filters, CSV, 13 actions | I B | Fixed and Verified |
| **Lifecycle, 17 stages** | Partial | Any jump allowed | Server checks each step | U I B | Fixed and Verified |
| **Rider management** | Partial | Not linked to staff | One staff login each | I B | Fixed and Verified |
| **Rider login** | None | Open web address | Staff login only | I B | Implemented and Verified |
| **Availability** | Partial | Changed by accident | Follows shift and work | U I B | Fixed and Verified |
| **Automatic assignment** | Function only | Never called | Scored, timed, repeated | U I B | Fixed and Verified |
| **Live map** | None | Missing | Three views | B S | Implemented and Verified |
| **GPS** | None | Missing | Browser location | I B S | Implemented and Verified (simulated) |
| **GPS on a real phone** | None | Missing | Same code | - | **Not Tested** |
| **GPS with a locked screen** | None | Browsers stop it | Explained to the rider | C | Blocked (needs a native app) |
| **Zones** | Distance only | Never used | Circle, area, names | U I B | Fixed and Verified |
| **Pricing** | Two formulas | Trusted the browser | Server only | U I B | Fixed and Verified |
| **Checkout** | Partial | Few checks | All cases in D5 | I B | Fixed and Verified |
| **Customer tracking** | Partial | Private data visible | Secret address, live map | I B S | Fixed and Verified |
| **Arrival time** | Fixed minutes | Not honest | Range, moves when late | U I B | Fixed and Verified |
| **Scheduled orders** | Switch only | No effect | Times, capacity, kitchen | U I | Fixed and Verified |
| **Delivery code** | Function only | Never used | Hash, limits, new code | U I B | Fixed and Verified |
| **Photo proof** | None | Missing | Private storage | I | Implemented and Verified |
| **Cash on delivery** | Incorrect | Wrong amounts | Booked once | U I B | Fixed and Verified |
| **Rider earnings** | Incorrect | One formula | 5 ways of paying | U I B | Fixed and Verified |
| **Settlements** | Incorrect | Wrong, overwritable | Full steps, approval | U I B | Fixed and Verified |
| **Several stops** | None | Missing | Suggested order | U I | Implemented and Verified |
| **Failed and returned** | Status only | No steps | Reason, decision, refund | I | Fixed and Verified |
| **Customer recognition** | Working | No packing advice | Advice for staff only | I B | Fixed and Verified |
| **Complaints** | Partial | Not from tracking | Four cases tested | I B | Fixed and Verified |
| **Loyalty** | Partial | Free delivery ignored | Benefits and coupons | I B | Fixed and Verified |
| **Finance and payroll** | None | Missing | Books balance | I B | Implemented and Verified |
| **Notifications** | Partial | Few events | Alerts, two emails | I B | Fixed and Verified |
| **Real email, WhatsApp** | Existing | Not sent in tests | - | C | Implemented but Unverified |
| **Settings** | Switches | No effect | All used by the server | U I B | Fixed and Verified |
| **Analytics, CSV, PDF** | Partial | Last 150 only | Whole period | I B | Fixed and Verified |
| **Demo, 19 controls** | None | Missing | Real services, demo data | I B S | Implemented and Verified |
| **Backup and restore** | None | Missing | No codes or live positions | I | Implemented and Verified |
| **Roles and separation** | Partial | Too open | Checked on the server | I B | Fixed and Verified |
| **Mobile and dark mode** | Partial | Wide tables | 8 widths | B | Fixed and Verified |
| **Road distance** | None | Needs a service | Estimate, optional service | U C | Implemented but Unverified |
| **Address search** | None | Needs a service | Optional service | C | Implemented but Unverified |

---

## D. Test results

### D1. Totals of the last runs

| Kind | Run | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| **Unit** (whole project) | 319 | 319 | 0 | 0 |
| **Integration** (local Postgres) | 192 | 192 | 0 | 0 |
| **Browser**, delivery | 78 | 78 | 0 | 0 |
| **Browser**, earlier phases | 95 | 95 | 0 | 0 |
| **Total** | **684** | **684** | **0** | **0** |

1. **Integration**: delivery flow 14, money 13, connections 10, restore 5, delivery demo 6, backup 23, campaigns 14, complaints demo 29, loyalty demo 17, loyalty 19, offers 19, loyalty finance 6, loyalty restore 5, till 12.
2. **Browser, delivery**: full journey 20, checkout problems 12, pages and sizes 22, demo 6, update times 3, before the database script 15.
3. **Browser, earlier phases**: table journey 18, loyalty journey 17, group order 13, split bill 6, campaigns 7, editors 10, settings 9, live updates 9, limits 2, demo 4.
4. **TypeScript**: 0 errors. **ESLint** on changed files: 0 errors. **Production build**: succeeded.
5. After the integration run, only **display texts and number wrapping** changed. TypeScript, ESLint, unit tests, build and the main browser checks were repeated after that.
6. Some browser runs failed first because of **the test scripts** (server not started, two heavy runs on a database that allows one transaction, steps written for old rules). They were corrected and passed.
7. The browser checks are **not part of the project**, so they do not run by themselves.

### D2. Money

| Case | Expected and measured |
| --- | --- |
| **Fee** for 1, 2, 3, 5, 10 km | 100, 100, 130, 190, **340** |
| Bill 2,750, received 3,000 | Change **250**, recorded 2,750 once |
| 3,000 - 1,000 | **2,000** |
| 2,000 - 200 + 150 | **1,950** |
| 10 deliveries at 100, cash 15,000 | Pay **1,000**, cash stays apart |
| 2,000 + 15,000 - 5,000 | **12,000** to hand in |
| Pay 1,000 + 200 | **1,200** |
| Net, only if allowed | **10,800** |
| Journey order 2,000 - 400 + 130 | **1,730** in order, cash, settlement and books |

### D3. Full journey: 25 steps, four people at once

1. **Customer, owner, kitchen and rider** worked in separate browser sessions.
2. Order, coupon, zone fee, kitchen, automatic rider, live map, code, cash, receipt, points, settlement and review: **all pass**.
3. At the end the **books balance** and the history has 12 entries.

### D4. Rider choice

1. The nearest rider with room is offered the order, **with the reason**.
2. Two people assigning at once: **one succeeds**. A late answer is refused.

### D5. Checkout problems

| Case | Result |
| --- | --- |
| **Location refused** | Explained, order still possible |
| **Wrong or outside address** | Refused, button closed |
| **Closed**, **sold out**, **too small**, **bad phone** | Refused with a reason |
| **Price changed** | New price is used or asked again |
| **Fee or total changed in the browser** | Ignored or refused |
| **Two quick presses**, **same request twice**, **slow internet** | One order |
| **Same food ordered again** | A new order |
| **Refresh** | Cart and typed data stay |

### D6. GPS

1. **Simulated only**: the test browser was given positions. The customer's and owner's maps followed.
2. **Real phone: not tested.** Nobody should call live GPS verified until H1, steps 3 to 7 are done.

### D7. Update times

1. **21 changes** between open screens, measured alone on one computer.

| Median | 90 of 100 within | Slowest |
| --- | --- | --- |
| **1.0 s** | **1.7 s** | **2.3 s** |

2. The local database cannot send Postgres notifications, so a **test bridge** passed them on. **Neon and Vercel times are not measured.**

### D8. Privacy and roles

1. A tracking page shows **only its own order**. After the end, contact details disappear.
2. Riders never see the code, internal notes or complaint history.
3. **Kitchen and rider** cannot open the delivery page. Another restaurant gets nothing.

### D9. Mobile, backup, build

1. Every tab was checked at **320, 375, 390, 430, 768, 1024, 1366 and 1920** pixels without sideways scrolling. These are browser sizes, **not real phones**.
2. **Dark mode** and **Urdu** were looked at on screenshots.
3. **Restore**: finished trips stay finished, cash and settlements are not doubled. Codes and live positions are **not in the file**.
4. **Screenshots**: [docs/screenshots/phase08](screenshots/phase08/)

---

## E. External services

| Purpose | Now | Key needed | Name in the environment | Cost and limits |
| --- | --- | --- | --- | --- |
| **Map pictures** | OpenStreetMap | No | `DELIVERY_MAP_TILE_URL`, `DELIVERY_MAP_ATTRIBUTION` | Free, for light use, **no guarantee**. Heavy use needs another provider |
| **Road distance** | Off, estimate from straight line | No | `DELIVERY_ROUTING_URL` | OSRM format. The public demo server is **not for business use** |
| **Address search** | Off, pin on the map | No | `DELIVERY_GEOCODING_URL` | Nominatim format. Public server: **1 request per second** |
| **Location** | Browser | No | - | Free, needs **HTTPS** and permission |
| **Scheduled job** | Vercel Cron | Yes | `CRON_SECRET` | Free plan: **once a day** |

1. **No paid service** is required.
2. **Background GPS**: a browser sends positions only while the page is **open and visible**. The screen is kept awake where the phone allows it. Sending with a locked phone needs a **native app**.
3. The scheduled job is only a safety net. Offers and warnings also run **when anyone uses the system**.

---

## F. Database status

1. **Prisma schema**: valid, and it matches `prisma/phase08.sql`.
2. **Missing on live**: 15 tables: `DemoRides`, `DeliveryConfig`, `DeliveryZone`, `DeliveryJob`, `DeliveryAssignment`, `DeliveryEvent`, `DeliveryCode`, `DeliveryProof`, `RiderProfile`, `RiderLocation`, `DeliveryTrackPoint`, `RiderSettlement`, `RiderCash`, `RiderEarning`, `CustomerAddress`. **No missing columns.**
3. **Live database**: not read and not changed. It is **unknown** whether the Phase 06 and 07 scripts were applied there.
4. **Kept**: every order, delivery, rider and payment.
5. **Not carried over**: zones, pay rules and settlements typed into the first version. They stay in the old field but are **not used**. Enter them again.

### F1. Steps for you

1. **Back up**: create a Neon branch or a full backup.
2. **Check** what exists, in the Neon SQL editor:

```sql
SELECT to_regclass('"ServiceRecovery"') AS phase06, to_regclass('"LoyaltyProgram"') AS phase07, to_regclass('"DeliveryJob"') AS phase08;
SELECT (SELECT COUNT(*) FROM "Order") AS orders, (SELECT COUNT(*) FROM "Delivery") AS deliveries, (SELECT COUNT(*) FROM "DeliveryRider") AS riders;
```

3. If `phase06` or `phase07` is empty, apply those **first, in this order**:

```powershell
pnpm exec prisma db execute --file prisma/phase06.sql --schema prisma/schema.prisma
```

```powershell
pnpm exec prisma db execute --file prisma/phase07.sql --schema prisma/schema.prisma
```

4. Apply Phase 08:

```powershell
pnpm exec prisma db execute --file prisma/phase08.sql --schema prisma/schema.prisma
```

5. Update the live-update triggers:

```powershell
pnpm db:realtime
```

6. **Verify**: run step 2 again. `phase08` must show a name. **The three counts must be the same.**

### F2. Undo

1. `prisma/phase08.rollback.sql` removes the 15 new tables. It **deletes zones, rider cash, earnings and settlements**, so back up first.
2. Orders, deliveries, riders and payments stay.
3. **Never use** `migrate reset`, `--force-reset` or `--accept-data-loss`.

---

## G. Remaining issues

### Critical

1. None found in local testing.

### High

1. **Database script** is not applied. Phase 08 stays off until then.
2. **Real phones and real GPS** were not tested.
3. **Nothing was tested on Vercel or Neon.** Use a preview with a Neon branch first.

### Medium

1. **GPS stops** when the rider locks the phone or changes to another app.
2. **Map pictures** come from a free service without a guarantee. Choose a provider before heavy use.
3. **`CRON_SECRET`** must be set in Vercel.
4. **Email and WhatsApp**: check the sender domain and the approved template.
5. **No automatic checks**: there is no CI and no pre-commit hook. Set up lint, types, tests, **secret scanning** and **dependency audit**.

### Low

1. **Fees per area name** from the old settings still work but cannot be edited. Use an **area-name zone**.
2. The **phone number** of a confirmed customer is not filled in, so the customer types it once per tab.
3. Two links to the closed rider address remain on the **old screens** used before the script.
4. **Two older ESLint errors** in `ShiftClockPill.tsx` and `AiSettingsPanel.tsx`.

---

## H. Readiness

| Area | Assessment | Reason |
| --- | --- | --- |
| **Delivery Dashboard** | Ready for preview | Numbers match the database |
| **Delivery Management** | Ready for preview | Full journey passes |
| **Rider Management** | Ready for preview | Tested with staff accounts |
| **Rider Login** | Ready for preview | Old open address closed |
| **Rider Mobile Workspace** | Partly ready | Phone sizes tested, **real phones not** |
| **Live GPS Tracking** | Partly ready | **Simulated GPS only** |
| **Live Map** | Ready for preview | Free map without guarantee |
| **Automatic Rider Assignment** | Ready for preview | Reasons and timeouts tested |
| **Delivery Zones** | Ready for preview | All three kinds tested |
| **Delivery Pricing** | Ready for preview | All given examples match |
| **Customer Tracking** | Ready for preview | Live and private |
| **Delivery OTP** | Ready for preview | Limits tested |
| **COD Management** | Ready for preview | Never booked twice |
| **Rider Earnings** | Ready for preview | Kept apart from cash |
| **Rider Settlements** | Ready for preview | All given examples match |
| **Finance Integration** | Ready for preview | Books balance |
| **Workforce Integration** | Ready for preview | Shifts and payroll tested |
| **Customer Recognition** | Ready for preview | Riders see only what they need |
| **Loyalty Integration** | Ready for preview | Points, coupons, free delivery |
| **Demo Simulation** | Ready for preview | Real restaurant untouched |
| **Backup and Restore** | Ready for preview | Repeat changes nothing |
| **Production Deployment** | **Not ready** | G, High 1 to 3 |
| **Readiness to begin Phase 09** | After G, High 1 to 3 | Phase 09 was not started |

### H1. Check it yourself, in a preview

1. **Settings > Delivery**: check the rules. **Delivery > Delivery Zones**: add a zone and test a price.
2. **Delivery > Riders**: add a rider **with a staff account**.
3. On a **real phone** over HTTPS, log in as the rider, start the shift and **share the location**.
4. On another phone, order as a customer and set the **pin**. The fee must match the zone.
5. Approve and prepare the order. The rider gets an **offer** and accepts.
6. Drive a short way. The marker moves on the **owner's** and the **customer's** map.
7. **Lock the rider's phone** for two minutes. The map must say the position is **old**.
8. Enter a **wrong code**, then the right one. Take the cash.
9. **Delivery > Settlements**: settle. A **second person** approves.
10. **Finance > Reports**: cash with riders goes back to zero, and debits equal credits.
11. In Vercel, open **Cron Jobs** and run `/api/cron/delivery` once. It must answer 200.
