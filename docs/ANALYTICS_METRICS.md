# Analytics Metric Definitions

Every figure in **Business Analytics**, its **source record**, its **rule** and its **limits**. Screens, exports, saved reports and scheduled reports use the same functions, so one name always means one figure.

```
Orders, payments, refunds ──► salesEvents() ──► salesRows() ──► every sales figure
Finance ledger or records ──► bookRows()    ──► pnlOf()     ──► every profit figure
                                                     │
                        reconcile() compares both with Finance, Inventory and Payments
```

---

## 1. Shared rules

1. **Sale**: an order with status `SERVED` or `COMPLETED`. Placed, cooking and cancelled orders are not sales.
2. **Date of a sale**: the time it was **served**; if missing, the time it was completed, then last changed.
3. **Days, weeks, months**: always the **restaurant's own time zone**. A night shift counts on the calendar day of each order.
4. **Week**: Monday to Sunday.
5. **Period before**: the same number of days directly before. "This month" is compared with the same days of last month.
6. **Growth**: `(now − before) ÷ |before| × 100`. When the period before is **zero**, no percentage is shown.
7. **Money** is rounded to two decimals after adding up, not before.
8. **Shares and averages** are divided after adding up. They are never averages of averages.
9. **Missing data** is shown as missing, never as zero. A **share** of a total that is zero, or that refunds turned negative, is left empty.
10. **Free replacement orders** (`FREE-…`) count their ingredient cost, but not as a completed order.

---

## 2. Sales

Source: `Order`, `Payment`, `PaymentRefund`, `ServiceRecovery`. Code: `services/analytics/facts.service.ts`.

| Figure | Formula | Notes |
|---|---|---|
| **Gross sales** | `total + discount − tax` | Includes service charge and delivery fee |
| **Discounts** | `Order.discountAmount` + discounts given after the sale | A later discount counts on the day it was given |
| **Refunds** | `refund − refund × tax ÷ total` | Without tax, on the day the money **went back** |
| **Net sales** | `gross − discounts − refunds` | Without tax and tips |
| **Total revenue** | `net sales + other income` | Other income from Finance |
| **Completed orders** | Count of sales | Without `FREE-` orders |
| **Average order value** | `net sales ÷ completed orders` | Empty when there are no orders |
| **Items per order** | `portions ÷ completed orders` | |
| **Cancellation rate** | `cancelled ÷ placed × 100` | By the time the order was **placed** |
| **Refund rate** | `refunds ÷ (gross − discounts) × 100` | |
| **Taxes, service charges, delivery revenue** | Sum of the order fields | Tax is not income |
| **Tips** | `Payment.tipAmount` | Owed to staff, never part of sales |
| **Money received** | `Payment.amount` of successful payments | With tax, by payment time. Differs from sales when bills are paid later |

**Example, tested**: gross 100,000 − discounts 5,000 − refunds 2,000 = **net sales 93,000**.

---

## 3. Profit

Source: `JournalEntry` lines from the day the books were opened; before that, the same rules applied to orders, stock and expenses. Code: `services/analytics/books.service.ts`.

| Figure | Formula | Notes |
|---|---|---|
| **Cost of goods sold** | Ingredients taken by orders + stock corrections | At the cost **on that day**. Later price changes do not alter it |
| **Gross profit** | `net sales − cost of goods sold` | |
| **Gross profit margin** | `gross profit ÷ net sales × 100` | |
| **Operating expenses** | Approved expenses + wastage + rider pay + cash shortages | By expense date, paid or not |
| **Operating profit** | `gross profit − operating expenses` | |
| **Net profit** | `operating profit + other income − income tax` | |
| **Payroll cost** | Accounts 6050 salaries and 6060 bonuses | Approved entries only |
| **Food cost** | `cost of goods sold ÷ net sales × 100` | Lower is better |
| **Labour cost** | `payroll ÷ net sales × 100` | Lower is better |
| **Prime cost** | `(cost of goods + payroll) ÷ net sales × 100` | Lower is better |

**Example, tested**: 93,000 − 40,000 = **53,000 gross**; − 20,000 = **33,000 operating**; margin **56.99%**.

**Not counted**

1. **Purchases** of stock. They become a cost when the food is used, so nothing is counted twice.
2. **Expenses** that are waiting, rejected or reversed.

**"Estimated" instead of "Recorded"**: net profit is marked as an estimate when at least one of these is true.

1. Stock tracking is **off**.
2. Ingredient cost is known for **less than 99%** of the food sold.
3. No approved **expenses** or no approved **wages** in the period.
4. An expense is still **waiting for approval**.

---

## 4. Agreement between modules

**Profit & Loss > Profit Overview**, table **"Do the figures agree?"**, lists each check with both values and the difference.

1. **Compared**: gross sales, discounts, refunds, ingredient cost, expenses and profit with the **ledger**; ingredients and waste with **inventory**; expenses with **expense records**; bills with **payments**.
2. **Passes** below 0.01 per day-and-channel line, which is rounding only.
3. **Normal differences**, each named on the screen: books opened inside the period, locked months, entries changed after booking, bills paid on another day.
4. **Manual entries and drawer counts** exist only in the ledger and are added before comparing.

---

## 5. Dishes, combos and recipes

Source: `OrderItem`, `OrderStock`, `Recipe`, `Ingredient.averageCost`. Code: `services/analytics/dishes.service.ts`.

| Figure | Formula |
|---|---|
| **Dish net sales** | Line value − its share of the bill's discounts and refunds |
| **Ingredient cost** | What stock recorded for the order; missing portions use today's recipe |
| **Contribution** | `net sales − ingredients − packaging` |
| **Combo saving** | `sum of single prices − combo price` |
| **Combo cost** | Sum of the parts' ingredients and packaging |

1. **Cost labels**: *From stock used*, *Partly estimated*, *Estimated from the recipe*, *Cost not known*. A dish without a cost gets **no** profit figure.
2. **Example, tested**: 700 + 250 + 150 = **1,100**; combo 950; saving **150**; cost 450; contribution **500**.
3. **Limit**: service charge and delivery fee belong to the bill, not to dishes. The sum of all dishes is **food sales**, not gross sales.

### Menu engineering

1. **Popular**: share of portions ≥ `100 ÷ dishes × 70%`.
2. **High earning**: contribution per portion ≥ the average, weighted by portions.

```
                 Low earning        High earning
Popular          Plowhorse          Star
Not popular      Dog                Puzzle
```

3. **Not judged, with the reason**: no known cost, on the menu for less than **14 days** (counted from its first sale if that was earlier than its entry date), not available now, or fewer than **30 portions** in the group.
4. **By category**: the same rules inside each category.
5. The page gives advice only. It never changes a **price** or removes a **dish**.

---

## 6. Simulators

Pure calculations in `lib/analytics/simulator.ts`. They cannot write to menu, recipes, stock or orders.

1. **Planned cost** = `ingredients × (1 + price change) × (1 + recipe change) + packaging + other cost`.
2. **Planned price** = `new price × (1 − discount)`.
3. **Planned sales** = `quantity × (1 + demand change)`, whole portions.
4. **Portions to match** = `today's total contribution ÷ planned contribution`, rounded up.
5. **Ingredient price change** = `amount per portion × (new − old price) × portions`.
6. **Break-even units** = `(fixed costs + target profit) ÷ (price − variable cost)`, rounded up. Several products are weighted by their share of sales.
7. **Impossible inputs** (no margin, loss per sale) get an explanation, not a number.

| Example, tested | Result |
|---|---|
| Price 1,200 → 1,350, cost 550 | Contribution 650 → **800**, margin 54.17% → **59.26%** |
| 100 portions | 65,000 → 80,000, **+15,000** |
| 75 portions at the new price | 60,000, **−5,000** |
| Chicken 700 → 850 per kg, 150 g | 105 → 127.50, **+22.50**, for 1,000 portions **22,500** |
| Fixed 300,000, price 1,000, cost 600 | **750 units**, 750,000 |
| With target profit 100,000 | **1,000 units**, 1,000,000 |

---

## 7. Forecast and kitchen plan

Code: `lib/analytics/forecast.ts`. **No AI service** is used.

1. **Method A**: the same weekday over the last eight weeks, newer weeks counting more, moved by the trend of the last two weeks.
2. **Method B, the yardstick**: the same weekday last week.
3. **Choice**: both are tested on up to **56 past days**. Each test sees only days **before** it. The smaller error wins.
4. **Average miss (MAE)** = `average of |actual − forecast|`.
5. **Typical error (WAPE)** = `sum of |actual − forecast| ÷ sum of actual × 100`.
6. **Range**: covers 80% of the past misses. The page shows how many tests fell inside. It is not a promise.
7. **Needed history**: 21 days for tomorrow, 28 for a week, 56 for a month. Otherwise **no forecast** is shown.
8. **Left out**: days before opening, closed weekdays, and days the owner marks as unusual.
9. **Dish demand** below one portion a day is an average, not a forecast.
10. **Limit**: holidays, weather and events are not known unless the owner marks the days.

**Kitchen plan** = `portions expected × recipe amount × (1 + recipe waste %)`, plus the safety margin.

1. **Usable stock** = `on hand − reserved − safety stock`.
2. **Short** = `needed − usable`. **To order** = `short − already on the way`.
3. **Example, tested**: 100 burgers × 150 g = **15 kg**; 9 kg usable; **6 kg short**.
4. The order button opens a **draft**. Nothing is bought or taken from stock.

---

## 8. Operations

| Figure | Formula | Source |
|---|---|---|
| **Stock value** | `on hand × average cost`, today | `Ingredient` |
| **Food wastage** | Cost of `WASTAGE` movements | `StockMovement` |
| **Stock turnover** | `ingredients used ÷ average stock value` | |
| **Stock difference** | Actual use − use by recipe, marked from **5%** | In the ingredient's own unit |
| **Preparation time** | Kitchen start until ready | `Order` |
| **Ready on time** | Ready within the longest cooking time of its dishes | |
| **Attendance** | `days attended ÷ days planned` | `Attendance`, staff schedule |
| **Late arrival** | More than the 10 minute grace after the shift start | |
| **Overtime** | Hours above a full day of 8 hours | |
| **Labour per hour** | `net sales ÷ hours worked` | |
| **On-time delivery** | Delivered by the promised time | `DeliveryJob` |
| **Fees minus rider pay** | `delivery fees − rider earnings`, without tips | |
| **Table occupancy** | Time with guests ÷ opening time of all tables | `DiningSession` |

1. A **stock difference** has ordinary causes such as portions, waste or counting. It is never called theft.
2. **Overlapping shifts** of one person are counted once. A shift is cut after 16 hours.
3. **Cash on delivery** is a sale once. Handing it in is a transfer, not income.
4. **Wages** show only to people with finance rights; others see "Other running costs".

---

## 9. Customers, loyalty, campaigns, complaints

1. **Known customer**: an order linked to a customer. Guests without a name are counted apart and the **share of known orders** is always shown.
2. **Returning**: ordered before this period. **Repeat rate**: known customers with two or more orders so far.
3. **Retention**: customers of the period before who ordered again in this one.
4. **Days between visits**: several orders on one day are **one visit**.
5. **Groups by first month**: which share of new customers ordered again in each later month.
6. **Spend**: net order value without tax, **before refunds**.
7. **Linked sales of a campaign**: orders that used the campaign's coupon, or came from its message within the time set in Marketing. Each order counts for **one** campaign. It shows a link, not proof of cause.
8. **Return on a campaign** uses the **discount cost** only, because message prices are not known.
9. **Complaints**: a review and the complaint made from it are **one**. Complaints on hold and private notes are not shown.

---

## 10. Health score

`score = Σ(points × weight) ÷ Σ(weights with figures)`. Points run from 0 at the lower limit to 100 at the upper limit.

| Part | Weight | 0 points | 100 points |
|---|---|---|---|
| **Sales** growth | 20 | −30% | +10% |
| **Profitability** | 25 | −5% | 20% |
| **Guest satisfaction** | 15 | 2.5 | 4.6 |
| **Inventory** waste | 15 | 12% | 2% |
| **Team** wage share | 10 | 45% | 25% |
| **Kitchen** on time | 10 | 40% | 90% |
| **Delivery** on time | 5 | 50% | 95% |

1. Weights and limits can be **changed** and must add up to 100.
2. A part that is **not used**, such as delivery, does not count.
3. **Provisional**: a used part has no figures. **No score**: less than half of the weights have figures.
4. **History**: six 30-day blocks, calculated again from the records with today's settings. It starts at the **first sale**, not before.
5. The default limits are **starting points**, not an industry standard. Set your own.

---

## 11. Alerts

1. **"Usual"** is the average of the 28 days before, and needs at least **14 days**. A sales drop is compared with at least three of the **same weekday**.
2. Each unusual day or record is stored **once**. A reviewed alert keeps its review.
3. Default limits, all changeable:

| Alert | Limit |
|---|---|
| **Refunds**, **waste** | 100% above usual, and at least 2% of a usual day's sales |
| **Discounts** | 20% of gross sales |
| **Free dishes** | 5 a day |
| **Cancellations** | 15% of orders |
| **Cash drawer** | 500 difference |
| **Stock difference** | 1,000 by value |
| **Expenses** | 30% above the 30 days before |
| **Sales drop** | 40% below the usual weekday |
| **Duplicates** | Same amount and details |
| **Points corrections** | 1,000 points a day |
| **Rider cash** | 5,000 held for more than a day. Shown only to people who may **settle rider cash** |

---

## 12. Targets

1. **Progress** = `actual ÷ goal × 100`. **Left** = `goal − actual`. Progress is never below 0%, also after a loss.
2. **Example, tested**: 1,450,000 of 2,000,000 = **72.5%**, 550,000 left.
3. **On track**: progress is at least the share of days already gone.
4. **Lower is better** (food cost, waste, preparation time): the goal is a limit. It is reached only when the period ends below it.

---

## 13. Who sees what

1. **Profit and costs** need finance rights; **stock costs** need inventory cost rights; **names of customers** need customer rights.
2. The same check runs in the **menu, page, chart, record list, saved report, file and scheduled report**.
3. A scheduled report is built **with each recipient's own rights** at the time of sending.

---

## 14. Known limits

1. **Before the books are opened**, profit is calculated from records by the same rules.
2. **Combos** use the recipes of their parts; a combo with one part without a recipe has no cost.
3. **Payment fees** of card providers are counted only when entered as an expense.
4. **Urdu text** is correct in CSV and Excel. The built-in PDF font has no Urdu letters; use the browser's print for those reports.
5. **Occupancy** needs opening hours in the restaurant settings.
