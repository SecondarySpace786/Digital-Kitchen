# Phase 01 Progress

**State:** core work is built and tested on a throwaway database. **Not complete**: see the open items.
**Nothing** is committed, deployed or applied to the live database.

## 1. Apply before running against your live database

The code **needs the new columns**, or every sign-in fails. **Stop the dev server**, back up, then run `pnpm exec prisma generate` after step 2.

1. Apply `prisma/staff-accounts.sql` if you have not already.
2. Apply the new migration (additive only, no drops):

```powershell
pnpm exec prisma db execute --file prisma/phase01.sql --schema prisma/schema.prisma
```

3. Keep `AUTH_SECRET` stable. Two-factor secrets are **encrypted** with it.
4. Set `NEXT_PUBLIC_APP_URL` to your real address in production, or reset links will not work.
5. Optional: set `WHATSAPP_APP_SECRET` to verify webhook signatures.

**New dependencies:** none.

## 2. Status by feature

| Feature | Status | Note |
| --- | --- | --- |
| Dining sessions: open, join, order, close, cleaning | Verified | API scenarios |
| QR modes: direct, joining code, staff activation | Verified | API scenarios |
| Expired or removed guests cannot order | Verified | |
| Multiple guests, private orders, optional sharing | Verified | |
| Guest payment claims confirmed by staff | Verified | |
| Transfer, merge, split, force close with reason | Verified | |
| Reservation check-in starts a session | Verified | |
| Two-factor, recovery codes, device sign-out | Verified | API only, screens not clicked through |
| Forgot and reset password by email | Testing | reset verified, real email delivery not tried |
| Backup and restore of sessions | Verified | one cross-account restore |
| Table Sessions and Security settings | Implemented | viewed, saving from the screen not clicked |
| Waiting timers and alerts | Implemented | on screen only, no sound or push |
| Floor card flags and colours | Implemented | |
| Automatic sign-out when idle | Implemented | not timed out in a browser |
| Re-sign-in for restore, refunds, bank changes | Implemented | unit tested only |
| Role permissions | Testing | only the waiter role was exercised |
| Module-by-module verification | In Progress | code audit, not every screen used |
| Responsive sweep (320 to 1920px) | In Progress | floor map 320px, guest page 375px, desktop |
| Animation re-verification | Not Started | |
| Real-time latency measurement | Blocked | the test database has no LISTEN/NOTIFY |
| Network interruption recovery | Not Started | |
| Performance measurement | Not Started | each API was requested once per page load |

## 3. Main issues found and fixed

1. **PIN mode** could be active without being asked for. It now needs `AUTH_MODE=pin` and never runs in production.
2. A built-in **default auth secret** was accepted in production.
3. **Guest self-payments** were marked successful without any check.
4. A previous visitor could **see and add to** the next visitor's orders.
5. Orders could move **backwards**, and paid unserved orders closed early.
6. **Duplicate receipts** from webhook and redirect arriving together.
7. **Revenue** included unpaid amounts and used the server's day, not the restaurant's.
8. Several APIs checked the **role name** instead of the permission.
9. Non-owners could change **bank and wallet** details.
10. Public booking results exposed the **table QR token** too early.

## 4. Behaviour changes to know

1. A guest's cash or wallet payment stays **pending** until staff confirm it on Payments.
2. A closed visit leaves the table in **Needs cleaning**.
3. **Revenue** counts only money received.
4. A transferred guest must **scan the new table's QR**.
5. The default QR mode is **Direct ordering**. **Joining code** or **Staff activation** is safer.
6. Only **managers and the owner** can change a table's waiter or close an unpaid visit.

## 5. Smart dining sessions: how to use

```text
Seat guests      Order          Pay             Leave
    |              |              |               |
Open session --> Scan QR --> Staff confirm --> Auto close --> Cleaning --> Available
```

1. **Settings > Table Sessions & QR Security:** pick a mode.
2. **Live Floor Map > Table Visits:** start a table, or let the first order start it.
3. In **Joining code** mode, tell guests the 4-digit code shown on the visit.
4. **Manage:** guests, notes, waiter, move, merge, split, remove a guest, close.
5. The visit **closes itself** once every order is served and paid.

## 6. Known limitations

1. No visit **timeline** or pop-up table panel; management opens in the visit list.
2. Waiters can see **table totals**.
3. No single **combined-bill payment**; each order is paid separately.
4. **Permission escalation** has no extra password prompt.
5. Idle protection **signs out**; there is no lock overlay.
6. Loyalty uses email **without a one-time code**, and unapproved orders can farm points.
7. Public orders can **overwrite** a customer's saved name and phone.
8. Unknown **variant or add-on ids** are ignored instead of rejected.
9. Delivery tracking codes are **short and guessable**.
10. No rate limit on public **booking, delivery, review and loyalty** routes. Existing limits are per server instance.
11. **Stripe refunds** are never matched to a payment.
12. Booking confirmation does not check **table clashes**; shifts allow a double clock-in race.
13. Customer total spent uses the **last 15 orders**; delivery analytics stop at 150.
14. Anyone can trigger an **account lockout**; old rider codes are not rotated.
15. Password change ends other devices, but **older tokens** issued before this update are not listed.

## 7. Test results

1. `prisma validate`, `tsc --noEmit`, `pnpm build`: **pass**.
2. `pnpm test`: **75 pass**, 0 fail.
3. End-to-end scenarios on a throwaway database: **78 pass**, 0 fail.
4. `pnpm lint`: **6 errors that existed before**, in `ShiftClockPill`, `GuestAiMenuChat`, `AiSettingsPanel`.

## 8. Owner manual checklist

1. Scan a real table QR on two phones and order from both.
2. Report a cash payment, then confirm it on **Payments**.
3. Close the visit and try to order again from the old phone.
4. Turn on **two-factor**, sign out, and sign in with the code.
5. Set automatic sign-out to **1 minute** and wait.
6. Check the floor map on the tablet your staff use.

## 9. Recommendations

1. **Do not start Phase 02 yet.** Review this, then close the "In Progress" and "Not Started" rows.
2. Add **CI and pre-commit checks** (none exist): typecheck, lint, tests, secret scanning.
3. Changed files: see `git status` (**uncommitted**).
