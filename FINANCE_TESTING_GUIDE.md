# Finance Testing Guide

**Never test against the live database.** Use a local `prisma dev` database or the demo workspace.

## Automated

```powershell
pnpm test
```

Covers the reference month (net profit **150,000**, margin **31.25%**), postings, periods, roles and balanced demo books.

## By hand, in the demo workspace

1. Generate demo data (**medium**), then open Finance.
2. **Add an expense** as Manager; approve it as Owner; pay it.
3. **Cash drawer:** open, record cash out, close with a different count. A reason is required.
4. **Lock** a past month in Financial Settings; try to post into it.
5. Run the finance **scenarios** in Demo controls and watch the alerts.
6. Switch to **Cashier** and **Waiter**: only the drawer, then nothing.

## Checked on a local database (28 December 2026)

1. `phase03.sql` on top of the previous schema leaves **no difference** from the new one; rollback leaves only the role value.
2. **Preview equals activation:** 1,563 records.
3. Syncing twice, and two at once, **adds nothing**.
4. Double payment and a retried transfer **post once**.
5. **Backup restored** into another restaurant: 8,483 entries, none added by the next sync, same totals.
6. **Roles** over HTTP for six roles.
7. **Local timings** (Owner): overview 2.6 s, other screens under 0.7 s. Not measured on Neon.

## Not checked

1. **Live updates** between two screens (the local database has no notifications).
2. **Neon** speed and first activation on your real history.
3. Printed layout, and opening the Excel files.
