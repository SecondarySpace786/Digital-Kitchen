# POS_ARCHITECTURE.md

- **Route:** `/dashboard/pos` (`app/dashboard/pos/page.tsx`)
- **Customer-Facing Display:** `/pos/display` (`app/pos/display/page.tsx`)
- **UI Workspace:** `features/pos/PosWorkspace.tsx`
- **Calculation Engine (Pure):** `lib/pos-calc.ts` (`calculatePosLineTotal`, `calculatePosTotals`, `splitAmountEqually`, `PKR_QUICK_AMOUNTS`)
- **Server Service:** `services/pos.service.ts` (`getPosBootstrapData`, `createPosOrder`, `cancelHeldPosOrder`)
- **API Route:** `app/api/pos/route.ts` (`GET` bootstrap, `POST` `create_order` / `cancel_hold`)
- **RBAC Rule:** `/dashboard/pos` requires `orders.create`, `payments.process`, or `orders.approve` (`OWNER`, `MANAGER`, `CASHIER`, `WAITER`).
- **Safety:** Zero duplicate database models; authoritative server-side totals calculation prevents client-side price tampering. Held orders persist as `PENDING_APPROVAL` with `[POS_HOLD]` prefix so they never inflate revenue or create kitchen tickets prematurely.
