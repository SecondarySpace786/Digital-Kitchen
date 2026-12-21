# TableOS Redesign — Audit, Design System & Roadmap

> Branch: `redesign/premium-ui`. Read with `TABLEOS_A_TO_Z_GUIDE.md`.
> Legend: **[Documented]** = checked in code or the guide. **[Assumption]** = my judgment, needs validation with real users.

---

## 1. Product & UI audit

### 1.1 What works

1. **[Documented]** Feature coverage is broad for a young product: QR ordering, **KDS**, **floor map**, delivery with **rider portal and chat**, bookings, CRM, loyalty, games and webhooks.
2. **[Documented]** **Tenant isolation** is enforced server-side (`lib/tenant.ts`); public routes resolve the tenant from the slug only.
3. **[Documented]** Integrations **degrade gracefully** when credentials are missing.

### 1.2 Problems found

1. **[Documented] No design system.** About 2,500 hard-coded `zinc`/`amber` classes across 30+ feature files. Themes and dark mode worked by overriding single classes with `!important`, so anything not on the list (orange, violet, sky, hovers) broke in dark mode.
2. **[Documented] Generic identity.** Warm cream background, amber accent, Poppins and identical rounded cards. This reads as a template.
3. **[Documented] Shouting typography.** Upper-case, letter-spaced labels on every card, table header and input.
4. **[Documented] Flat navigation.** 15 sidebar links with no grouping. The **PIN-mode notice** showed even in production (`traditional`) mode.
5. **[Documented] Duplicated chrome.** Search and the theme toggle appeared in the header *and* the footer, and the footer repeated sidebar links.
6. **[Documented] Thin dashboard.** Four count tiles, a CSS bar chart and an activity table. No comparison, no live queue, no table states, no bookings or deliveries.
7. **[Documented] Performance.** The dashboard ran 5 sequential `count` queries and refreshed **every 2.5 s**.
8. **[Documented] Accessibility gaps.** Modals had no focus trap, no focus return and no scroll lock. Dropdowns had no keyboard support. There was no skip link and no reduced-motion handling.
9. **[Documented] Docs drift.** The A-to-Z guide's enum lists differ from `schema.prisma`. For example, the guide lists order status `PENDING`, but the schema uses `PENDING_APPROVAL`.
10. **[Documented] No quality gates.** No `.github/workflows`, no pre-commit hooks, no tests.
11. **[Assumption] Very large components** (`GuestTableApp` 2,052 lines, `DeliveryManager` 1,912, `MenuManager` 1,631) are hard to change safely and slow to review.

---

## 2. Design direction — "Saffron & Ink"

The concept is **the pass**: the counter where tickets meet the floor. It should feel calm and fast, and get out of the way during service.

1. **Porcelain canvas**, cool and slightly blue-white like plateware. No cream.
2. **Service-navy ink** for text, primary actions and the sidebar rail.
3. **Saffron** is the single accent. It appears where attention is needed: the active nav item, the primary chart line, approval alerts.
4. **One memorable moment per screen.** The ticket-rail illustration on sign-in and a serif greeting on the dashboard. Everything else stays quiet.
5. **Status colors are semantic and reserved.** They never decorate.

```
┌──────────┬──────────────────────────────────────────────┐
│  INK     │  Breadcrumb            [Search ⌘K] [+] [🔔] ◐ │
│  RAIL    ├──────────────────────────────────────────────┤
│ ● Service│  Good evening, Digital Restaurant  (serif)   │
│   Guests │  [alerts only when action is needed]         │
│   Setup  │  KPI  KPI  KPI  KPI                          │
│   Help   │  Revenue trend ......... | Service pipeline  │
│          │  Floor now | Rhythm | Reservations           │
│ Collapse │  Best sellers | Guests & team | Takings      │
└──────────┴──────────────────────────────────────────────┘
 Phones: rail becomes a drawer, plus a bottom tab bar.
```

---

## 3. Color tokens (HEX)

### 3.1 Ink (neutral, replaces `zinc`)

| Step | HEX | Use |
|---|---|---|
| 50 | `#f6f7f9` | Subtle fills |
| 100 | `#edeff3` | Hover, chips |
| 200 | `#e1e4ea` | Borders |
| 300 | `#c9ced8` | Strong borders |
| 400 | `#9198a8` | Placeholder, icons |
| 500 | `#687083` | Secondary text (4.9:1) |
| 600 | `#505869` | Body-secondary |
| 700 | `#3b4253` | — |
| 800 | `#272d3c` | — |
| 900 | `#171c2a` | Text, primary buttons |
| 950 | `#0c101b` | Sidebar rail |

### 3.2 Saffron (accent, replaces `amber`)

| Step | HEX | Use |
|---|---|---|
| 50 | `#fff8eb` | Accent wash |
| 200 | `#fddb8c` | Selection |
| 400 | `#f8ae2a` | Active rail, highlights |
| 500 | `#f09612` | **Brand**, CTA fill with ink text |
| 600 | `#b35f06` | White text on fill (4.6:1), chart line |
| 700 | `#8f4a09` | Accent text |

### 3.3 Surfaces & semantics

| Token | Light | Dark |
|---|---|---|
| `--canvas` | `#f3f4f7` | `#0a0d15` |
| `--surface` | `#ffffff` | `#11151f` |
| `--line` | `#e1e4ea` | `#252c3c` |
| `--success` / available | `#12a150` | same |
| `--warning` / seated | `#e8740c` | same |
| `--danger` / rush | `#e5484d` | same |
| `--info` | `#2f6feb` | same |
| reserved | `#7c5cfa` | same |

### 3.4 Themes

All six theme IDs are kept, so saved preferences still work. Each theme now sets **4 seeds** (`--t-brand`, `--t-deep`, `--t-ink`, `--t-paper`) and the full accent and neutral scales are derived with `color-mix()`. Every shade follows the theme, not just the overridden few.

---

## 4. Typography & system

1. **UI:** *Instrument Sans*, slightly narrow and crisp at 13–15 px. Replaces Poppins.
2. **Display:** *Fraunces* (soft optical axis), used only for page titles, greetings and marketing headlines. It echoes printed menus.
3. **Mono:** *Geist Mono* for codes and receipts.
4. **Scale:** 11 · 12 · 13 · 14 · 16 · 20 · 26 · 32 · 42–54. Sentence case everywhere, no tracked upper-case labels.
5. **Radius:** inputs and buttons `12px`, cards `16px`, sheets and hero blocks `28px`.
6. **Elevation:** five ink-tinted shadow steps (`--shadow-xs` to `--shadow-2xl`).
7. **Motion:** `fade-in`, `pop-in`, `rise-in`, `slide-in-up/left`, `toast-in`, `live-ping`, a `skeleton` shimmer, and chart `draw-line` / `bar-grow`. Everything collapses under `prefers-reduced-motion`.
8. **Breakpoints:** Tailwind defaults (`sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`). Content is capped at `1600px`.

### 4.1 Components delivered

| Component | File | Notes |
|---|---|---|
| Button | `components/ui/Button.tsx` | +`soft`, `xs`, `icon`, press feedback; `buttonClasses()` for links |
| Badge | `components/ui/Badge.tsx` | +`accent`, `reserved`, `dot="pulse"` |
| Input | `components/ui/Input.tsx` | Saffron focus ring, `aria-describedby` |
| Modal | `components/ui/Modal.tsx` | Focus trap and return, scroll lock, bottom sheet on phones |
| Dropdown | `components/ui/Dropdown.tsx` | Arrow-key navigation, header slot, separators |
| Toast | `components/ui/ToastProvider.tsx` | +`warning`, timer bar, spring entrance |
| DataTable | `components/ui/DataTable.tsx` | `bare` mode, empty state with icon |
| KPI card | `components/ui/DashboardCard.tsx` | Delta chip, sparkline |
| New | `Panel`, `PageHeader`, `EmptyState`, `Skeleton`, `AnimatedNumber` | |
| Charts | `components/charts/TrendAreaChart.tsx`, `HourlyBars.tsx` | Keyboard and hover tooltips |
| Shell | `Sidebar`, `Navigation`, `Header`, `MobileTabBar`, `GlobalHeaderSearch` | Grouped nav, ⌘K palette, `[` to collapse |

---

## 5. Module-by-module plan

Status: ✅ done on this branch · 🎨 reskinned by tokens, layout unchanged · ⏭ next phase.

| # | Module | Status | Next improvement |
|---|---|---|---|
| 1 | Login / Register | ✅ | Passkeys, magic link |
| 2 | Dashboard | ✅ | Date-range filter, week-over-week view |
| 3 | Live Floor Map | 🎨 | Status colors from `--status-*`, request pulses, tap-to-seat sheet |
| 4 | Orders | 🎨 | Kanban by stage with drag to advance |
| 5 | Delivery | 🎨 | Split the 1,900-line file; map view |
| 6 | Tables & QR | 🎨 | Bulk print sheet, tent-card templates |
| 7 | Menu & Combos | 🎨 | Inline edit, drag to reorder, availability toggle |
| 8 | Kitchen Display | 🎨 | Always-dark full-screen mode, bump bar keys, all-day counts |
| 9 | Payments | 🎨 | Reconciliation view, refunds |
| 10 | Customers | 🎨 | Segments, visit timeline |
| 11 | Bookings | 🎨 | Timeline grid by table and hour |
| 12 | Reviews | 🎨 | Reply to reviews, sentiment tags |
| 13 | Team & Roles | 🎨 | Shift calendar |
| 14 | Settings | 🎨 | Left-nav settings layout, live theme preview |
| 15 | FAQ / About | 🎨 | Merge into one Help center |
| 16 | Super Admin | 🎨 | MRR, churn and tenant health |
| 17 | Guest QR app | 🎨 | Sticky category tabs, bottom-sheet dish detail |
| 18 | Public booking | 🎨 | Slot picker grid |
| 19 | Delivery storefront | 🎨 | Hero image, sticky cart bar |
| 20 | Delivery tracking | 🎨 | Step timeline with ETA ring |
| 21 | Rider portal | 🎨 | Large-tap single-job view |
| 22 | Public reviews | 🎨 | Rating histogram |

---

## 6. New feature recommendations

1. **Menu engineering matrix.** Popularity × margin quadrants (stars, plough-horses, puzzles, dogs). Needs a `cost` field on `MenuItem`.
2. **86 list / live availability.** Mark a dish sold out from the KDS and hide it from QR and delivery instantly.
3. **AI shift brief.** A daily summary: forecast covers from the booking and hourly history, prep suggestions, and low-rating alerts.
4. **Table turn timer** on the floor map: seated time, with an alert when a table goes past its average.
5. **Win-back automation.** Schedule the existing re-engagement campaigns automatically for guests dormant 30+ days.
6. **Multi-location roll-up** for owners with several branches. This is a commercial up-sell for the `ENTERPRISE` tier.
7. **Offline-tolerant KDS** that queues bumps while Wi-Fi drops.
8. **Real-time push** (SSE) to replace interval polling on the dashboard, orders and KDS.

---

## 7. Responsive strategy

1. **Phones (<640):** bottom tab bar with the 4 most-used pages for the user's role, plus "More" for the drawer. Modals become **bottom sheets**. Toasts sit centered at the bottom. Safe areas are respected.
2. **Tablets / POS (640–1023):** drawer navigation, 2-column grids, **44 px+ touch targets** on primary actions.
3. **Laptops (1024–1535):** ink rail, collapsible to 72 px with `[`.
4. **Large monitors (≥1536):** content capped at 1600 px; the dashboard uses the 12-column grid.
5. **Kitchen screens:** next phase. A dedicated full-screen, always-dark KDS route with no chrome.

---

## 8. Roadmap

```
Phase 1  Foundation        ✅  tokens · themes · dark mode · fonts · primitives
Phase 2  Shell + Dashboard ✅  rail · ⌘K · tab bar · new overview · auth pages
Phase 3  Service screens   ⏭  floor map · orders kanban · KDS full-screen
Phase 4  Guest surfaces    ⏭  QR app · storefront · tracking · booking
Phase 5  Back office       ⏭  menu · tables · staff · settings · admin
Phase 6  Platform          ⏭  SSE realtime · tests · CI · component split
```

---

## 9. Quality gates — please add

There is currently **no CI and no pre-commit hook**. Recommended:

1. **Pre-commit** (`husky` + `lint-staged`): `eslint --fix` and `tsc --noEmit` on staged files.
2. **CI** (GitHub Actions): `pnpm install --frozen-lockfile`, `pnpm lint`, `tsc --noEmit`, `pnpm build`.
3. **Security:** `pnpm audit --prod`, **gitleaks** for secrets, and **CodeQL** or **Semgrep** for code scanning.
4. **Tests:** Vitest for pure helpers (`features/dashboard/zReport.ts` is already pure) and Playwright smoke tests for sign-in, QR order and the KDS bump flow.
