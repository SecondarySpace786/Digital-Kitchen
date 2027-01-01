# Phase 10 Audit Report: AI Restaurant Assistant

Audit of commit `6386c02`, and what was changed after it.

## What the first version did well

1. **Look and feel** of the chat and its round button. Both are kept.
2. **No AI-written SQL** and no invented figures.
3. **Gemini only.** No other provider was added.

## Problems found and fixed

| # | Problem | Effect |
| --- | --- | --- |
| 1 | **Gemini was never used**, although the feature was called AI | No help with unusual wording, no honest status |
| 2 | **Days followed the server clock**, not the restaurant | Wrong "today" for several hours |
| 3 | **Briefing counted tips** and ignored refunds | Differed from Finance |
| 4 | **Briefing counted unapproved expenses** and had `lowStockCount: 0` written in the code | Wrong figures |
| 5 | **Every sales question answered "today"** | Period and filter were ignored |
| 6 | **Conversations sat in the browser** for the next person to read | Leak between people and restaurants |
| 7 | **Protection functions were written but never called** | No defence against injected commands |
| 8 | **Role gaps** for contact details, stations and reviews; the off switch was only visual | Data shown to the wrong role |
| 9 | **A running day was compared with a full day** | Always looked like a fall |
| 10 | **Delivery search** looked for `DLV-`, real codes start with `DEL-` | Never found |
| 11 | **Retry added a copy**, the page was blocked, no Urdu direction | Poor use |
| 12 | **Voice** only in English and silent on errors | Unusable in Urdu |
| 13 | **Several assistants** answered the same questions differently | Conflicting figures |
| 14 | **Request limits lasted hours too long** when the database was not set to UTC (older code, `lib/rate-limit.ts`) | People locked out |
| 15 | **A login given to another email address** would have passed on private conversations | Privacy |

**Number 14** does not show on a database that is set to UTC, which is the Neon default.

## Tests run

See [PHASE_10_IMPLEMENTATION.md](../development-phases/PHASE_10_IMPLEMENTATION.md) for results.

## Limits

1. **Gemini was tested with a local stand-in.** No request went to Google, so the live key and model are unverified.
2. **Real microphones and voices** need a check on a phone.
3. **Opens the page instead of preparing a draft:** captions, saved reports, customer follow-ups.
4. **Staff tasks** do not exist in TableOS, so the assistant cannot create one.
5. **Cost of ingredients** is an estimate until recipes and stock are complete. The answer says so.
6. **The live database** still lacks tables of earlier phases. Apply those first.
