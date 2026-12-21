# TableOS (Smart Restaurant & Digital Kitchen OS) — Complete A-to-Z System Architecture & Working Guide

> **Purpose of this file:** Complete technical and functional reference of **TableOS** (`cafe_table`) — covering tech stack, multi-tenant isolation, authentication, database schema, every dashboard module, every public customer/rider portal, every API route, third-party integrations, and end-to-end workflows.

---

## 1. Tech Stack & Core Architecture

- **Framework:** Next.js `16.4.6` (App Router + Turbopack, Cache Components & Partial Prefetching enabled)
- **UI & Styling:** React `19.3.0`, TypeScript `5`, Tailwind CSS `4.3.3`, `lucide-react` icons
- **Database & ORM:** PostgreSQL (Neon / local PostgreSQL) via Prisma `6.19.3` (`prisma/schema.prisma`)
- **Authentication:** `next-auth` `5.0.0-beta.32` (Credentials provider + JWT sessions + `bcryptjs` password hashing)
- **Validation:** `zod` `4.6.7`, `libphonenumber-js` (international phone parsing & E.164 normalization), `country-flag-icons`
- **QR Generation:** `qrcode` (`1.5.4`) + QR server URLs for WhatsApp messages
- **Package Manager:** `pnpm`

### Multi-Tenant Isolation Model
- Every restaurant is an isolated tenant identified by `Restaurant.id` and `Restaurant.slug`.
- Every tenant-scoped database model (`User`, `Table`, `KitchenStation`, `MenuCategory`, `MenuItem`, `ComboDeal`, `Order`, `Payment`, `Customer`, `Review`, `TableBooking`, `DeliveryRider`, `Delivery`, `DeliverySettings`, `StaffShift`, `StaffActivityLog`) includes `restaurantId`.
- Server-side tenant enforcement lives in `lib/tenant.ts`:
  - `requireTenantPageSession(allowedRoles?)` for Server Components / Dashboard pages.
  - `requireTenantApiSession(allowedRoles?)` for protected API routes.
- Public customer routes (`/r/[slug]/t/[token]`, `/book/[slug]`, `/delivery/[slug]`, `/reviews/[slug]`) resolve `restaurantId` strictly from the verified `slug` (and `qrCodeToken` for table sessions).

---

## 2. Authentication, Roles & Access Modes

- **Files:** `lib/auth.ts`, `lib/auth.config.ts`, `lib/auth-mode.ts`, `app/(auth)/login/page.tsx`, `app/(auth)/register/page.tsx`
- **Two Auth Modes (`AUTH_MODE` env var):**
  1. `"traditional"` (Production): Full email + password sign-in (`LoginForm.tsx`) and restaurant workspace registration (`RegisterForm.tsx` -> `/api/auth/register`), which creates a new `Restaurant`, `OWNER` user, and default `KitchenStation`s.
  2. `"pin"` (Development/Quick Demo): PIN-based quick login (`PinLoginForm.tsx` verified against `DEV_AUTH_PIN`).
- **User Roles (`enum UserRole`):**
  - `SUPER_ADMIN`: Platform-wide administration (`/admin`, `AdminOverview.tsx`).
  - `OWNER`: Full restaurant control, billing/plan, settings, staff, menu, analytics.
  - `MANAGER`: Day-to-day restaurant operations, staff, menu, orders, delivery, bookings.
  - `WAITER`: Floor map, tables, live orders, waiter service requests.
  - `KITCHEN`: Kitchen Display System (KDS) & dish prep status updates.
  - `CASHIER`: Payments verification, digital receipts, order settlement.
- **Staff Shifts (Clock In / Clock Out):**
  - `StaffShift` model + `/api/staff/shifts` + Header `Clock In` / `Tools` dropdown (`Header.tsx`, `StaffShiftsPanel.tsx`). Tracks `clockInAt`, `clockOutAt`, `totalMinutes`.

---

## 3. Complete Database Schema (`prisma/schema.prisma`)

### Enums
- `UserRole`: `SUPER_ADMIN`, `OWNER`, `MANAGER`, `WAITER`, `KITCHEN`, `CASHIER`
- `SubscriptionTier`: `STARTER`, `GROWTH`, `PRO`, `ENTERPRISE`
- `SubscriptionStatus`: `ACTIVE`, `TRIAL`, `PAST_DUE`, `CANCELLED`
- `TableStatus`: `AVAILABLE`, `OCCUPIED`, `RESERVED`, `NEEDS_CLEANING`
- `SpiceLevel`: `NONE`, `MILD`, `MEDIUM`, `HOT`, `EXTRA_HOT`
- `OrderStatus`: `PENDING`, `CONFIRMED`, `PREPARING`, `READY`, `SERVED`, `COMPLETED`, `CANCELLED`
- `OrderPriority`: `NORMAL`, `HIGH`, `RUSH`, `VIP`
- `OrderItemStatus`: `PENDING`, `PREPARING`, `READY`, `SERVED`, `CANCELLED`
- `ServiceRequestType`: `CALL_WAITER`, `REQUEST_WATER`, `REQUEST_BILL`, `CLEAN_TABLE`, `NEED_CUTLERY`, `CUSTOM`
- `ServiceRequestStatus`: `PENDING`, `ACKNOWLEDGED`, `COMPLETED`
- `PaymentMethod`: `CASH`, `CARD`, `STRIPE`, `APPLE_PAY`, `GOOGLE_PAY`, `EASYPAISA`, `JAZZCASH`, `BANK_TRANSFER`
- `PaymentStatus`: `PENDING`, `SUCCEEDED`, `FAILED`, `REFUNDED`
- `GameType`: `TIC_TAC_TOE`, `TRIVIA`, `WORD_DUEL`
- `GameMode`: `SOLO`, `PASS_AND_PLAY`
- `GameStatus`: `ACTIVE`, `COMPLETED`
- `BookingType`: `RESERVATION`, `WAITLIST`
- `BookingStatus`: `WAITING`, `CONFIRMED`, `READY`, `SEATED`, `CANCELLED`, `NO_SHOW`
- `OrderType`: `DINE_IN`, `DELIVERY`, `PICKUP`
- `DeliveryStatus`: `PENDING`, `ASSIGNED`, `PICKED_UP`, `ON_THE_WAY`, `DELIVERED`, `FAILED`, `CANCELLED`
- `RiderStatus`: `AVAILABLE`, `BUSY`, `OFFLINE`
- `DeliveryChatSender`: `CUSTOMER`, `RIDER`

### Models (23 total)
1. `Restaurant` (profile, slug, currency, hours, tax/receipt settings, Wi-Fi, AI toggles, payment details, `guestGuideImages`, alert flags)
2. `User` (staff & owner accounts, role, `assignedStationId`)
3. `StaffActivityLog` (audit trail of staff actions with `entityType`, `entityId`, `metadata`)
4. `StaffShift` (clock-in/out records & total minutes)
5. `Table` (table number, capacity, zone, `qrCodeToken`, `floorX`, `floorY`, `shape`, `rotation`, `status`)
6. `KitchenStation` (code, name, color)
7. `MenuCategory` (name, sortOrder, active flag)
8. `MenuItem` (name, description, price, `spiceLevel`, prepTime, allergens, imageUrl, `stationId`, `categoryId`)
9. `MenuItemVariant` (size/portion variants + `priceDelta`)
10. `MenuItemModifier` (add-ons/toppings grouped by `groupName`, `priceDelta`, `isRequired`, `maxSelect`)
11. `ComboDeal` & `ComboDealItem` (bundled meals with custom price)
12. `Order` & `OrderItem` (dine-in, delivery, pickup; `orderNumber`, `priority`, `status`, `subtotal`, `taxAmount`, `discountAmount`, `totalAmount`, `approvedById`, `deliveryId`)
13. `ServiceRequest` (table calls: water, bill, waiter, cutlery, cleaning)
14. `Payment` (method, status, split info, gateway reference, `receipt`)
15. `DigitalReceipt` (receipt number, JSON snapshot, email status)
16. `Customer` & `LoyaltyTransaction` (phone/email CRM, visits, points, `lastVisitAt`)
17. `Review` (guest ratings 1–5, comment, recommendation, loyalty bonus trigger)
18. `GameSession` (in-table Tic-Tac-Toe, Trivia, Word Duel state & scores)
19. `TableBooking` (reservations & waitlist, `guestPhone`, `partySize`, `tableNumber`, `reservedFor`, `status`)
20. `DeliveryRider` (name, phone, `riderCode`, vehicle, `availability`, profile image)
21. `Delivery` (customer info, address, area, deliveryFee, `riderId`, `status`, `estimatedMinutes`, `notes`)
22. `DeliveryStatusHistory` (timestamped status progression + rider/POD notes)
23. `DeliveryMessage` (2-way live chat between customer & rider)
24. `DeliverySettings` (enabled flag, default fee, free delivery threshold, min order, `areaFees` JSON, `paymentOptions`, hours)

---

## 4. Dashboard Modules (Staff & Owner Workspace — `/dashboard/*`)

Layout & Navigation: `app/dashboard/layout.tsx`, `components/layout/Navigation.tsx`, `components/layout/Header.tsx` (includes global search `/api/search`, notifications `/api/notifications`, Clock In/Out, Dark/Light theme switcher, and quick tools dropdown).

1. **Overview (`/dashboard` — `DashboardOverview.tsx`, `dashboard.service.ts`):**
   - Live KPIs (orders today, revenue, active tables, pending waiter requests, bookings, deliveries) + staff directory snapshot (`StaffDirectoryTable.tsx`).
2. **Live Floor Map (`/dashboard/floor-map` — `FloorMapManager.tsx`, `lib/floor-plan.ts`):**
   - Interactive 2D visual floor plan with zoom, zones, Live View vs Edit Layout (drag-and-drop table positioning, shapes, rotation), and real-time table statuses (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `NEEDS_CLEANING`).
3. **Orders (`/dashboard/orders` — `LiveOrdersManager.tsx`, `/api/orders`):**
   - Real-time order queue (Dine-in, Delivery, Pickup), order approval, status transitions (`PENDING -> CONFIRMED -> PREPARING -> READY -> SERVED -> COMPLETED`), priority assignment, and thermal receipt printing (`lib/thermal-print.ts`).
4. **Delivery & Dispatch (`/dashboard/delivery` — `DeliveryManager.tsx`, `delivery.service.ts`):**
   - Manage incoming delivery orders, rider roster (`riderCode`, vehicle, availability), **Auto-Assign Best Rider**, **Copy Tracking Link**, **Geofenced Delivery Zones & Area Pricing**, delivery settings, and view Proof of Delivery (POD) notes.
5. **Tables & QR (`/dashboard/tables` — `TablesManager.tsx`, `table.service.ts`):**
   - CRUD tables, assign zones & seating capacity, generate/download/print unique table QR codes (`/r/[slug]/t/[token]`), and regenerate QR tokens (`/api/tables/[id]/regenerate-qr`).
6. **Menu & Combos (`/dashboard/menu` — `MenuManager.tsx`, `menu.service.ts`):**
   - Categories, dishes, variants, modifiers, combo deals, allergen tags, and image uploads (Cloudinary/local).
   - **Dynamic Category Workflows:** Automatically hides/disables `Spice Level` (resets to `NONE`) for non-savory categories (Ice Cream, Desserts, Beverages, Coffee, Tea, Bakery) and offers category-tailored quick-add modifier/topping chips.
7. **Kitchen Display (KDS) (`/dashboard/kitchen` — `KitchenStationsManager.tsx`, `kitchen.service.ts`):**
   - Station-filtered ticket board (Grill, Drinks, Dessert, etc.), **Priority Badges** (`NORMAL`, `HIGH`, `RUSH`, `VIP`), **Live 1-second `MM:SS` Preparation Timer** with color-coded urgency, and item-level `PREPARING` / `READY` controls.
8. **Payments & Receipts (`/dashboard/payments` — `PaymentsManager.tsx`, `/api/payments`):**
   - Payment ledger, manual verification for Cash / Bank Transfer / EasyPaisa / JazzCash, online Stripe checkout verification, split bill support, and digital receipt issuance.
9. **Customers & Loyalty (`/dashboard/customers` — `CustomersManager.tsx`, `customer.service.ts`):**
   - Customer CRM directory with visit history, total spend, and loyalty points.
   - **Inactive / Dormant Tracking:** `INACTIVE` ("Dormant") filter with `30`, `60`, `90`, or custom day threshold + `Dormant Xd` badge.
   - **Event-Specific Re-engagement:** Modal to send `REENGAGE`, `BIRTHDAY`, `ANNIVERSARY`, or `CUSTOM` campaigns via WhatsApp or Email.
10. **Bookings & Waitlist (`/dashboard/bookings` — `BookingsManager.tsx`, `booking.service.ts`):**
    - Manage table reservations & walk-in waitlist queue, assign tables, update statuses (`WAITING`, `CONFIRMED`, `READY`, `SEATED`, `CANCELLED`, `NO_SHOW`).
    - **Automated WhatsApp QR on Confirm:** When status becomes `CONFIRMED`, automatically sends a WhatsApp message (no email) containing the assigned table number, direct pre-order menu link, and table QR code image.
    - Also sends WhatsApp alert when table is `READY`.
11. **Guest Reviews (`/dashboard/reviews` — `reviews.service.ts`, `/api/reviews`):**
    - View guest ratings/feedback, toggle public visibility, and manage `publicReviewsEnabled`.
12. **Team & Roles (`/dashboard/staff` — `StaffManager.tsx`, `staff.service.ts`):**
    - Create/edit/delete staff accounts, assign roles (`MANAGER`, `WAITER`, `KITCHEN`, `CASHIER`, or custom label mapped to base role) and kitchen stations.
    - **Icon-Only Actions:** Analytics Chart (`BarChart3`) for **Staff Performance Modal** (`/api/staff/[id]/performance`: orders handled, tables served, revenue handled, avg order value, shift hours, recent logs), Pen (`Edit3`) for edit, Trash (`Trash2`) for delete.
13. **Settings & System Extensions (`/dashboard/settings` — `app/dashboard/settings/page.tsx`):**
    - `RestaurantSettingsForm.tsx`: Brand info, address, timings, currency, guest Wi-Fi, **Guest Guide Images** upload.
    - `OperationsSettingsPanels.tsx`: Tax & receipt footer, booking rules, WhatsApp alert toggles, payment methods & local bank/mobile wallet accounts.
    - `SecurityAndPlanPanel.tsx`: Subscription tier & usage counters + password change.
    - `AppearanceSettingsPanel.tsx`: Custom UI theme presets (`config/themes.ts`).
    - `AiSettingsPanel.tsx`: Toggle AI Assistant & Guest AI Menu Assistant.
    - `DataBackupPanel.tsx`: Export/backup restaurant JSON data (`/api/restaurant/backup`).
    - `SystemExtensionsPanel.tsx`: **Audit Logs** (`/api/restaurant/audit-logs`), **POS Hardware Integration** (58mm/80mm thermal receipt print + ESC/POS cash drawer kick test), and **Outbound Webhooks** (URL, secret, event subscriptions, test payload sender).
14. **FAQ & Help Center (`/dashboard/faq` — `FaqCenter.tsx`):**
    - Accessible from side navigation and header Tools dropdown; searchable accordion organized into `Tables & QR`, `Orders`, `Kitchen Display`, and `Payments`.
15. **About TableOS (`/dashboard/about` — `AboutPlatformShowcase.tsx`, `config/system-guides.ts`):**
    - Bilingual (English + Roman Urdu) interactive system guide explaining the entire platform.
16. **Super Admin (`/admin` — `AdminOverview.tsx`):**
    - Platform-wide overview of all tenant restaurants, subscription tiers, and counts.

---

## 5. Public & Customer/Rider Portals (No Staff Login Required)

Every public page includes a **Bilingual Interactive Guide** (`BilingualGuideModal.tsx` + `config/system-guides.ts` in English & Roman Urdu).

1. **Smart Table QR Ordering (`/r/[slug]/t/[token]` — `GuestTableApp.tsx`):**
   - Full dine-in app opened by scanning a table's QR code:
     - **Menu & Combos:** Browse categories, search, view dish details, select variants/modifiers/spice notes, add to cart, place order (`/api/public/r/[slug]/t/[token]/orders`).
     - **AI Menu Assistant (`GuestAiMenuChat.tsx`):** Bilingual (English & Roman Urdu) AI dish recommender (`/api/ai-assistant`).
     - **Live Order ETA & Status:** Track kitchen progress in real time.
     - **Assistance Requests:** One-tap `Call Waiter`, `Request Water`, `Need Cutlery`, `Clean Table`, `Request Bill` (`/api/public/r/[slug]/t/[token]/service-requests`).
     - **Checkout & Split Bills (`GuestCheckoutModal.tsx`):** Pay full or split (`1/2`, `1/3`, `1/4`, custom) via Cash, Card/Stripe, EasyPaisa, JazzCash, or Bank Transfer (`/api/public/r/[slug]/t/[token]/payments`).
     - **Table Games (`GuestGamesPanel.tsx`):** Solo or Pass-and-Play Tic-Tac-Toe, Trivia, and Word Duel (`/api/public/r/[slug]/t/[token]/games`).
     - **Loyalty Rewards (`GuestRewardsPanel.tsx`) & Feedback (`GuestFeedbackPanel.tsx`):** View points, redeem discounts, submit star reviews (+5 bonus loyalty points when email is provided), and view uploaded Guest Guide Images with fullscreen/download support.

2. **Public Table Booking & Waitlist (`/book/[slug]` — `PublicBookingPage.tsx`):**
   - Reserve a future table (auto-checks party size vs table capacity & slot conflicts) or join live walk-in waitlist.
   - **Check Status by Phone:** Customers enter their phone number to see live queue/booking status, **Assigned Table Number**, a direct **Pre-Order Menu** link (`/r/[slug]/t/[token]`), and a **View Table QR** modal.

3. **Public Online Delivery Storefront (`/delivery/[slug]` — `PublicDeliveryPage.tsx`, `public-delivery.service.ts`):**
   - Public menu storefront for delivery/pickup orders with area-based delivery fee calculation, free-delivery threshold logic, international phone validation, and payment method selection. Redirects to live tracking after checkout.

4. **Live Delivery Tracking & 2-Way Rider Chat (`/delivery/track/[orderId]` — `PublicDeliveryTrackPage.tsx`):**
   - Real-time delivery status timeline (`PENDING -> ASSIGNED -> PICKED_UP -> ON_THE_WAY -> DELIVERED`).
   - Shows assigned rider info, **Call Rider**, **Chat on WhatsApp** button, and an **In-App 2-Way Live Chat Modal** (`/api/public/delivery/track/[orderId]/chat`) where customer and rider exchange messages in real time.

5. **Rider Portal (`/rider/[riderCode]` — `RiderPortalPage.tsx`, `rider-portal.service.ts`):**
   - Dedicated mobile-friendly portal for delivery riders accessed via their unique `riderCode` (no staff dashboard login needed).
   - View active assigned deliveries, customer phone/WhatsApp/address, reply to customer in-app chat messages, and update status (`PICKED_UP`, `ON_THE_WAY`, `DELIVERED`).
   - **Proof of Delivery (POD):** Clicking `Mark Delivered` opens a POD confirmation modal to capture recipient name/signature and delivery confirmation note (saved to `Delivery.notes` & `DeliveryStatusHistory`).

6. **Public Reviews Page (`/reviews/[slug]` — `PublicReviewsPage.tsx`):**
   - Verified guest reviews showcase with average rating, recommendation percentage, live restaurant open/closed status, hours, and spinning refresh button.

---

## 6. Third-Party Integrations & Environment Variables

All integrations in `lib/` are **optional and gracefully degraded** — if credentials are omitted, TableOS continues operating without crashing:

1. **Cloudinary (`lib/cloudinary.ts`, `/api/upload`):**
   - Env: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   - Uploads dish photos, logos, cover banners, rider avatars, and guest guide images organized by restaurant folder; falls back to local `/public/uploads` in development if unconfigured.
2. **Resend Email (`lib/email.ts`):**
   - Env: `RESEND_API_KEY`, `EMAIL_FROM`.
   - Sends responsive HTML order confirmations, digital payment receipts, reservation confirmations, and customer re-engagement emails. Failures are logged and never block order/payment completion.
3. **Meta WhatsApp Cloud API (`lib/whatsapp.ts`, `/api/webhook`):**
   - Env: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_NOTIFY_TO`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_TEMPLATE_ORDER`, `WHATSAPP_TEMPLATE_PAYMENT`, `WHATSAPP_TEMPLATE_RESERVATION`, `WHATSAPP_TEMPLATE_LANG`.
   - Sends staff alerts (new order, waiter call, booking) and customer alerts (booking confirmed + table QR/pre-order link, table ready, re-engagement).
   - `/api/webhook` implements Meta's `GET` challenge verification (`hub.mode`, `hub.verify_token`, `hub.challenge`, HTTP 200 plain text / 403 mismatch) and `POST` incoming message/status webhook handler.
4. **Payment Gateways (`lib/payments/*`, `/api/payments/checkout`, `/api/webhooks/stripe`):**
   - Env: `PAYMENT_PROVIDER` (`"stripe" | "safepay" | "payfast"`), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
   - Modular adapter interface (`lib/payments/types.ts`, `index.ts`) supporting Stripe Checkout + webhook signature verification, plus extensible local Pakistan gateway scaffolding (`local-gateways.ts` for Safepay/PayFast), alongside Cash on Delivery, EasyPaisa, JazzCash, and Bank Transfer.
