# Phase 10 — Advanced AI Restaurant Assistant

## Overview
Extends the existing TableOS floating AI Assistant (`DashboardAiAssistant.tsx` + `/api/ai-assistant`) with context-aware prompts, conversation history, voice input, real-data daily business briefings, multilingual detection (`en` / `ur` / `roman`), and prompt-injection/secret protection — **zero duplicate assistants**, **zero schema changes**, and **zero autonomous financial/destructive actions**.

## Feature Status

| Feature | Files | Status |
| --- | --- | --- |
| Existing Role-Based Live DB Assistant (`finance`, `inventory`, `staff own-work`, `orders`, `tables`, `QR`, `reviews`, `timings`) | `app/api/ai-assistant/route.ts` | Already working & preserved |
| Language Detection (`en` / `ur` / `roman`), Page-Context Prompts, Secret Redaction & Prompt-Injection Guard | `lib/ai/assistant-core.ts` | Implemented & Verified (unit tests) |
| Daily Business Briefing API (`morning` / `afternoon` / `eod`, real DB aggregates, zero paid AI cost) | `app/api/ai-assistant/briefing/route.ts` | Implemented & Verified (`tsc`) |
| Enhanced Floating Chat UI (History drawer + search/delete, New chat, Maximize/Minimize, Copy, Retry, Stop generating, Optional Web Speech voice input, Context-aware prompts, One-tap Briefing) | `components/layout/DashboardAiAssistant.tsx` | Implemented & Verified (`tsc`) |
| Unit Tests (4/4 passing) | `tests/ai-assistant.test.ts` | Passing |

## Security & Privacy Protections
- Permissions checked on every API endpoint (`ai.use` and `reports.view` for briefing).
- No arbitrary AI-generated SQL; all figures come from typed Prisma aggregate queries scoped strictly to `session.restaurantId`.
- `redactSecrets` strips API keys, passwords, and Postgres URLs; `containsPromptInjection` flags override attempts.
- Voice input uses browser Web Speech API only on deliberate button click (never records continuously) with graceful typed fallback.
- Conversation history is stored client-side in `localStorage` under `tableos_ai_conversations_v1` (capped at 20 conversations).
