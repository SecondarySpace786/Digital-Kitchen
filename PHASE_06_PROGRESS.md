# Phase 06 — Advanced Customer Experience Progress & Architecture

> **Out of date.** The verified status is in [PHASE_06_AUDIT_REPORT.md](PHASE_06_AUDIT_REPORT.md).

## Overview
Phase 06 enhances the end-to-end TableOS customer journey (QR scan → browsing → allergen safety → smart recommendations → group/split bill → checkout → order tracking → waiter requests → private complaints → multilingual UI) while strictly preserving the existing TableOS design system, sidebar structure, and database safety.

## Module Status Checklist

| Area | Status | Notes |
| --- | --- | --- |
| Existing QR Guest App, Menu, Cart, Checkout, Rewards, Games, Wi-Fi | Already working | Reused `features/guest/*` and `/api/public/r/[slug]/t/[token]/*` |
| Multilingual Core (`en` / `roman` / `ur` with RTL) | Implemented & Tested | `lib/cx/i18n.ts` — full dictionary parity verified by unit test |
| Allergy & Dietary Conflict Engine | Implemented & Tested | `lib/cx/allergens.ts` — case-insensitive substring conflict detection |
| Deterministic Smart Food Recommendations | Implemented & Tested | `lib/cx/recommendations.ts` — zero AI cost, excludes cart & allergens |
| 7-Mode Split Bill Calculator | Implemented & Tested | `lib/cx/split-bill.ts` — `FULL`, `EQUAL`, `MY_ITEMS`, `SELECTED_ITEMS`, `CUSTOM`, `FOR_GUEST`, `SPLIT_SHARED`, exact rounding |
| Customer Experience Settings API & UI | Implemented | `app/api/restaurant/cx-settings/route.ts` + `features/settings/CustomerExperienceSettingsPanel.tsx` (in centralized Settings → Orders) |
| Private Complaints API (Guest + Owner) & Queue UI | Implemented | `/api/public/r/[slug]/t/[token]/complaints`, `/api/cx/complaints`, `features/reviews/ComplaintsManagerPanel.tsx` |
| Customer Experience Insights API & Bar | Implemented | `/api/cx/insights`, `features/customers/CxInsightsBar.tsx` (in Customers page, zero new sidebar links) |
| Guest UI Components (Split Bill, Allergy Bar, Recommendations, Complaint Modal) | Implemented | `features/guest/{GuestSplitBillCalculator,GuestAllergyBar,GuestRecommendationsStrip,GuestComplaintModal}.tsx` |
| Database Schema Changes | Zero destructive changes | Reuses `Restaurant.alertThresholds.customerExperience` and `ServiceRequest` structured complaint payload |

## Files Created
- `lib/cx/i18n.ts`
- `lib/cx/allergens.ts`
- `lib/cx/recommendations.ts`
- `lib/cx/split-bill.ts`
- `lib/cx/settings.ts`
- `tests/cx.test.ts`
- `app/api/restaurant/cx-settings/route.ts`
- `app/api/cx/complaints/route.ts`
- `app/api/cx/insights/route.ts`
- `app/api/public/r/[slug]/t/[token]/complaints/route.ts`
- `features/guest/GuestSplitBillCalculator.tsx`
- `features/guest/GuestAllergyBar.tsx`
- `features/guest/GuestRecommendationsStrip.tsx`
- `features/guest/GuestComplaintModal.tsx`
- `features/settings/CustomerExperienceSettingsPanel.tsx`
- `features/reviews/ComplaintsManagerPanel.tsx`
- `features/customers/CxInsightsBar.tsx`

## Files Modified
- `app/dashboard/customers/page.tsx` — Added `CxInsightsBar`
- `app/dashboard/reviews/page.tsx` — Added `ComplaintsManagerPanel`
- `app/dashboard/settings/page.tsx` — Added `CustomerExperienceSettingsPanel` inside Orders settings
