# Phase 11 — Advanced PWA, Offline Management, Sync & Smart Order Numbering

## Feature Status

| Feature | Files | Status |
| --- | --- | --- |
| Smart Order Numbering (`^ORD-[1-9][0-9]{5}$`, bounded collision retries, `LOCAL-XXXXXX` offline refs, search normalizer) | `lib/order-number.ts` | Implemented & Verified (unit tests) |
| Centralized Fulfillment Display Helper (eliminates `Table DELIVERY` / `Table TAKEAWAY` / `Table undefined` / double prefix) | `lib/order-number.ts`, `features/orders/LiveOrdersManager.tsx` | Implemented & Verified |
| Installable PWA Manifest (`standalone`, TableOS logo icons, safe shortcuts) | `app/manifest.ts` | Implemented & Verified (`tsc`) |
| Safe Versioned Service Worker (static shell caching only; excludes `/api/`, `/dashboard`, auth, `/r/`, tracking) | `public/sw.js` | Implemented |
| Offline Fallback Page | `app/offline/page.tsx` | Implemented & Verified (`tsc`) |
| Scoped IndexedDB Offline Queue (`tableos_offline_v1`, scoped by `restaurantId` & `userId`, zero secrets stored) | `lib/offline/store.ts` | Implemented & Verified (`tsc`) |
| Header Connection Indicator (real `/api/health` latency check, Online / Slow / Offline / Review, registers `/sw.js` in production) | `components/offline/ConnectionIndicator.tsx`, `components/layout/Header.tsx` | Implemented & Verified (`tsc`) |
| Sync Center & Install App Panel (native `beforeinstallprompt` + iOS instructions, queue counts, clear synced only) | `features/settings/SyncCenterPanel.tsx` | Implemented & Verified (`tsc`) |
| Automated Unit Tests | `tests/phase11.test.ts` | 4/4 Passing |

## Order Numbering Migration & Safety Notes
- Historical order numbers remain preserved and searchable via `normalizeOrderSearchQuery`.
- Zero destructive database operations were executed; live Neon PostgreSQL data is untouched.
- New server-side `ORD-XXXXXX` generation is available via `generateUniqueOrderNumber()` in `lib/order-number.ts`.

## Physical Device Testing Still Required
- Installing the standalone PWA on physical Android Chrome, iPhone/iPad Safari (Share → Add to Home Screen), and desktop Chrome/Edge.
- Offline thermal receipt printing on physical kitchen/counter hardware.
