# Offline Testing Guide

Use a **production build** and a **test restaurant**. The service worker is off in development.

## 1. Automated

```powershell
node node_modules/tsx/dist/cli.mjs --conditions=react-server --test tests/offline-sync.test.ts tests/order-number.test.ts tests/unconfirmed-send.test.ts
```

`tests/integration/offline.itest.ts` needs an **isolated local** PostgreSQL in `BACKUP_TEST_DATABASE_URL`. Never point it at the live database.

## 2. By hand on a counter device

1. Sign in, open **Point of Sale** once. Wait a few seconds.
2. Turn the **network off** (Wi-Fi off, not only browser tools).
3. Sell for cash. Check the **PROVISIONAL** receipt and the kitchen ticket.
4. Refresh. Close the browser and open it again. The sale must still wait.
5. Turn the network on. Within about a minute the sale shows an `ORD-` number in the **Sync Center**.
6. Open **Orders** and search for `LOCAL-...`. Exactly **one** order must be there.

## 3. Conflicts

1. Sell a dish offline. Change its price on another device. Reconnect.
2. The sale must wait under **Needs a decision**, with no payment booked.
3. A cashier must not be able to decide. A manager must give a reason.

## 4. Install on real devices

| Device | Steps |
| --- | --- |
| **Android Chrome** | Sync Center, **Install** |
| **iPhone / iPad Safari** | Share, **Add to Home Screen** |
| **Windows Chrome / Edge** | Sync Center, **Install** |
| **Mac Safari** | File, **Add to Dock** |

Check: icon, own window, sign-in still required, offline start, **printing** on the real thermal printer.

## 5. Updates

1. Leave a sale waiting and a cart open. Deploy a new version.
2. The notice offers **Update now** or **Later**. The page must not reload by itself.
3. After updating, the cart and the waiting sale must still be there.
