# Phase 02 Progress: Inventory, Recipes and Suppliers

**State:** built and tested on a **throwaway** database. **Not fully complete**: see section 4.
**Nothing** is committed, deployed or applied to the live database. **Phase 03 has not started.**

## 1. Apply before running against your live database

The dashboard, menu and order screens now **need the new tables**. Until **all** steps are done, changing an **order status** or a **dish** can fail.

1. **Stop the dev server** and back up the database.
2. Apply the additive script (after `phase01.sql`):

```powershell
pnpm exec prisma db execute --file prisma/phase02.sql --schema prisma/schema.prisma
```

3. Add live updates for the new tables:

```powershell
pnpm db:realtime
```

4. Regenerate the client, then start the app:

```powershell
pnpm exec prisma generate
```

**New dependencies:** none. **New environment variables:** none.

## 2. First use

1. **Ingredients:** open Inventory > Ingredients > Add Ingredient (name, base unit, purchase unit).
2. **Supplier:** add one under Suppliers.
3. **Purchase:** Purchase Orders > New Purchase. Tick **Goods have already arrived** to stock it at once.
4. **Recipe:** Recipes & Costing > New Recipe, or **Recipe & cost** on a dish in Menu & Combos.
5. **Switch on:** Inventory Settings > **Enable inventory management**.
6. **Test a deduction:** place an order, approve it (stock is **reserved**), start cooking (stock is **deducted**), then check Stock Movements.

```
order:  awaiting approval --> approved --> cooking --> ready / served / paid
stock:       untouched         reserved     deducted        no change
cancel:          -             released     not returned
```

Orders created **before** you switch inventory on are never deducted.

## 3. Status by feature

**Verified** means exercised on a test database. **Implemented** means built and type-checked but not exercised.

| Feature | Status | How it was checked |
| --- | --- | --- |
| Purchases, weighted average cost, partial receiving | Verified | API scenarios |
| Supplier balances, payments, returns | Verified | API scenarios |
| Recipe cost, profit, servings estimate | Verified | API scenarios |
| Reserve, deduct once, release, no refund of cooked food | Verified | API scenarios |
| Simultaneous orders cannot over-allocate | Verified | 8 orders for 5 servings |
| Automatic sold out and restock, manual off stays off | Verified | API scenarios |
| Expired stock refused, write-off, wastage cost | Verified | API scenarios |
| Stocktake approval, location transfer | Verified | API scenarios |
| Backup and restore into another account | Verified | one restore, counts and totals match |
| Waiter, chef, manager permissions, tenant isolation | Verified | API scenarios |
| AI inventory answers | Testing | English and Roman Urdu tried, Urdu script not |
| Combos and add-ons consumption, sub-recipes | Testing | unit tests only |
| Delivery and rider order deduction | Implemented | not exercised |
| Screens: overview, ingredients, recipes, reports, dashboard card | Testing | viewed, light, dark and mobile in part |
| Other screens and all form submissions from the UI | Implemented | the APIs behind them are verified |
| CSV, Excel and print export | Implemented | not opened |
| Live updates between devices | Implemented | the test database cannot deliver them |

## 4. Not built or limited

1. **Notifications:** alerts show on the Inventory and Overview pages only. No bell, email or WhatsApp.
2. **Supplier documents:** not built. Invoice uploads accept **images** only.
3. **PDF:** use Print, then "Save as PDF".
4. **Costing:** **weighted average** only.
5. **Settings:** no default unit, default location or per-feature toggles for packaging cost and servings.
6. **Deduction stage:** approval or cooking.
7. **AI purchase orders:** the assistant suggests quantities and links to the form; it does not fill it in.
8. **Global search:** finds inventory pages, not individual ingredients.
9. **Inventory Manager:** no preset. Create a custom role with the Inventory permissions.
10. **Branches:** storage locations are ready, branches are Phase 12.

## 5. Checks

1. `prisma validate`, type check and production build: **pass**.
2. Unit tests: **85 pass**.
3. End-to-end scenarios: **112 pass**.
4. Lint: **6 errors**, all from before this phase (`ShiftClockPill`, `GuestAiMenuChat`, `AiSettingsPanel`).

**Recommended next:** the repository has **no CI or pre-commit hooks**. Add a workflow that runs lint, type check, tests and a secret scan.

## 6. Phase 03 readiness

Purchases, supplier payments, wastage and recipe cost are stored with dates and amounts, so **finance and profit** can read them.
Close section 1 and click through the screens before starting it.
