# POS architecture

```
Browser (features/pos)          Server
  cart (saved locally)
        |  what was chosen, never prices
        v
  POST /api/pos  ------>  validate + permission
                              |
                    services/pos/sale.service   (one transaction)
                       |            |
              order.service     payments
              price, table,     lock bills, split,
              delivery, stock,  receipt
              loyalty
                       |
        existing: dining session, inventory, finance ledger, KDS
```

## Rules

1. **The server prices everything** from the menu.
2. **One request id per sale.** A retry returns the first result instead of charging again.
3. **Bills are locked** while being paid, so two cashiers cannot both collect.
4. **Holds are not orders.** They live in `PosHeldOrder` until paid or sent.
5. **Tips are not sales.** They stay out of the order total.
6. **No second engines:** stock, ledger, drawer and table visits are the existing services.

## Where things are

1. **Pure rules:** `lib/pos/` (totals, pricing, payments, receipt).
2. **Server:** `services/pos/`.
3. **Screen:** `features/pos/`.
4. **Database:** `prisma/phase04.sql`.
