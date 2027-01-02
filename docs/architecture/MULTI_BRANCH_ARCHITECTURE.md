# Multi-Branch Architecture

How one business runs several restaurants and a warehouse in TableOS. Progress, tests and release steps: [PHASE_12_IMPLEMENTATION.md](../development-phases/PHASE_12_IMPLEMENTATION.md).

## 1. The main decision

**A branch is a `Restaurant`.** Every order, payment, table, QR code and ledger entry already belongs to a `restaurantId`, so nothing had to move.

```
Organization  (new: the business)
  |
  +-- Branch: main        -> Restaurant A   <- the restaurant you have today
  +-- Branch              -> Restaurant B
  +-- Branch: warehouse   -> Restaurant W      (stock only, no tables or till)
  |
  +-- Grants      who may work in which branches
  +-- Head office menu updates, transfers, alerts, history
```

1. Each existing restaurant becomes the **main branch** of an **organization of its own**. Restaurants are **never joined** automatically.
2. Somebody with **one** restaurant sees no branch controls, only the way to add a second branch.
3. Without the new tables the app works **as before**. Head office pages then say that the database update is missing.

## 2. Who owns what

| Owner | Records |
| --- | --- |
| **Organization** | Name, shared settings, grants, shared customers, transfers, purchase requests, menu updates, alerts, history |
| **Branch** | Orders, payments, kitchen, tables, QR codes, bookings, stock, staff home, customers, points, complaints, ledger, campaigns, Local Hub |
| **Warehouse** | The same as a branch, limited to stock, purchasing and books |
| **User** | One **home branch**, plus grants for others |

**Shared menu:** the menu of the **main branch** is the master. Other branches hold copies with a link (`SharedRecord`) that remembers what was last sent.

## 3. Isolation

```
request -> who is it? -> which branch does this tab name? -> is there a seat there NOW?
                                                             no -> refused (403)
                                                             yes -> restaurantId for every query
```

1. Access is decided **on the server for every request**. A cookie or header only **asks** for a branch.
2. Each browser **tab** names its own branch (`x-branch`), so two tabs never write into each other's branch.
3. Offline sales carry their branch. A sale is **refused** by any other branch.
4. A Hub belongs to **one** branch. It holds nothing of the others.
5. **Other organizations** are never found: every head office query starts from the person's own organization.

## 4. Roles

Columns are what a role may do for the branches it was given. **Inside** a branch the usual permissions apply.

| Role | Figures | Profit | Salaries | Branches, settings | Staff | Menu, prices | Stock overview | Transfers | Purchases | Money | Customers | Campaigns | Health | Backup |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Organization Owner** | Yes | Yes | Yes | Yes | Yes | Yes | Yes | All steps | Approve | Approve | Yes | Yes | Yes | Yes |
| **Head Office Administrator** | Yes | Yes | Yes | Yes | Yes | Yes | Yes | All steps | Approve | Approve | Yes | Yes | Yes | No |
| **Regional Manager** | Yes | Yes | No | No | Yes | No | Yes | All steps | Approve | Ask | Yes | No | Yes | No |
| **Accountant** | Yes | Yes | Yes | No | No | No | No | No | No | Approve | No | No | No | No |
| **Auditor** (reads only) | Yes | Yes | Yes | History | No | No | Yes | See | No | See | No | No | Yes | No |
| **Inventory / Warehouse Manager** | No | No | No | No | No | No | Yes | All steps | Approve | No | No | No | No | No |
| **Branch Manager** | No | No | No | No | No | No | No | All steps | Ask | Ask | No | No | No | No |
| **Marketing Manager** | No | No | No | No | No | No | No | No | No | No | No | Yes | No | No |
| **Delivery Manager, Cashier, Receptionist, Waiter, Kitchen, Rider** | No | No | No | No | No | No | No | No | No | No | No | No | No | No |

1. A grant covers **all branches**, **chosen branches** or a **region**, and may be **temporary**.
2. Single permissions can be added or removed for **one person**.
3. Nobody can give **more than they have**, change **their own** access, or remove the **last owner**.
4. A **rider** works in one branch at a time, because cash and deliveries are kept per branch.

## 5. Stock transfers

```
ask -> approve (reserved) -> send (leaves stock) -> receive -> done
                                  |                   |
                          value waits in           damaged or missing
                          account 1250             stays open until decided
```

1. Nothing can be received **twice** or **beyond** what was sent. Repeated presses act **once**.
2. Batches and **expiry dates** travel with the goods.
3. A transfer is **never** a sale or a cost. Transport cost is **information only**.

## 6. Money

1. Each branch keeps **its own books**. Head office only **reads** and adds them.
2. Account **1250** holds what branches owe each other. In the combined balance sheet it **cancels out**. The rest is still on the way.
3. Averages are worked out from **sums**, so a small branch does not weigh as much as a large one.
4. **Wages** are shared by the days worked in each branch and paid **once**, by the home branch.
5. All branches need the **same currency** for combined figures.

## 7. Customers and points

1. Branches share customers only after the **owner** switches it on.
2. Records are joined only by a **verified** phone or email. Names and unproven numbers never join anybody.
3. Points may count in **one branch** (default), **chosen** branches or **all**. Moving points between branches happens in one locked step.

## 8. Order numbers

1. Unchanged: `ORD-` and **six random digits**. The branch is shown **beside** the number.
2. Numbers are unique **per branch**. Two branches may have the same number, so head office always shows the branch too.

| Orders per day in one branch | 900,000 numbers last |
| --- | --- |
| 200 | 12 years |
| 500 | 4.9 years |
| 1,000 | 2.5 years |

3. At **80%** the app records a warning. Later options: **seven digits** for new orders, or using numbers again after some years. Both need their own release.

## 9. Limits that are known

1. Up to **200** branches in an organization.
2. Profit figures may be a few seconds old: **15 seconds**, and half a second per branch in large organizations.
3. Opening a planned branch, planned prices and alerts run **when somebody uses the app** (every 5 minutes at most) and once a day by the scheduler.
4. Moving a delivery order makes a **new order** in the other branch and cancels the old one. **Paid** or already accepted orders are refused.
