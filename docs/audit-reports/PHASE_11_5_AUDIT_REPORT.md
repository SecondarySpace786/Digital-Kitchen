# Phase 11.5 Audit Report: TableOS Local Hub

Audit of commit `9e830f2`, and what was repaired after it. Date: **2 January 2027**. Hub version after the audit: **1.1.0**. Current state and release steps: [PHASE_11_5_RELEASE_CHECKLIST.md](./PHASE_11_5_RELEASE_CHECKLIST.md) (Hub **1.1.1**).

## 1. Executive Summary

1. The design holds: **one id per sale**, written to disk before it is confirmed, recorded **once** online.
2. The audit found **20 real faults**. **Three were critical**: one ordinary "try again later" answer could stop all synchronization. All 20 are repaired.
3. **567** unit tests, **432** integration tests in 35 suites and **15** installer checks pass. The production build is clean.
4. **Nothing** was deployed, published, committed or applied to the live database.
5. **Not proven:** real phones, tablets, printers and a real router.

```
tested here                                   still needs the restaurant
real Hub, real HTTPS, real PostgreSQL,  -->   phones, printers, router,
real outage of the server, one computer       a full shift, a power cut
```

## 2. Issues and Fixes

| # | Severity | Module | Issue | Root cause | Fix | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Critical** | Sync | One "later" answer stopped **all** synchronization | Retry time had decimals; the data file accepts whole numbers only | Whole milliseconds | Unit and conflict suite |
| 2 | **Critical** | Sync | One **damaged** entry kept the Hub offline for good | Every waiting entry was read without a check | One safe reader; the entry is kept and counted | Conflict suite |
| 3 | **Critical** | Backup | A missing backup disk stopped the Hub from **starting** | Folder was made without a way back | Falls back to its own folder and says so | Recovery suite |
| 4 | **High** | Backup | Disk pulled while running broke status and sync | Same | Same | Recovery suite |
| 5 | **High** | Sync | A slow cloud was never caught up with | 30 s limit, fixed 25 entries | 65 s, and half the amount after each timeout | Recovery suite |
| 6 | **High** | Sync | More than 200 devices or 12 addresses: everything refused | Report larger than the cloud allows | Report is limited, active devices first | Recovery suite, unit |
| 7 | **High** | Recovery | Till sale **stuck** after a Hub was restored or replaced | The till waited for a Hub that no longer knew it | The till offers it again or sends it itself | Unit, recovery suite |
| 8 | **High** | Recovery | **Kitchen steps** lost with the Hub | Only the Hub held them | Kept on the device for 3 days and repeated in order | Unit, recovery suite |
| 9 | **High** | Hub | Full disk could crash the Hub | Writing the log could fail | Log never stops the Hub | Unit |
| 10 | **High** | Hub | Port in use: no reason shown, Stop did nothing, update blocked | Supervisor could not be reached | Reason in a window, stop request in a file | Installer check |
| 11 | **High** | Setup | Update overwrote files in place, with **no way back** | Plain copy | New folder, swap, automatic return | Installer check |
| 12 | **High** | Setup | An **older** setup could replace a newer Hub | No version check | Refused | Installer check |
| 13 | **Medium** | Setup | Uninstall reported success with files still in use | Errors were hidden | Says what is locked, can be repeated | Installer check |
| 14 | **Medium** | Setup | Firewall rule stayed, no entry under Windows Apps | Missing | Offered at uninstall; entry added | Code review only |
| 15 | **Medium** | Backup | Only hourly, also during an outage | Fixed timer | Every 5 minutes while work is waiting | Recovery suite |
| 16 | **Medium** | Certificate | Vague name; could be trusted **before** pairing and then change | Temporary authority | Clear name; trust only after pairing | Unit; code review |
| 17 | **Medium** | Tests | Developer's `.env` points to the **live** database | No guard for unit tests | Unreachable address is set first | Proven by a test |
| 18 | **Medium** | Project | No CI, no pre-commit, no secret scan | Missing | Added | Hook and scan tried; CI **failed in 2 of 7 jobs**, see the release checklist |
| 19 | **Low** | Settings | Red, green and amber text hard to read in dark mode (3.0 to 3.7) | No dark shade | Lighter shade: **5.1 to 10.7** | Measured in the browser |
| 20 | **Low** | Settings | Trust end date said "Never" when unknown | Missing value shown as never | Says "Only on connected devices" | Browser |

**Added:** the Hub's page checks **this computer** (network type, firewall, sleep, autostart, trust, backup disk) and names the **Windows account** that must stay signed in.

## 3. Functionality Matrix

| Requirement | Class |
| --- | --- |
| Hub program, data file, start, stop, restart | **Fully implemented and verified** |
| Cloud, Local and Device modes | **Fully implemented and verified** |
| Pairing, expiry, one use, revocation | **Fully implemented and verified** |
| Till to kitchen, Table T-08, five stations | **Fully implemented and verified** |
| Waiter, floor, calls | **Fully implemented and verified** |
| Order numbers `ORD-` and `LOCAL-` | **Fully implemented and verified** |
| Synchronization, one effect per sale | **Fully implemented and verified** |
| Backup, restore, damaged file | **Fully implemented and verified** |
| Install, update, downgrade, remove (silent mode) | **Fully implemented and verified** |
| Setup's questions, shortcuts, firewall rule, autostart | **Implemented but unverified** |
| Certificate made, renewed, limited to private addresses | **Fully implemented and verified** |
| Certificate **installed and trusted** in a browser | **Fully implemented and verified** on Windows, see below |
| Printers and kitchen tickets | **Simulated only**, **requires physical hardware** |
| 20 devices at once | **Simulated only** |
| Phones and tablets | **Requires physical hardware** |
| Signed setup file and download button | **Requires external configuration** |
| CI on GitHub | **Runs, 2 of 7 jobs failed**, repaired, next run pending |
| Guest phones on the Hub | **Not offered, on purpose** |

### Connection changes

| From | To | Checked by |
| --- | --- | --- |
| Cloud Online | Device Offline, and back by itself | **Browser**, server really stopped |
| Cloud Online | Local Network Active | Hub suites; Edge in the earlier phase, with a test option |
| Local Network Active | Synchronizing, Cloud Online | Hub suites |
| Hub restart, power cut | Devices return by themselves | Hub suites, process killed |
| New address from the router | Certificate follows | Unit test; **no real router** |
| Several tabs, refresh | One effect | Offline suite |

### Devices and browsers

| Device | State |
| --- | --- |
| **Windows, Chromium browser** | Settings, till and outage **tested**. Refuses an untrusted Hub, as it must |
| **Windows Edge 160** | **Tested** with the Hub and an installed certificate, no bypass |
| **Windows Chrome 159** | **Tested** with the Hub and an installed certificate, no bypass |
| **Android Chrome, Android app** | **Not tested** |
| **iPhone Safari, iPhone app, iPad** | **Not tested** |
| **Mac, Firefox** | **Not tested** |

Layout: nine tabs at **320, 360, 390, 412, 768, 1024, 1366 and 1920** pixels. Nothing was cut off.

### Certificate test in real browsers

A temporary certificate (2 days, **Current User** store only) was approved by the owner, tested and removed.

| Check | Edge 160 | Chrome 159 |
| --- | --- | --- |
| **Before trust:** page and secure socket | Refused | Refused |
| **After trust:** page, TLS 1.3, secure socket | Secure | Secure |
| Pairing | Owner, without a code | Kitchen, one-time code |
| Used code, or no code and not signed in | **Refused** | |
| Cloud gone: **Local Network Active** | Yes, 14 s | Yes, 14 s |
| Order till to kitchen during the outage | Sent | Shown after **245 ms** |
| Page reloaded during the outage | | Came back by itself |
| Cloud back | Yes, 7 s | Yes, 7 s |
| Order online afterwards | **Once**, right amount and status | |
| Access removed | | Out at once |

1. **Afterwards:** all **184** certificate entries were the same as before, and the private key was deleted.
2. **Not covered:** both browsers and the Hub ran on **one laptop**. The outage was the cloud server being stopped, **not** the router's internet cable.
3. **Not covered:** TableOS ran on `localhost`, so the browser's question about **local network access** did not appear. It will on the real site.
4. **Not repeated:** the refusal after the removal. The browser windows closed early, and the key was gone by then.

## 4. Financial Integrity

The same paid sale with 16 % tax by three routes: **online**, **over the Hub**, **from a device alone**. Order, tax, payment, stock and every ledger account changed by **the same amounts**, and the ledger balanced.

| Case | Result |
| --- | --- |
| Two cashiers, one bill | Collected **once** |
| Bill already paid online | Cash **waits** for a manager, visible, not added twice |
| Order cancelled before its cash arrives | Waits; order stays cancelled |
| Shift already closed | Waits; the count **stays as it was** |
| Price changed meanwhile | Waits; the guest's price only after a decision |
| Internet on and off during 60 sales, answers lost | **60** orders, **60** payments |
| Hub killed after it confirmed | Nothing lost |
| Old queue offered again | **No** change |
| Card, wallet, bank | Not offered offline |

## 5. Performance

One computer, simulated devices, local database, **no Wi-Fi**. Goal: p95 below **500 ms**.

| 20 devices | p50 | p95 |
| --- | --- | --- |
| Order accepted | 13 ms | **20 ms** |
| Till to kitchen | 8 ms | **14 ms** |
| Kitchen to waiter | 6 ms | **16 ms** |
| Table change | 6 ms | **9 ms** |
| 20 orders in the same moment | 221 ms | **221 ms** |
| Back after a cut | 648 ms | **679 ms** |

| Waiting sales | 10 | 50 | 100 | 500 |
| --- | --- | --- | --- | --- |
| All online after | 1.1 s | 4.6 s | 9.8 s | 51 s |

1. Hub start: **0.9 s**. Processor for 500 sales: **3.1 s**. Data file: about **3 MB** more.
2. In the last round other tests ran beside it: the worst p95 was **461 ms**, still below the goal, and 500 sales took **122 s**.
3. **Not measured:** many hours of use, so a slow **memory leak** cannot be ruled out.

## 6. Security and Isolation

1. Two test restaurants: the Hub holds **nothing** of the other one and refuses its staff.
2. Kitchen screens cannot sell, pair or see money. Being in the Wi-Fi gives **no** access.
3. A **copy** of the Hub on another computer is turned away. An old Hub may only hand in what it holds.
4. **Windows itself** checked the certificate: the only complaint is the missing trust that a person has to give.
5. During an outage the Hub had **no connection** to anybody else.
6. Diagnostics hold no staff list, folder, token or recovery code.
7. **No live secret** is in the files or in the git history (12 values compared).
8. `pnpm audit`: **2 high** reports, both in **Prisma's command line tool**, which visitors cannot reach. Update Prisma when it offers a repaired version.

## 7. Database Requirements

1. **One** migration waits: `20270103090000_add_local_hub`, six **new** tables. The repairs needed **no** further change.
2. Rehearsed on separate databases: empty, old with records, half updated, busy, and undone. Records stayed the same. The undo **refuses** once a Hub was used.
3. Order: **database first, then the app**. Make a **backup branch** in Neon, then run one by one:

   ```powershell
   $env:DATABASE_URL = Read-Host "Live database address"
   ```

   ```powershell
   pnpm db:verify --save before.json
   ```

   ```powershell
   pnpm db:deploy
   ```

   It must list only that one migration. Then, with the target it printed:

   ```powershell
   pnpm db:deploy --confirm "<target>" --backup "before-phase-11-5"
   ```

   ```powershell
   pnpm db:check
   ```

   ```powershell
   pnpm db:verify --against before.json
   ```

   ```powershell
   Remove-Item before.json; Remove-Item Env:DATABASE_URL
   ```

## 8. Installation Guide

Full text: [LOCAL_HUB_SETUP.md](../setup-guides/LOCAL_HUB_SETUP.md).

1. Run `dist/local-hub/TableOS-Local-Hub-Setup-1.1.1.exe`. Compare its **SHA-256**: `274D4A3BF02D9F390176C9256E2B324A367B372E6403039C0493CED7A61F9ECD`.
2. On the Hub's page, clear every warning under **This computer**.
3. Settings, Local Network: **Connect a Hub**. Write down the **recovery code**.
4. On each device: certificate, allow local network, pair, **Test Local Connection**.

## 9. Real Restaurant Testing Guide

Full table: [LOCAL_HUB_TESTING_GUIDE.md](../testing-guides/LOCAL_HUB_TESTING_GUIDE.md). Use a **quiet hour**. In this order:

1. **One Android phone and one iPhone:** certificate, pairing, connection test.
2. Unplug the **router's internet cable**, not the Wi-Fi. Send a table order; cook, serve, take cash.
3. **Restart** the Hub's computer in the middle.
4. Print on each **real printer**, once without paper.
5. Plug in again. Every order must be there **once**, and the cash must match the drawer.
6. Repeat for a **whole shift** before you rely on it.

## 10. Remaining Limitations

| Evidence | What |
| --- | --- |
| **Real processes** | Hub, encrypted connections, installer, over this computer's own network address |
| **Browser automation** | Settings, Hub page, till during an outage, in a Chromium browser |
| **Test databases** | PostgreSQL 17 on this computer |
| **Network simulation** | Lost answers, slow cloud, internet on and off, 20 devices |
| **Physical devices** | **None** |
| **Manual** | Setup questions, firewall rule and autostart: **not tried** |
| **Production** | **Nothing** |
| **Unsupported** | Guest phones on the Hub, offline card payments, riders, two active Hubs, Hub on Mac or Linux |

1. The Hub stops when its Windows account **signs out**. A Windows service would need an administrator and stored credentials, so this was kept.
2. Work entered only on a device that is lost **together with** the Hub is gone.
3. The setup file is **unsigned**: Windows warns about it.

## 11. Final Verdict

**READY FOR CONTROLLED PILOT TESTING**

One restaurant, with somebody who can help on site. Before a general release: real phones and printers, one full shift, a signed setup file, and a green CI run.

## 12. Git Commit Message

```
fix(local-hub): repair sync stops, recovery and setup; add CI and secret checks
```
