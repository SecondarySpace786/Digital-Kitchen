# Analytics Metric Definitions (TableOS Phase 09)

All figures are computed server-side from real PostgreSQL records scoped to `restaurantId`.

| Metric | Formula | Source | Exclusions / Notes |
| --- | --- | --- | --- |
| **Net Sales** | `max(0, grossSales - discounts - refunds)` | `Order` | Excludes `CANCELLED` orders |
| **Gross Profit** | `netSales - COGS` | `Order` + recipe/COGS | Marked `Incomplete Cost Data` when COGS unavailable |
| **Gross Profit Margin** | `(grossProfit / netSales) × 100` | Computed | `null` when `netSales = 0` or COGS missing |
| **Operating Profit** | `grossProfit - operatingExpenses` | Computed + `Expense` | Never double-counts inventory purchases and COGS |
| **Average Order Value (AOV)** | `netSales / orderCount` | `Order` | `0` when no eligible orders |
| **Period Comparison %** | `((current - previous) / |previous|) × 100` | Computed | `null` when `previous = 0` (never returns `Infinity`/`NaN`) |
| **Break-Even Units** | `ceil(monthlyFixedCosts / (price - variableCost))` | User inputs | Returns `valid: false` if contribution ≤ 0 |
| **Menu Engineering** | Kasavana & Smith (`70% × equal share`, weighted avg contribution) | `OrderItem` + cost | Classifies `INSUFFICIENT_DATA` when `< 3` sales or cost missing |
| **Forecast (7-Day)** | 70% weekday avg + 30% overall avg | Daily `Order` history | Requires ≥ 7 days; reports backtest MAE |
| **Business Health Score** | Weighted average of available dimensions (0–100) | Multiple modules | Reweights missing/disabled modules automatically |
| **Repeat Customer Rate** | `(customersWith2PlusVisits / totalCustomers) × 100` | `Customer` | Identified customers only |
