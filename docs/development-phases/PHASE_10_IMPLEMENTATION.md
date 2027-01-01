# Phase 10: Advanced AI Restaurant Assistant

**Status:** Implemented and tested locally. **Live Gemini** and the **live database** are not tested.

1. Design: [AI_ASSISTANT_ARCHITECTURE.md](../architecture/AI_ASSISTANT_ARCHITECTURE.md)
2. Audit: [PHASE_10_AUDIT_REPORT.md](../audit-reports/PHASE_10_AUDIT_REPORT.md)
3. Testing and example questions: [AI_ASSISTANT_TESTING_GUIDE.md](../testing-guides/AI_ASSISTANT_TESTING_GUIDE.md)
4. Gemini setup: [AI_PROVIDER_SETUP.md](../setup-guides/AI_PROVIDER_SETUP.md)

## What it can do

1. **Answer** about sales, profit, costs, menu, stock, staff, deliveries, tables, bookings, customers, complaints and marketing.
2. **Understand** English, Urdu, Roman Urdu, mixtures and common misspellings, and remember the topic.
3. **Show** cards, tables, charts, warnings, QR codes and a link to the report.
4. **Prepare** eight kinds of changes that a person confirms.
5. **Brief** in the morning, afternoon, at closing, weekly and monthly.
6. **Listen and read aloud** through the browser.

## Apply the database step

```powershell
pnpm exec prisma db execute --file prisma/phase10.sql --schema prisma/schema.prisma
```

**Check:** the query below must return **4**.

```sql
SELECT count(*) FROM information_schema.tables
WHERE table_name IN ('AiSettings', 'AiConversation', 'AiMessage', 'AiAction');
```

**Undo:** `prisma/phase10.rollback.sql`. It deletes saved conversations, so back up first.

## Test results

| Check | Result |
| --- | --- |
| **Unit tests** | 486 of 486 |
| **Database suites** | 344 of 344 in 27 suites |
| **Browser checks** | 42 of 42: chat, drafts, settings, roles, 5 screen sizes, dark theme, 8 people at once |
| **Types, lint, schema, production build** | Clean |
| **Database script** | Applied twice and rolled back on a copy of the live structure; no rows changed |
