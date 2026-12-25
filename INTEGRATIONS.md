# Third-Party Integrations Setup Guide (TableOS)

All four third-party integrations are **optional**. If any integration's credentials are omitted from `.env`, TableOS automatically disables or falls back gracefully without interrupting core restaurant operations.

> **Database Note:** TableOS persists all records (including Cloudinary `publicId`s, `Payment` transactions, and `DigitalReceipt`s) in **PostgreSQL via Prisma** (`prisma/schema.prisma`).

---

## 1. Cloudinary Image Uploads
Used for dish images, restaurant logos, cover banners, and rider profile photos, organized under `tableos/<restaurantId>/<folder>`.

**Environment Variables:**
```env
CLOUDINARY_CLOUD_NAME="your-cloud-name"
CLOUDINARY_API_KEY="your-api-key"
CLOUDINARY_API_SECRET="your-api-secret"
```

- **Server-side only:** Uploads (`POST /api/upload`) and deletions (`DELETE /api/upload`) are signed server-side in `lib/cloudinary.ts` using SHA-1 signatures. Secrets are never exposed to the client.
- **Fallback:** When omitted, images are stored locally under `public/uploads/<restaurantId>/`.

---

## 2. Email Notifications & Receipts
Used for digital payment receipts, itemized order confirmations, and table reservation/waitlist confirmations.

`EMAIL_PROVIDER` selects the sender: **`smtp`** (Gmail) or **`resend`** (default).

### Gmail SMTP
```env
EMAIL_PROVIDER="smtp"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_SECURE="true"
SMTP_USER="you@gmail.com"
SMTP_PASS="<16-character Google App Password>"
SMTP_FROM_NAME="Digital Restaurant"
```

1. **App Password:** enable 2-Step Verification on the Google account, then create one.
2. **Sender:** mail always comes from `SMTP_USER`. The restaurant name is used as the display name, else `SMTP_FROM_NAME`.
3. **Status:** "accepted" means Gmail took the message. SMTP reports no delivery or bounce events; bounces arrive in the `SMTP_USER` inbox.
4. **Limits:** Gmail caps daily sending (roughly 500 recipients for a free account).
5. **Vercel:** add the same variables to the project settings and redeploy. Routes must use the Node.js runtime (the default).

### Resend

**Environment Variables:**
```env
RESEND_API_KEY="re_..."
EMAIL_FROM="TableOS <receipts@yourdomain.com>"
# Optional delivery status: add a Resend webhook for /api/webhooks/resend
# (email.delivered, email.bounced, email.failed) and set its signing secret.
RESEND_WEBHOOK_SECRET="whsec_..."
```

### Both providers
- **Templates:** The payment receipt lives in `lib/receipt/template.ts`; order and booking templates in `lib/email.ts` include order ID, itemized quantities/prices, subtotal, tax, delivery fee, and total amount.
- **Failure safety:** Email errors are logged (`[EMAIL_*_FAILED]`) and never block order, booking, or payment completion.

---

## 3. Meta WhatsApp Cloud API
Used for staff/admin alerts (new orders, payment confirmations, reservations, order cancellations) and customer table-ready updates.

**Environment Variables:**
```env
WHATSAPP_ACCESS_TOKEN="EAAG..."
WHATSAPP_PHONE_NUMBER_ID="1234567890"
WHATSAPP_NOTIFY_TO="923001234567"
# Optional approved template names for outside-24h-window Meta compliance
WHATSAPP_TEMPLATE_ORDER=""
WHATSAPP_TEMPLATE_PAYMENT=""
WHATSAPP_TEMPLATE_RESERVATION=""
WHATSAPP_TEMPLATE_LANG="en_US"
```

- **Meta Policy & Consent:** Internal alerts go to `WHATSAPP_NOTIFY_TO` (or the restaurant's `whatsappAlertPhone`). Customer-facing messages respect `consentGranted` and support approved WhatsApp Business templates (`type: "template"`) via `lib/whatsapp.ts`.

---

## 4. Payment Gateway (Stripe + Pakistan Local Gateway Extensibility)
Supports online card checkout alongside **Cash on Delivery** (always available).

**Environment Variables:**
```env
NEXT_PUBLIC_APP_URL="http://localhost:3000"
PAYMENT_PROVIDER="stripe" # "stripe" | "safepay" | "payfast"
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
```

- **Server-side verification & idempotency:**
  - `POST /api/payments/checkout` creates a server-verified Checkout Session (`lib/payments/stripe.ts`).
  - `POST /api/webhooks/stripe` verifies the `Stripe-Signature` HMAC-SHA256 header with a 5-minute replay window and calls `recordVerifiedGatewayPayment()` (`lib/payments/index.ts`), using `Payment.providerEventId` (`@unique`) and `providerReference` checks to prevent duplicate payment processing.
  - Handles `SUCCEEDED`, `PENDING`, `FAILED`, and `REFUNDED` transitions.
- **Important Note for Pakistan:**
  - Stripe does **not** directly support Pakistan-registered businesses or local PKR bank accounts.
  - For domestic PKR production payments, use a Pakistani gateway such as **Safepay** or **PayFast**. The gateway abstraction in `lib/payments/types.ts` and `lib/payments/local-gateways.ts` allows switching `PAYMENT_PROVIDER` without rewriting the order or checkout system.
