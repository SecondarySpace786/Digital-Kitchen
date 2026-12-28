# POS testing guide

## Using the till

1. Open **Point of Sale** in the sidebar.
2. Choose **Dine-in**, **Takeaway** or **Delivery**. Dine-in needs a table.
3. Tap dishes. Tap a cart line to change size, add-ons or note.
4. **Send** puts the order in the kitchen without payment. **Checkout** takes payment.
5. **Held** brings back saved carts. **Orders** reprints, refunds and cancels.
6. To settle a table: **Select table → table → Settle**.

| Key | Action |
| :--- | :--- |
| F2 | Search or scan |
| F3 | Customer |
| F4 / F6 | Hold / held orders |
| F7 | Discount |
| F8 / F9 | Send to kitchen / checkout |
| F10 | Reprint last receipt |

## Automated tests

```powershell
pnpm test
```

The integration tests **delete data**. Point them only at a local database:

```powershell
$env:BACKUP_TEST_DATABASE_URL = "postgres://postgres:postgres@localhost:51217/template1?sslmode=disable&pgbouncer=true"
```

```powershell
pnpm exec tsx --conditions=react-server --test --test-concurrency=1 tests/integration/pos.itest.ts
```

## Manual checks worth doing

1. Two browsers, same bill: only one payment goes through.
2. Turn Wi-Fi off while paying: the screen says **not confirmed**; retry charges once.
3. Order from a table QR code, approve it, add a dish, settle.
4. Print one receipt on your real printer.
5. **Demo:** Settings → Demo & Testing → scenarios *Counter order on hold*, *Counter sale*, *Counter refund*.
