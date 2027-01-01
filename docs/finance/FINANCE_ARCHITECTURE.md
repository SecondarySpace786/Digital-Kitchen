# Finance Architecture

## How money reaches the books

```
Orders, payments, stock,        Expenses            Manual entries
supplier payments                  |               (transfer, capital...)
        |                          |                       |
        +-----------+--------------+                       |
                    v                                      v
          syncLedger (on read)  ------------->  JournalEntry + JournalLine
                                                           |
                              balances -> statements, overview, reports
```

1. **Existing features are not hooked.** The ledger reads their records and posts what is missing.
2. **One entry per source**, enforced by the unique key `(restaurantId, sourceKey)`, e.g. `PAYMENT:<id>`.
3. **One writer per restaurant** through a database advisory lock.
4. **Entries are never edited or deleted.** A cancelled order or reversed expense gets a reversal entry.
5. **Closed periods:** late records post on the first open day.
6. **Nothing posts** until the owner activates finance.

## Where the code lives

| Path | Holds |
| --- | --- |
| `lib/finance/` | Pure rules: accounts, postings, statements, periods, planning, alerts |
| `services/finance/` | Database work, one resource per screen |
| `app/api/finance/[resource]` | One route: permission check, then read or action |
| `features/finance/` | Screens |

**Adding a screen:** write a resource, register it in `services/finance/index.ts`, add the component and its `PAGE_RULES` entry.

## Who can do what

| Ability | Owner | Accountant | Manager | Cashier |
| --- | --- | --- | --- | --- |
| Overview and expenses | yes | yes | yes | no |
| Approve expenses | any | yes, within limit | yes, within limit | no |
| Pay, transfer, reverse | yes | yes | no | no |
| Ledger, statements, reports | yes | yes | no | no |
| Cash drawer | yes | yes | yes | yes |
| Activate, lock, budgets | yes | no | no | no |

1. **Nobody but the owner** approves their own request.
2. **Only the owner** can create or manage an Accountant.
