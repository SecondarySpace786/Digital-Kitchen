# AI Assistant Architecture

The assistant answers from the **restaurant's own records**. **Google Gemini** is optional help with language; it never supplies a figure.

## How a question is answered

```
question
   │
   ▼
POST /api/ai-assistant ── signed in? ── ai.use? ── switched on? ── 30 a minute?
   │
   ▼
refuse secrets and injected commands        lib/ai/safety.ts
   │
   ├─ a command? ──► prepared draft ──► person confirms ──► page's own service
   │
   ▼
fixed rules + last question                 lib/ai/understand.ts
   │ not understood, and Gemini allowed
   ├──────────────► Gemini names ONE topic the role may open
   ▼
runTool ── permission check, every time     services/ai/tools/index.ts
   │
   ▼
Analytics sheets and live queries           same figures as the report pages
   │
   ▼
text + cards + chart + table + period + link to the report
```

1. **No SQL from AI.** There is no path from a model reply to a query. Gemini can only name a topic, a period and a filter from fixed lists.
2. **One calculation.** Sales, profit, costs and customers come from the **analytics sheets** of Phase 09, so the chat and the pages cannot disagree.
3. **Restaurant clock.** Days follow the restaurant's **timezone**. A running day is compared with the **same part** of the day before.
4. **Follow-ups.** The browser sends back what the last answer was *about*, never its figures. The server checks it like any other input.

## Files

| Part | Where |
| --- | --- |
| **Language, dates, rules** | `lib/ai/language.ts`, `periods.ts`, `vocabulary.ts`, `understand.ts` |
| **Topics and their permissions** | `lib/ai/topics.ts` |
| **Answers** | `services/ai/assistant.service.ts`, `services/ai/tools/` |
| **Prepared changes** | `services/ai/actions.service.ts`, `services/ai/actions/` |
| **Gemini** | `lib/ai/gemini.ts`, `services/ai/gemini.service.ts`, `lib/marketing/gemini/gateway.ts` |
| **Conversations, settings, usage** | `services/ai/conversations.service.ts`, `settings.service.ts` |
| **Screens** | `features/ai/`, `features/settings/AssistantSettingsPanel.tsx` |

**To add a topic:** add it to `topics.ts` with its permission, add a rule to `understand.ts`, and add a tool only if no analytics sheet has the answer.

## Who may ask what

1. **`ai.use`** opens the chat. Every topic also needs the **permission of its page**.
2. **Checked again** for each question, follow-up, saved conversation, draft and confirmation.
3. **Revoked access** works at once, because the session is read from the database on every request.
4. **Previewed roles** can ask, but save nothing and change nothing.

| Role | Gets | Does not get |
| --- | --- | --- |
| **Owner, Manager** | Everything their pages show | Assistant settings need `settings.manage` |
| **Accountant** | Finance and reports | Kitchen and floor work |
| **Cashier, Waiter** | Own work, tables, orders they may open | Sales totals, profit, payroll |
| **Kitchen** | Own tickets, stock they may open | Customers, money |
| **Rider** | Own deliveries | Everything else |

## Prepared changes

```
DRAFT ──confirm──► RUNNING ──► DONE
  │  └─15 minutes─► expired       └─unexpected error─► FAILED
  └──cancel──► CANCELLED
```

1. **Kinds:** expense, purchase order, booking, dish, combo, dish availability, complaint, supplier.
2. **Bound** to one person, one restaurant and one action. It works **once**.
3. **Runs the page's own service**, so approval and validation rules stay the same.
4. **Not possible from the chat:** payments, refunds, salaries, permissions, deletions, database work.

## Privacy

1. **Gemini receives** the question with phone numbers, emails and account numbers hidden, plus the list of topics the role may open.
2. **"Explain with Gemini"** sends totals without names. It is **off** until the owner switches it on.
3. **Free tier:** Google may use and review what is sent. Use a **paid plan** before sharing totals.
4. **Conversations** belong to one person. They are deleted after **90 days** unless the owner chooses another time, and when the login moves to another email address.
5. **Backups** contain the settings, never conversations or drafts.

## Database

`prisma/phase10.sql` adds **AiSettings**, **AiConversation**, **AiMessage** and **AiAction**. It changes no existing table. Undo: `prisma/phase10.rollback.sql`.

**Without these tables** questions are still answered. Saving conversations, settings and prepared changes says that an update is needed.
