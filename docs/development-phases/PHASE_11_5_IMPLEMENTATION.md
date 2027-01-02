# Phase 11.5: Local Hub & Offline Restaurant Communication

**State:** built, then audited and repaired: see the [audit report](../audit-reports/PHASE_11_5_AUDIT_REPORT.md), whose numbers are newer than section 5. **Not** deployed or applied to the live database.

## 1. What works without internet

| Task | Through the Hub | Device alone (Phase 11) |
| --- | --- | --- |
| New order, table, takeaway | **Yes**, kitchen sees it | Yes, **tell the kitchen** yourself |
| Kitchen steps, per station | **Yes** | No |
| Waiter: ready, served, requests | **Yes** | No |
| Floor: seat, clean, free | **Yes** | No |
| Cash, full or in parts | **Yes**, provisional | Yes, provisional |
| Receipts and kitchen tickets | Hub printers or browser | Browser |
| Stock | Shown, **provisional** | No |
| Card, wallet, bank, refunds | **No** | No |
| Points, coupons, Z report, payroll | **No** | No |
| Delivery by riders | **No**, needs the internet | No |
| Guest QR and online orders | See section 3 | See section 3 |

**Guest phones** cannot use the Hub: they do not trust its certificate, and guests must never be in the staff network.

## 2. Order numbers

1. In the restaurant: `LOCAL-482731`. After synchronization: `ORD-482731`. The local number stays in the order's notes.
2. If two tills draw the same number, the Hub refuses the second and the till takes another **before** printing.

## 3. Online orders during an outage

The cloud notices when the Hub is **silent** (5 minutes by default). Settings, Local Network, Overview offers:

| Choice | Customer |
| --- | --- |
| **Keep accepting** (default) | As before |
| **Confirm later** | Is told that the restaurant confirms later, not when the food comes |
| **Pause** | Is asked to call or try again. The cart stays |

A closed restaurant with a **resting** Hub does not count as an outage.

## 4. Money

1. Cash taken locally is **provisional**: marked on the receipt and counted apart until the cloud has it.
2. Settings, Synchronization shows **confirmed**, **provisional**, **only on a device** and **needs a decision**.
3. The cloud checks prices, balance and rights again. What does not fit goes to **review**: nothing is changed silently and nothing is lost.
4. Close the day (**Z report**) only after everything is synchronized.

| Review reason | Typical decision |
| --- | --- |
| Cancelled online, continued here | Keep or cancel |
| Already paid, or bill changed | Return the cash, or record it |
| Price or dish changed | Accept the price that the guest paid, or discard |
| Person can no longer sign in | A manager confirms |

## 5. Test results (2 January 2027)

| Test | Result |
| --- | --- |
| Unit tests | **542** of 542 |
| Hub suites: real Hub process, clients that check the certificate | **43** of 43 |
| All other integration suites | **29** of 29 suites |
| The app **before** the new tables exist | 56 of 56 |
| Browser: real Edge, real Hub, server cut off | **30** of 30 steps |
| Types, ESLint, Prisma schema, production build | Clean |

**Simulated:** printers, and the 20 devices of the speed test. **Real:** the Hub process, encrypted connections over the computer's network address, Edge with service worker. Edge accepted the Hub's key through a **test option** in a throwaway profile, because installing a certificate on the computer was not allowed for a test.

### The 14 required tests

| Nr. | Test | Checked by |
| --- | --- | --- |
| 1, 3 | Internet cut, kitchen, waiter | Hub suite and Edge |
| 2 | Two stations, part ready | Hub suite |
| 4, 5 | Kitchen and Hub come back | Hub suite and Edge |
| 6, 7 | Sync, lost answer, one effect | Hub suite |
| 8 | Two tills, one table or bill | Hub suite |
| 9 | Same money online and local | Hub suite (ledger balanced) |
| 10 | Two restaurants apart | Hub suite |
| 11 | Update with waiting entries | Install suite on Windows |
| 12, 13 | Cut from both, back again | Hub suite and Edge |
| 14 | Hub process with separate clients | Edge over the network address, **one computer** |

### Speed (everything on one computer, simulated devices, no Wi-Fi)

| Measure | Middle | p95 |
| --- | --- | --- |
| Order accepted, 20 devices | 12 ms | 20 ms |
| Till to kitchen, 20 devices | 7 ms | 15 ms |
| Kitchen to waiter, 20 devices | 7 ms | 9 ms |
| Table change, 20 devices | 6 ms | 9 ms |
| 20 orders at the same moment | 246 ms | 247 ms |
| Back after a broken connection | 0.6 s | 0.7 s |

1. **Hub start:** 2.2 s. **Memory:** about 72 MB with two devices.
2. **Queue to a local cloud:** 10 sales 1.4 s, 50 in 3.9 s, 100 in 10.9 s, 500 in 60 s. Over the real internet it takes longer.
3. **Processor** for 500 sales: 3.3 s. The data file grew about **3 MB**.
4. The goal was p95 below **500 ms**.

## 6. Live update

Order: **database first, then the app**. Rehearsed on an empty database, on the Phase 11 structure, and on 476,448 historical records: every earlier record and total stayed identical. The change took about **6 seconds** there.

1. Make a **new backup branch** in Neon, for example `before-phase-11-5`.
2. Put the live address into this window only. Do not save it in a file.

   ```powershell
   $env:DATABASE_URL = Read-Host "Live database address"
   ```

3. Look. This changes nothing and prints the **target name**:

   ```powershell
   pnpm db:deploy
   ```

4. It must list only `20270103090000_add_local_hub`. Apply it with the printed target:

   ```powershell
   pnpm db:deploy --confirm "<target>" --backup "before-phase-11-5"
   ```

5. Check. Both must say that everything is in order:

   ```powershell
   pnpm db:check
   ```

   ```powershell
   pnpm db:verify
   ```

6. Push the app.

**Undo:** only after an app version **without** the Hub is live again. The script refuses once a Hub was used.

```powershell
pnpm exec prisma db execute --file prisma/migrations/20270103090000_add_local_hub/rollback.sql --schema prisma/schema.prisma
```

## 7. Known limits

1. A **new** device must open TableOS online once and trust the certificate once.
2. The setup file is **not signed**, and no download address is published yet.
3. **Not tested:** phones, tablets, Safari, Firefox, real printers, a real router, a long shift. See the testing guide.
4. One **active** Hub per restaurant. When it fails, devices fall back to their own queue.
5. After a Hub disappears for good, devices hand in their own **sales** and **steps**. What was entered only on a device that is gone too is lost.
6. The Hub has to run under the **same Windows account**.
