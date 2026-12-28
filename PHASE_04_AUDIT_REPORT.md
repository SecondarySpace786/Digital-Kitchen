# Phase 04 audit: Point of Sale

**Audited:** commit `56fa531`. **Fixes:** in the working tree, not committed. **Date:** 28 December 2026.

**Nothing touched your live database.** All testing used a throwaway local database in a copy of the project.

## 1. Before you use it

1. Run **`prisma/phase04.sql`** on the live database right after deploying. It only creates two new tables.
2. Until it runs, selling works, but **holding orders, POS settings, backup and demo reset** do not.
3. Run `pnpm prisma generate` and restart your dev server. My own `generate` failed because the running server had the engine file locked.
4. Rollback: `prisma/phase04.rollback.sql`. It drops the two tables and their saved carts and settings.

## 2. What Antigravity got right

1. **Existing models reused:** orders, payments, receipts, tables, customers, menu.
2. **Screen layout:** product grid with a cart beside it, order types, categories.
3. **Table picker**, **customer display** page and **keyboard shortcuts**.

## 3. Serious problems found and fixed

1. **Price tampering:** the server charged whatever price the browser sent.
2. **Paid food never cooked:** checkout marked orders completed and served.
3. **Stock never deducted.**
4. **Tips booked as sales**, then counted again as tips owed.
5. **Cross-restaurant write:** table and customer ids were not checked against the signed-in restaurant.
6. **No payment checks:** overpayment, double submit and two cashiers were all possible.
7. **Dine-in orders had no table visit**, so QR bills and table orders never met.
8. **Holds were real orders** that showed up in approvals and bills, and lost options on resume.
9. **Delivery orders** created no delivery record.
10. **No refunds, cancellation or loyalty.**
11. **Receipt printing** printed the whole page.
12. **Progress file claimed "Verified"** with no tests.

Found while testing my own version, also fixed:

1. The till could take money for a **guest order nobody had approved**.
2. A blank "PKR 0.00" checkout flashed after payment.
3. The **AI button covered Checkout**; dish cards were clipped at 1024 px.
4. Highlighted cards were unreadable in **dark mode**.
5. The phone "View order" button sat below the screen.
6. The till waited for a full reload after every action.

## 4. Requirement coverage

**Verified** = tested as written. **Tested locally** means the throwaway database, not production.

| Requirement | Status | How checked |
| :--- | :--- | :--- |
| POS page, navigation, two-column layout | Fixed and verified | Browser |
| Dine-in, takeaway, walk-in | Fixed and verified | Browser + tests |
| Delivery order | Fixed and verified | Tests only |
| Advance order with deposit | **Missing** | |
| Search by name and category | Fixed and verified | Browser |
| Barcode scan | Fixed and verified | Browser, codes set in POS settings |
| Search by product code, SKU, aliases | **Missing** (menu has no such fields) | |
| Categories and filters | Partially implemented (no "discounted" filter) | Browser |
| Variants, add-ons, notes | Fixed and verified | Browser + tests |
| Combos | Implemented but untested in browser | |
| Cart edit, remove, clear, draft recovery | Fixed and verified | Browser |
| Assign items to guests, per-item status | **Missing** | |
| Hold and resume | Fixed and verified | Browser + tests |
| Percent and fixed discount with limit | Fixed and verified | Browser + tests |
| Per-item discounts, promo codes | **Missing** | |
| Manager approval of a large discount | Partially implemented (manager must be signed in) | Tests |
| Cash, change, quick amounts, keypad | Fixed and verified | Browser + tests |
| Card, JazzCash, Easypaisa, bank | Verified as **manual records** | Browser + tests |
| Live payment gateway at the till | **Blocked** (needs merchant accounts) | |
| Mixed, partial, equal split | Fixed and verified | Browser + tests |
| Split by item or percentage | **Missing** (edit amounts by hand) | |
| Duplicate and concurrent payment | Fixed and verified | Double-click + tests |
| Lost-connection "not confirmed" screen | Implemented but untested | |
| QR order plus cashier items on one bill | Fixed and verified | Browser |
| Table transfer, merge, split | Uses the Floor Map (linked) | Not retested |
| Kitchen routing by station | Fixed and verified | Tests; KDS screen not viewed |
| Kitchen ticket print | Implemented but untested | |
| Inventory deduction, last portion | Fixed and verified | Tests |
| Sales, cost, profit, balanced books | Fixed and verified | Tests |
| Cash drawer reconciliation | Verified | Tests |
| Receipt 58/80 mm, reprint marked | Fixed and verified on screen | Real printer untested |
| A4 layout, WhatsApp receipt from POS | **Missing** | |
| Email receipt | Implemented but untested (email disabled) | |
| Refund (whole payment), cancel order | Fixed and verified | Browser + tests |
| Refund single items or part amounts | **Missing** | |
| Packaging charge, takeaway pickup token | **Missing** | |
| Customers and loyalty | Fixed and verified in tests; customer screen untested | |
| Order history, search, filters, pages | Fixed and verified | Browser |
| Customer display | Verified, **same computer only** | Browser |
| Full screen mode | Implemented but untested | |
| Permissions on the server | Fixed and verified | HTTP + tests |
| Realtime between terminals | Implemented but untested (local database cannot push) | |
| Demo data, 3 scenarios, reset | Fixed and verified | Script |
| Other scenarios in your list | Partially implemented (older demo scenarios cover some) | |
| Backup and restore of POS data | Verified | Restore tests |
| Offline selling | **Missing** | |

## 5. Money, stock and books (measured)

1. **Reference bill:** 3,000 − 10% = 2,700, tax 135, service 54, tip 100 → **2,989**; cash 3,000 → change **11**.
2. **Mixed:** 2,000 + 1,500 + 1,500 = 5,000, balance 0. **Partial:** 3,000 − 1,000 − 1,500 = 500.
3. **Split:** 1,000 ÷ 3 = 333.33 + 333.33 + 333.34.
4. **Stock:** 10 kg chicken, 3 burgers → **9.4 kg**, deducted once.
5. **Profit:** sales 1,950, cost 900, gross **1,050** (53.85%).
6. **Drawer:** 5,000 + 20,000 − 1,000 − 2,000 − 5,000 = **17,000**; counted 16,800 → **short 200**.
7. **QR bill:** 4,622.50 (guest) + 2,526.25 (cashier) = **7,148.75**, paid once.

## 6. Speed (local test database, slower than a real server)

| Dishes | Screen data, median | Size |
| ---: | ---: | ---: |
| 100 | 0.93 s | 61 kB |
| 250 | 1.03 s | 102 kB |
| 500 | 1.19 s | 170 kB |

1. **Send to kitchen:** 1.6 s until the server confirms.
2. **Approve an order:** 0.2 s on an idle server.
3. **Realtime delay:** not measured.

## 7. Roles

| Role | Order | Take payment | Discount | Refund | Approve | Settings |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Owner | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Manager | ✔ | ✔ | ✔ | ✘ | ✔ | ✘ |
| Cashier | ✔ | ✔ | ✔ (up to limit) | ✘ | ✘ | ✘ |
| Waiter | ✔ | ✘ | ✘ | ✘ | ✔ | ✘ |
| Kitchen, Rider, Cleaning | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |

**Your decisions:**

1. I gave the default **Cashier** role the right to create orders. A POS cashier cannot work without it.
2. **Manager cannot refund** by default. Grant it under Team & Roles if you want.

## 8. Other changes you will notice

1. The **AI button is hidden on the POS page**.
2. New database tables: `PosHeldOrder`, `PosSettings`. No existing table changed.

## 9. Checks

1. `prisma validate`, `tsc`, `next build`: **pass**.
2. Unit tests: **116 of 116**.
3. POS integration tests: **12 of 12**.
4. Backup tests: **21 of 22**. The failure is an older gap: the test data has none of the inventory and finance models. POS models are covered.
5. `pnpm lint`: **6 errors**, all older, in `ShiftClockPill.tsx`, `GuestAiMenuChat.tsx`, `AiSettingsPanel.tsx`.
6. **Screen sizes:** 1920×1080, 1366×768, 1280×720, 1024×768, 768×1024, 390×844, 360×800. **1440×900 not checked.** Light and dark.

## 10. Still to do

1. Test on real thermal printers, scanner and a second screen.
2. Measure realtime delay between two tills on the live database.
3. Build the **Missing** rows above, if you want them.
4. Add **CI and pre-commit** lint, test and secret checks. There are none.
