# Phase 07 — Advanced Loyalty & Marketing Automation Implementation

## Parallel Development Notice
To avoid conflicting with Claude's ongoing Phase 06 / Phase 06.5 work:
- **Zero edits** were made to `prisma/schema.prisma`, `lib/navigation/items.ts`, `package.json`, `pnpm-lock.yaml`, or any Phase 06 / 06.5 files.
- **Zero destructive DB commands** were executed; live Neon PostgreSQL data is untouched.
- **Zero real emails or WhatsApp messages** are dispatched in development or demo mode.

## Module Status

| Feature | Files | Status |
| --- | --- | --- |
| Loyalty Points Engine (configurable spend/points, caps, tips excluded, ledger reconciliation, split-bill allocation, membership tiers, stamp cards, referrals) | `lib/loyalty/engine.ts` | Completed & Verified (unit tests) |
| Coupon & Discount Validation Engine (min order, max cap, expiry, usage limits, stacking) | `lib/loyalty/coupons.ts` | Completed & Verified (unit tests) |
| Segmentation, `WHEN → IF → THEN` Automations & Template Renderer | `lib/loyalty/automation.ts` | Completed & Verified (unit tests) |
| Automated Unit Tests (9/9 passing) | `tests/loyalty.test.ts` | Passing |
| Loyalty API (`GET` / `PATCH`, reads real `Customer`, `LoyaltyTransaction`, `Order`) | `app/api/loyalty/route.ts` | Completed & Verified (`tsc`) |
| Campaigns & Automation API (`GET` / `PATCH`, zero real sends) | `app/api/campaigns/route.ts` | Completed & Verified (`tsc`) |
| Digital Membership Card (opaque `MEM-XXXXXX` ID, zero PII) | `features/loyalty/DigitalMembershipCard.tsx` | Completed & Verified (`tsc`) |
| 8-Tab Loyalty & Rewards Workspace | `features/loyalty/LoyaltyWorkspace.tsx`, `app/dashboard/loyalty/page.tsx` | Completed & Verified (`tsc`) |
| 7-Tab Campaigns & Automation Workspace | `features/marketing/CampaignsWorkspace.tsx` | Completed & Verified (`tsc`) |

## Pending Shared-File Integrations (Deferred for Safe Merge with Claude)
1. **Sidebar link update** (`lib/navigation/items.ts`): Point `Loyalty & Rewards` from `/dashboard/customers?view=loyalty` to `/dashboard/loyalty` once parallel edits settle.
2. **Campaigns route mount** (`features/marketing/MarketingSectionView.tsx`): Render `<CampaignsWorkspace />` when `section === "campaigns"`.
3. **Centralized Settings** (`app/dashboard/settings/page.tsx`): Add `Settings → Loyalty & Rewards` panel wired to `PATCH /api/loyalty`.
4. **Prisma Schema Promotion** (optional future migration): Promote `Restaurant.alertThresholds.loyaltyProgram` and `Restaurant.alertThresholds.marketingAutomation` into dedicated additive tables (`LoyaltyProgramSettings`, `MembershipTier`, `LoyaltyReward`, `Coupon`, `StampCard`, `Referral`, `MarketingCampaign`, `AutomationRule`, `MessageTemplate`) after Claude finishes schema changes.
5. **Order/Refund Hooks**: Wire `calculateEarnedPoints` / `allocateSplitBillPoints` into order completion and refund services once Phase 06 checkout/split-bill work is finalized.
