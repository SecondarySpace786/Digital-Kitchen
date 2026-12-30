# Phase 06.5 — Smart Customer Recognition, Complaint Management & Service Recovery

> **Out of date.** The verified status is in [PHASE_06_AUDIT_REPORT.md](PHASE_06_AUDIT_REPORT.md).

## Summary
Implements the complete internal-only returning customer recognition, complaint workflow, escalation engine, recurring dish issue detector, follow-up tracking, and service recovery system with **zero destructive database changes** and full multi-tenant isolation.

## Implemented Components

| Area | Files | Status |
| --- | --- | --- |
| Customer Recognition Engine (PK/intl phone normalization, confidence scoring, no name-only matching) | `lib/cx/recognition.ts` | Implemented & Tested |
| Complaint Categories, 10-Status Workflow, Escalation & Recurring Detection | `lib/cx/complaints.ts` | Implemented & Tested |
| Unit Tests (6/6 passing) | `tests/recognition.test.ts` | Passing |
| Complaints CRUD + KPIs + Recovery + Follow-up API | `app/api/cx/complaints/route.ts` | Implemented |
| Staff-Only Customer Recognition API | `app/api/cx/recognition/route.ts` | Implemented |
| Complaint & Recovery Settings API | `app/api/restaurant/complaint-settings/route.ts` | Implemented |
| Dedicated 6-Tab Complaints Management Page | `app/dashboard/customers/complaints/page.tsx`, `features/customers/ComplaintsWorkspace.tsx` | Implemented |
| Sidebar Registration (`Customers & CRM → Complaints`) & RBAC | `lib/navigation/items.ts`, `lib/access.ts` | Implemented |
| Centralized Settings Panel (Settings → Orders) | `features/settings/ComplaintRecoverySettingsPanel.tsx` | Implemented |

## Privacy & Safety Guarantees
- Internal notes, service attention states (`CRITICAL`, `ATTENTION_REQUIRED`, `FOLLOW_UP_PENDING`, `RECOVERED`, `NORMAL`), and staff guidance are **never** exposed in public APIs, QR pages, receipts, or booking confirmations.
- Ambiguous/shared contact numbers (e.g., family phone numbers) return `confidence: "UNCERTAIN"` with `requiresVerification: true` and never auto-associate complaint history.
- Reuses existing `ServiceRequest` (`type: "OTHER"`) with backward-compatible `[COMPLAINT_V2]` JSON payloads and `Restaurant.alertThresholds.complaintRecovery` — zero destructive schema migrations required.
