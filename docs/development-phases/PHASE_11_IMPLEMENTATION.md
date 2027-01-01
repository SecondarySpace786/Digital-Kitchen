# Phase 11 — App Install, Offline Till, Sync and Order Numbers

## 1. What works now

| Area | Where | Result |
| --- | --- | --- |
| **Order numbers** `ORD-482731` | `lib/order-number.ts`, `services/orders/order-number.service.ts` | Random, unique per restaurant, never reused, used by every way to order |
| **Order places** (Table, Delivery, Takeaway, Pickup) | `lib/order-place.ts` | One helper for all screens, tickets, receipts and messages |
| **Offline till** | `features/pos/`, `app/offline/pos` | Orders and **cash** on the device, survive refresh and browser restart |
| **Sync** | `lib/offline/engine.ts`, `services/offline/offline-sale.service.ts` | Each sale is recorded **once**, whatever happens to the answer |
| **Sync Center** | `features/sync/SyncCenter.tsx`, tab beside Orders | Waiting sales, decisions, history, storage, install |
| **Service worker** | `lib/offline/worker-source.ts`, served at `/sw.js` | Keeps two public pages and their files, no private page, no API answer |
| **Updates** | `lib/offline/app-update.ts` | Offered, never forced |
| **Guest orders** | `lib/cx/unconfirmed-send.ts` | A lost answer never leads to a second order |

## 2. How an offline sale travels

```
 Till (no connection)
   |  1. saved in IndexedDB (committed before "Saved" is shown)
   |     LOCAL-482731, paper kitchen ticket, provisional receipt
   v
 Queue on the device  --- one tab at a time, oldest first, 2 s ... 5 min waits
   |  2. POST /api/pos/offline  (same id every time)
   v
 Server checks: restaurant, person, permission, age, prices, table, drawer
   |                                   |
   | fits                              | does not fit
   v                                   v
 Order + payment + stock + ledger   REVIEW: nothing is booked
 in ONE transaction                 a supervisor decides, with a reason
   |
   v
 ORD-731904 (note: "Taken offline ..., paper ticket LOCAL-482731")
```

## 3. Rules that protect money

1. **Provisional cash** is shown apart from the drawer and never added to both.
2. Cash is booked when the server has it. The **collection time** and the **person** who took it stay on record.
3. A sale whose price, table, bill or shift changed **waits**. Nothing is guessed.
4. Only a **supervisor** may decide about collected cash. The reason is stored.
5. Waiting sales are **never** cleaned up. Only finished ones are, after 7 days.
6. Sign-out **asks first** and keeps waiting sales on the device.

## 4. Needs a connection

1. Card, wallet and bank payments, refunds.
2. Coupons, points and rewards.
3. Delivery priced by zone or distance.
4. Discounts above the limit, unless a supervisor sells.
5. Approving guest orders, past orders, customer search.

## 5. Limits to know

1. Waiting sales live **in that browser only**. Clearing its data, a private window, or a lost device deletes them.
2. The saved menu is marked old after **24 hours** and cannot be sold from after **72 hours**.
3. A sale older than 72 hours needs a supervisor.
4. Kitchen screens do not see an order before the server has it. Use the paper ticket.
5. Devices do not talk to each other without the server.

## 6. Database

1. `prisma/phase11.sql` adds **2 tables**: `IssuedOrderNumber`, `OfflineSale`. It changes no existing row and can run twice.
2. Without it, orders still get six-digit numbers. Only offline selling stays off.
3. Undo: `prisma/phase11.rollback.sql`. Send all waiting sales first.

4. To update a shared database, use `pnpm db:deploy`, see [DATABASE_WORKFLOW.md](../database/DATABASE_WORKFLOW.md).

## 7. Related

- [Audit report](../audit-reports/PHASE_11_AUDIT_REPORT.md)
- [Testing guide](../testing-guides/OFFLINE_TESTING_GUIDE.md)
