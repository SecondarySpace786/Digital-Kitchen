# Marketing Studio: Google Gemini Setup

Marketing Studio uses **Google Gemini only**, through the official `@google/genai` SDK.

## Environment variables

```env
GEMINI_API_KEY=""
GEMINI_IMAGE_MODEL="gemini-nano-banana-3"
GEMINI_TEXT_MODEL="gemini-3.5-flash-lite"
# Paid image generation is off unless this is set to "enabled".
GEMINI_IMAGE_GENERATION=""
```

1. **Server only.** Never prefix any of these with `NEXT_PUBLIC_`.
2. **Vercel:** add the first three under Project → Settings → Environment Variables, then redeploy.
3. **Remove** the old `OPENAI_*` variables; nothing reads them.

## Captions when a model is busy

```
configured model ──busy/quota/no reply──► gemini-3.5-flash-lite ──► gemini-3.1-flash-lite ──► error + Retry
```

1. **Key or setup errors** are shown at once, without trying another model.
2. **The studio names the model** that wrote each caption.
3. **Urdu replies** in the wrong script are rejected, not shown.
4. **Free tier limit seen in December 2026:** `gemini-3.6-flash` allowed **20 requests a day**.

## Database

Apply once, before deploying the new code:

```powershell
pnpm exec prisma db execute --file prisma/phase05_marketing.sql --schema prisma/schema.prisma
```

1. It **adds three tables** and changes no existing data.
2. **Undo:** `prisma/phase05_marketing.rollback.sql` (this deletes saved designs and usage history).

## Billing (checked December 2026)

1. **Images are off by default** and need a paid plan. No Gemini image model has a free tier.
2. **Captions** work on the free tier.
3. **Prices:** about $0.034 per 1K image; `gemini-3.5-flash-lite` is $0.30 / $2.50 per 1M input / output tokens.
4. **Quota and billing status** have no API. Check [Google AI Studio](https://aistudio.google.com/rate-limit).

Current lists: [models](https://ai.google.dev/gemini-api/docs/models), [pricing](https://ai.google.dev/gemini-api/docs/pricing), [deprecations](https://ai.google.dev/gemini-api/docs/deprecations).

## How a request flows

```
Studio (browser)
   │  product facts, mode, request id
   ▼
/api/marketing/*  ──  sign-in check (Owner / Manager)
   ▼
services/marketing  ──  app limits, usage record, status
   ▼
GeminiGateway ──► Gemini Interactions API   (live)
              └─► simulated replies          (demo workspaces)
   ▼
Cloudinary  ──►  poster drawn in the browser (name, price, logo, QR)
```

## Rules the app follows

1. **AI never draws** names, prices, logos, contact details or QR codes. The app does.
2. **Offline templates** are used only when you choose them, and are labelled.
3. **Connected** appears only after a real successful call.
4. **Preserve Original Dish** is an instruction to the AI, not a guarantee. **Generate Background Only** keeps your photo pixel-for-pixel.
