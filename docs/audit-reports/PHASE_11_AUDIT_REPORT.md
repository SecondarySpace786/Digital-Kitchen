# Phase 11 Audit Report: App Install, Offline Till, Sync, Order Numbers

Audit of commit `680847b`, and what was changed after it.

## 1. What the first version did well

1. **Order number format** and the search helper idea. Kept.
2. **Connection badge** in the header. Kept, rebuilt inside.
3. **No secrets** in the browser storage design.

## 2. Problems found and fixed

| # | Severity | Problem | Effect |
| --- | --- | --- | --- |
| 1 | **Critical** | Nothing ever wrote to the offline queue, and there was **no sync** at all | Offline selling did not exist, while screens said drafts sync by themselves |
| 2 | **Critical** | The **order number generator was never called** | Orders still got old formats (`POS-`, `FREE-`, hex) |
| 3 | **High** | The service worker **skipped the dashboard** | Staff saw a browser error page, never the offline page |
| 4 | **High** | The worker switched versions **at once**, with a cache name that never changed | Risk of mixed old and new files |
| 5 | **High** | Saved records were **not separated** by person and restaurant in counts | One account could see another's |
| 6 | **High** | A guest who changed the cart after a **lost answer** could create a second order | Double order |
| 7 | **High** | A page refresh after every reconnect could **reload an open till** | Lost cart |
| 8 | **Medium** | Sync Center trusted `navigator.onLine`, had no retry and no decisions, and cashiers could not open it | "Online" with a dead server |
| 9 | **Medium** | The badge said **Online** before it had checked, and asked the server every minute | False status, needless load |
| 10 | **Medium** | "Table DELIVERY", "Table TAKEAWAY", "Served" for deliveries | Confusing tickets and messages |
| 11 | **Medium** | Guests could read **SQL file names** and database hints | Internal details leaked |
| 12 | **Medium** | One 512 logo declared as 192, no Apple icon, install offered to guests | Weak install |
| 13 | **Medium** | Till requests had **no time limit** | Endless waiting on a bad line |
| 14 | **Low** | `/offline` could be indexed by search engines | Failing SEO test |

## 3. How it was tested

1. **Production build**, real Microsoft Edge, real TCP connection cut by a relay. No mocked requests.
2. **Isolated local PostgreSQL** with made-up data. The live database was not touched.
3. No real message, payment or paid AI call.

| Scenario | Result |
| --- | --- |
| Offline order, refresh, reconnect | **1** order, same bill |
| Five offline orders, browser closed and reopened | **5** orders, 5 different numbers |
| Cash sale, answer lost again and again | **1** order, **1** payment |
| Server gone, network fine | Shown as unreachable |
| Two tabs and a reload while sending | One order each |
| Session ended, sign-out, other restaurant on the same device | Sale kept, hidden from others, sent on return |
| Price changed meanwhile | Waits, no money booked, manager decides |
| Table order, then its cash, both offline | **1** order, **1** payment, nothing owed |
| Storage refuses to write | No false "saved", cart kept |
| Damaged record | Reported and kept, others are sent |
| Database without the new tables | Normal selling works, offline selling refused with a reason |
| Guest: lost answer, changed cart, second phone | One order, told about it, nothing shared |
| Kitchen, waiter and owner on working lines | Do not see the order before the server has it, then exactly **one** |
| Server errors, then a slow line cut 8 times | **6** orders for 6 sales |
| New version while 2 sales and a cart are open | Nothing reloads by itself, sales and cart kept |
| 22 screen width and colour combinations, 320 to 1920 px | Nothing overflows |

**Automated**: 509 unit tests, 364 database tests in 28 suites.

## 4. Performance

Same computer, local database, production builds. Single runs vary by about 200 ms.

| Measure | Before | After |
| --- | --- | --- |
| Scripts on the guest table page | 291 KB | **291 KB** |
| Scripts on the till | 471 KB | **480 KB** |
| Opening the till | 758 ms | **833 to 896 ms** |
| Placing an order | 392 ms | **211 to 462 ms** |
| Opening the till offline | not possible | **820 to 938 ms** |
| Sending 10 / 50 / 100 waiting sales | not possible | **4.8 / 14.2 / 25.3 s** |

## 5. Still open

1. **Real devices**: install on Android, iPhone, iPad and Mac.
2. **Real thermal printer** without a connection.
3. **Vercel and Neon**: `prisma/phase11.sql` is not applied there.
4. **No CI or pre-commit checks** exist for lint, types, tests or secrets. Recommended.
