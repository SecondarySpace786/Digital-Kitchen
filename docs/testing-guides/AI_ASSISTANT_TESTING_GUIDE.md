# AI Assistant Testing Guide

**Use the demo workspace.** It never contacts Google and sends no real messages.

## Automated tests

```powershell
pnpm test
```

Database tests need a **disposable local** database. They refuse any other address.

```powershell
$env:BACKUP_TEST_DATABASE_URL="postgres://postgres:postgres@127.0.0.1:5433/test"; pnpm exec tsx --conditions=react-server --test tests/integration/assistant.itest.ts
```

| File | Proves |
| --- | --- |
| `assistant.itest.ts` | Figures, days, roles, other restaurants, conversations, retention |
| `assistant-actions.itest.ts` | Confirm, edit, cancel, expiry, ten clicks at once |
| `assistant-gemini.itest.ts` | Wrong key, quota, outage, broken stream, stop (fake local Gemini) |
| `demo-assistant.itest.ts` | Demo answers equal the demo reports |

## Walkthrough in the demo

1. **Settings → Demo & Testing:** create the workspace and generate data.
2. **Open the round button** at the bottom right and ask `sales last month`.
3. **Press the link** under the answer. The report must show the **same figure**.
4. **Follow up:** `compare with the month before`, then `show this in a chart`.
5. **Ask** `Add expense 5000 for electricity`. Nothing is saved yet.
6. **Change** the amount to 5500 and press **Confirm**. Check **Finance → Expenses**.
7. **Enter the demo as Waiter** and ask for the profit. It must be refused.

## Example questions

1. Show me today's sales
2. What about yesterday?
3. Compare today's sales with yesterday
4. Profit this month
5. Expenses last month
6. Which dishes generated the highest profit?
7. Least selling dishes last month
8. Sales by order type last month
9. Cancelled orders last month
10. What should I buy?
11. Ingredients expiring soon
12. Supplier balances
13. Delayed deliveries
14. Bookings tomorrow
15. End of day briefing
16. Aaj kitni sale hui hai?
17. Aj ka total profit kitna bana?
18. Kal kitny orders aye thy?
19. Is month mera kitna kharcha hua?
20. Sab sy ziada konsi dish sale ho rahi hai?
21. Konsa saman khatam hony wala hai?
22. Aaj kitny waiter duty par hain?
23. Kal ky muqably mein aj sales kesi hain?
24. Mujhy pichly 7 din ki report dikhao.
25. Is waqt kitni tables available hain?
26. Kis customer ki complaint pending hai?
27. Kon sa rider delivery par hai?
28. Cash aur online payment alag alag batao.
29. Mujhy sirf JazzCash ki payments dikhao.
30. آج میری کتنی سیل ہوئی ہے؟
31. اس مہینے کا منافع کتنا ہے؟
32. کون سا سامان ختم ہونے والا ہے؟
33. کل کی سیل بتاؤ
34. کیا خریدنا چاہیے
35. جاری ڈیلیوریز
36. آج کا خلاصہ
