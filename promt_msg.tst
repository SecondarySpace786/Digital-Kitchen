PHASE 09 — ADVANCED BUSINESS INTELLIGENCE,
RESTAURANT ANALYTICS & SMART BUSINESS INSIGHTS

PROJECT — TABLEOS SMART RESTAURANT MANAGEMENT SOFTWARE

Act as a senior full-stack software engineer, business
intelligence architect, data analyst, database specialist,
financial reporting engineer and professional SaaS UI/UX
designer.

I want you to implement Phase 09 of my existing TableOS
restaurant management software.

The objective is to provide restaurant owners with a complete
understanding of their business performance, profitability,
sales trends, operational efficiency, customer behaviour,
inventory usage, financial risks and future demand.

The system should help owners answer practical questions:

- How much money did my restaurant earn?
- What is my actual recorded profit?
- Which dishes generate the highest contribution?
- Which dishes are losing money?
- Where is inventory being wasted?
- Which days and hours are busiest?
- Which operating expenses are increasing?
- How much inventory might be required tomorrow?
- Which marketing campaigns are performing well?
- Which areas of my restaurant need improvement?
- Am I achieving my monthly business targets?

Implement complete working frontend, backend, database
integration, analytics calculations, interactive charts,
reports, real-time synchronization, demo data and testing.

Do not stop after providing an implementation plan or
frontend mockups.

==================================================
01 — PROJECT CONTEXT AND DEVELOPMENT ROADMAP
==================================================

Previous development phases:

Phase 01 — System Audit & Stability
Phase 02 — Smart Inventory & Suppliers
Phase 02.5 — Demo Data & Live Simulation
Phase 03 — Finance & Accounting
Phase 04 — Advanced POS System
Phase 04.5 — AI Marketing Studio
Phase 05 — Staff, HR & Payroll Management
Phase 06 — Advanced Customer Experience
Phase 06.5 — Customer Recognition & Complaints
Phase 07 — Loyalty & Marketing Automation
Phase 08 — Advanced Delivery Management

Current phase:

Phase 09 — Business Intelligence & Advanced Analytics

Future phases:

Phase 10 — Advanced AI Assistant
Phase 11 — PWA & Offline Management
Phase 12 — Multi-Branch Management
Phase 13 — Menu & QR Customization
Phase 14 — SaaS & Super Admin

Implement Phase 09 only.

Preserve compatibility with all previous modules.

Design reusable analytics services that can later support
Phase 10 without implementing the AI Assistant during this
phase.

==================================================
02 — COMPLETE EXISTING SYSTEM AUDIT
==================================================

Before implementing anything, thoroughly inspect the existing
application.

Review:

- Existing Reports & Analytics
- Overview dashboard
- Financial dashboard
- Profit & Loss reports
- Daily Z-Report
- Sales reports
- Order records
- Payment records
- POS transactions
- Inventory reports
- Recipe costing
- Supplier purchases
- Inventory adjustments
- Food wastage
- Expenses
- Cash and banking
- Outstanding payments
- Workforce
- Attendance
- Payroll
- Kitchen Display
- Delivery operations
- Rider settlements
- Customer CRM
- Customer complaints
- Loyalty and Rewards
- Marketing campaigns
- Existing chart components
- Existing export functionality
- Existing date filters
- Prisma database schema
- Real-time synchronization
- Demo and testing workspace
- Backup and restore
- Role-based permissions

Identify which reports and calculations already exist.

Reuse and improve existing services wherever possible.

Avoid creating duplicate reporting systems or multiple
inconsistent calculation engines.

Create an internal metric inventory listing:

- Metric name
- Existing data source
- Calculation formula
- Required database records
- Included and excluded statuses
- Applicable permissions
- Current implementation status
- Data quality limitations

Preserve existing historical business records.

==================================================
03 — STRICT ORIGINAL DESIGN PRESERVATION
==================================================

This is extremely important.

My current working branch contains my original TableOS
software design.

All new functionality must follow my existing design system.

Preserve:

- TableOS logo
- Restaurant branding
- Existing workspace card
- Live workspace indicator
- Existing typography
- Current font family
- Existing color palette
- Orange and golden accents
- Existing dark charcoal buttons
- Existing rounded cards
- Existing input fields
- Existing table layouts
- Existing modal design
- Existing icons
- Existing header and footer
- Existing sidebar architecture
- Existing AI Assistant
- Existing light and dark themes
- Existing animation system

Create professional, clear and visually polished analytics.

Use existing reusable components.

Use Lucide icons.

Avoid excessive colors, unnecessary decorations and
overcrowded dashboards.

Use consistent chart colors across the entire application.

Show positive, negative and neutral performance using
accessible labels and icons alongside colors.

Every dashboard should be understandable to a restaurant
owner without technical knowledge.

==================================================
04 — REPORTS & ANALYTICS NAVIGATION
==================================================

My sidebar has recently been reorganized to reduce
navigation clutter.

Upgrade the existing Reports & Analytics group.

Do not create a separate sidebar link for every report.

Recommended structure:

REPORTS & ANALYTICS

1. Business Overview
2. Sales & Orders
3. Profit & Loss
4. Menu Intelligence
5. Operations
6. Customers & Marketing
7. Custom Reports

Use page-level tabs for related analytics.

BUSINESS OVERVIEW

- Executive Dashboard
- Business Health
- Smart Insights
- Targets
- Forecasting

SALES & ORDERS

- Sales Overview
- Order Analytics
- Payment Analysis
- Peak Hours
- Daily Z-Report
- Sales Comparison

PROFIT & LOSS

- Profit Overview
- Income & Expenses
- Cost Analysis
- Cash Flow
- Break-even Calculator
- Profit Simulator

MENU INTELLIGENCE

- Dish Performance
- Menu Engineering
- Category Performance
- Combo Analysis
- Recipe Profitability
- Price Simulator

OPERATIONS

- Inventory
- Suppliers
- Kitchen
- Staff
- Delivery
- Table Utilization

CUSTOMERS & MARKETING

- Customer Analytics
- Customer Retention
- Loyalty Analytics
- Campaign Performance
- Complaint Analytics

CUSTOM REPORTS

- Report Builder
- Saved Reports
- Scheduled Reports
- Export History

Adapt this structure to the actual existing architecture.

Preserve existing functional routes and bookmarks.

Preserve:

- Original navigation alignment
- Single-open sidebar accordion
- Existing active link styling
- Sidebar search
- Favourites
- Correct breadcrumbs
- Mobile navigation
- URL-based selected tabs

Prevent excessive nested navigation.

==================================================
05 — EXECUTIVE BUSINESS DASHBOARD
==================================================

Create a professional Executive Business Dashboard providing
the most important restaurant information at a glance.

PRIMARY KPI CARDS

- Net Sales
- Recorded Net Profit
- Total Completed Orders
- Average Order Value
- Gross Profit Margin
- Operating Expenses
- Food Cost Percentage
- Customer Return Rate

SECONDARY METRICS

- Gross Sales
- Discounts
- Refunds
- Total Cash Collected
- Outstanding Receivables
- Outstanding Payables
- Inventory Value
- Food Wastage Cost
- Payroll Cost
- Delivery Revenue
- Delivery Operating Costs
- Loyalty Redemption Value
- Customer Satisfaction
- Pending Complaints

For every relevant KPI, display:

- Current value
- Previous period value
- Absolute difference
- Percentage change where meaningful
- Trend direction
- Mini trend chart
- Clear calculation explanation
- View Details action

Organize secondary information into meaningful sections.

Do not display every metric as an oversized card.

Include:

- Revenue and profit trends
- Sales by order channel
- Revenue versus expenses
- Top-performing dishes
- Lowest-contribution dishes
- Peak business hours
- Customer growth
- Operational alerts
- Upcoming financial obligations
- Forecast summary
- Business target progress

Use actual restaurant data.

Provide loading skeletons, Refresh and Last Updated time.

==================================================
06 — CENTRALIZED ANALYTICS CALCULATION ENGINE
==================================================

Implement reusable server-side analytics services.

All reports must use consistent calculation definitions.

Create a shared metric definition system with:

- Metric identifier
- Display name
- Description
- Calculation logic
- Source records
- Date field
- Included business statuses
- Excluded business statuses
- Currency formatting
- Permission requirements
- Data completeness information

Important calculation examples:

Net Sales =
Gross eligible sales
- Applicable discounts
- Applicable returns and refunds

Gross Profit =
Net Sales - Cost of Goods Sold

Gross Profit Margin =
Gross Profit / Net Sales × 100

Operating Profit =
Gross Profit - Operating Expenses

Recorded Net Profit =
Recorded revenue and applicable income
- Recorded costs and applicable expenses
according to existing accounting policy.

Average Order Value =
Eligible net order sales / eligible order count

Food Cost Percentage =
Relevant food cost / relevant food sales × 100

Maintain a clear distinction between:

- Sales
- Cash collected
- Revenue
- Tax collected
- Tips
- Delivery charges
- Customer discounts
- Gross profit
- Operating profit
- Net profit
- Outstanding money
- Cash flow

Never treat every cash receipt as new revenue.

Never count inventory purchases and consumed inventory
cost twice.

Never count payroll costs twice.

Never count COD collections and subsequent rider cash
settlements as separate sales.

Preserve existing restaurant accounting policies.

If required financial information is missing, display
Estimated Profit or Incomplete Cost Data.

Do not claim that an incomplete calculation represents
actual net profit.

Use decimal-safe financial calculations.

Never calculate financial totals using unreliable
floating-point arithmetic.

==================================================
07 — ADVANCED DATE FILTERS AND COMPARISONS
==================================================

Implement reusable date filters across reports.

Support:

- Today
- Yesterday
- Last 7 Days
- Last 14 Days
- Last 30 Days
- This Week
- Last Week
- This Month
- Last Month
- This Quarter
- Last Quarter
- This Year
- Last Year
- Custom Date Range

Comparison options:

- Previous Day
- Previous Week
- Previous Month
- Previous Year
- Same Period Last Year
- Previous Equivalent Period
- Custom Comparison Range

Example:

This Month Sales:
PKR 1,250,000

Previous Month Sales:
PKR 1,000,000

Difference:
PKR 250,000

Growth:
25%

Handle zero previous-period values without invalid
percentages.

Support restaurant-specific timezone and business-day
closing boundaries.

Clearly distinguish incomplete current periods from
completed historical periods.

Preserve selected filters during navigation where practical.

==================================================
08 — ADVANCED SALES ANALYTICS
==================================================

Create comprehensive sales reporting.

Include:

- Hourly sales
- Daily sales
- Weekly sales
- Monthly sales
- Quarterly sales
- Yearly sales

Break down sales by:

- Dine-in
- QR ordering
- POS
- Delivery
- Takeaway
- Other supported order channels

Provide:

- Gross sales
- Net sales
- Completed orders
- Cancelled orders
- Rejected orders
- Refunded orders
- Average order value
- Average items per order
- Discounts
- Taxes
- Service charges
- Tips
- Payment collection
- Outstanding balances

Implement interactive charts.

When a user clicks a chart segment or KPI, show the
underlying authorized transactions using the same filters.

Example:

Clicking December 15 sales should open the matching orders
or transaction details.

Provide search, sorting, filters, pagination and export.

==================================================
09 — PEAK HOURS AND BUSINESS HEATMAP
==================================================

Create an interactive restaurant activity heatmap.

Rows:

- Monday
- Tuesday
- Wednesday
- Thursday
- Friday
- Saturday
- Sunday

Columns:

Hourly restaurant operating periods.

Allow selecting metrics:

- Orders
- Sales
- Customers
- Table occupancy
- Kitchen workload
- Delivery orders
- Service requests

Use color intensity and accessible labels to represent
activity.

Display on hover, focus or selection:

- Day
- Hour
- Order count
- Sales amount
- Average order value
- Selected metric

Automatically identify:

- Busiest day
- Busiest hour
- Slowest operational hour
- Most profitable time period where cost data exists
- Weekend versus weekday performance
- Lunch rush
- Dinner rush

Exclude closed hours from misleading low-performance
comparisons.

Provide practical staffing and preparation suggestions
based on actual historical activity.

==================================================
10 — ADVANCED PROFIT AND LOSS ANALYTICS
==================================================

Upgrade the existing Finance and Profit reports.

Provide:

- Revenue breakdown
- Cost of goods sold
- Gross profit
- Gross profit margin
- Operating expenses
- Payroll expenses
- Utilities
- Rent
- Packaging
- Delivery expenses
- Marketing expenses
- Wastage costs
- Other recorded expenses
- Operating profit
- Recorded net profit
- Net profit margin

Support daily, weekly, monthly and annual reports.

Provide comparison charts:

- Revenue versus expenses
- Gross profit versus net profit
- Food cost trend
- Expense category trend
- Profit margin trend
- Monthly profitability

Show a transparent calculation breakdown.

Allow authorized users to drill down into individual
transactions contributing to a financial figure.

Check for potential duplicated expenses.

Support reconciliation with:

- Finance dashboard
- Payment records
- Existing Profit & Loss reports
- Daily Z-Report
- Inventory consumption
- Payroll
- Rider earnings
- Approved refunds

Historical reports must preserve applicable historical
prices and costs whenever available.

Do not silently recalculate historical profitability using
today's ingredient prices.

==================================================
11 — SMART MENU ENGINEERING
==================================================

This is one of the most important features of Phase 09.

Implement professional restaurant menu engineering.

Analyze dishes using:

- Eligible quantity sold
- Net selling price
- Historical ingredient cost
- Direct variable cost
- Contribution per unit
- Total contribution
- Popularity
- Sales mix percentage
- Order frequency
- Refund frequency
- Customer ratings where available
- Availability duration

Classify eligible dishes into four categories.

STARS

High popularity and high contribution.

Suggested actions:
Maintain quality and availability.

PLOWHORSES

High popularity and low contribution.

Suggested actions:
Review pricing, portions and ingredient costs.

PUZZLES

Low popularity and high contribution.

Suggested actions:
Consider improving menu visibility and suitable promotions.

DOGS

Low popularity and low contribution.

Suggested actions:
Review recipe, demand and continued availability.

Use transparent and configurable popularity and
contribution thresholds.

Support category-specific comparison.

Do not unfairly classify newly added dishes or continuously
unavailable dishes using insufficient data.

Provide an Insufficient Data classification where appropriate.

Create an interactive four-quadrant chart.

X-axis:
Popularity.

Y-axis:
Contribution per item.

Bubble size:
Eligible quantity sold or revenue.

Selecting a dish should open its detailed performance
and costing information.

Never automatically remove dishes or change prices.

==================================================
12 — INDIVIDUAL DISH PERFORMANCE
==================================================

Provide a detailed analytics view for every dish.

Display:

- Dish image
- Dish name
- Menu category
- Current selling price
- Historical average selling price
- Recipe cost
- Packaging cost
- Direct variable costs
- Contribution per item
- Contribution margin
- Total portions sold
- Total revenue
- Total contribution
- Discounts
- Refunds
- Customer rating
- Related complaint rate
- Preparation time
- Sales trend
- Popular variations
- Frequently selected add-ons

Provide comparison with other eligible dishes.

Include:

- Best-selling day
- Best-selling time
- Previous period performance
- Current menu engineering category
- Ingredient cost changes
- Availability history where recorded

Provide authorized actions:

- View Recipe
- View Orders
- Open Price Simulator
- View Related Complaints
- View Inventory Ingredients
- Open Existing Marketing Studio

Do not create duplicate dish records or separate menu
management functionality.

==================================================
13 — COMBO DEAL PROFITABILITY
==================================================

Analyze existing combo deals.

For each combo, calculate where supported:

- Individual item selling value
- Combo selling price
- Nominal customer saving
- Ingredient cost
- Packaging cost
- Applicable direct costs
- Contribution per combo
- Contribution margin
- Total combos sold
- Total revenue
- Total contribution

Example:

Burger individual price: PKR 700
Fries individual price: PKR 250
Drink individual price: PKR 150

Combined individual selling value: PKR 1,100
Combo selling price: PKR 950
Customer saving: PKR 150

Total direct cost: PKR 450
Contribution: PKR 500

Ensure combo quantities, variations and included items
are calculated correctly.

Avoid counting both the combo sale and its component items
as separate customer sales.

Identify low-contribution and negative-contribution combos.

Provide actionable pricing and cost review suggestions.

==================================================
14 — WHAT-IF PROFIT AND PRICE SIMULATOR
==================================================

Implement a professional interactive What-If Simulator.

Allow owners to select:

- Individual dish
- Combo deal
- Menu category
- Multiple selected dishes
- Overall restaurant scenario

Provide editable simulation inputs:

- Selling price
- Ingredient prices
- Recipe quantities
- Packaging cost
- Direct variable cost
- Discount percentage
- Expected sales quantity
- Expected change in demand
- Delivery charges where applicable
- Additional operating expenses

Display Current versus Proposed results.

Example:

Current selling price: PKR 1,200
Proposed selling price: PKR 1,350
Food cost: PKR 550

Current contribution: PKR 650
Proposed contribution: PKR 800

Current margin: 54.17%
Proposed margin: 59.26%

At 100 sales:

Current contribution: PKR 65,000
Proposed contribution: PKR 80,000

Estimated difference: PKR 15,000

Include scenarios:

- Price increase
- Price decrease
- Ingredient cost increase
- Ingredient cost decrease
- Reduced demand
- Increased demand
- Discount campaign
- Recipe modification
- Changed portion size

Provide:

- Instant recalculation
- Percentage difference
- Break-even quantity
- Required sales to maintain previous contribution
- Scenario comparison
- Save Scenario
- Duplicate Scenario
- Export PDF
- Reset Simulation

Simulation must never modify real menu prices, inventory,
financial records or recipe quantities.

Any actual business change must occur through the existing
authorized management workflow.

Clearly label all projected results as estimates.

==================================================
15 — INGREDIENT COST IMPACT ANALYSIS
==================================================

Implement intelligent ingredient cost analysis.

Example:

Chicken purchase price changes from PKR 700 per kg
to PKR 850 per kg.

The system should identify every affected recipe.

Display:

- Ingredient
- Previous unit cost
- Current unit cost
- Percentage increase
- Affected dishes
- Affected combos
- Previous recipe cost
- Updated estimated recipe cost
- Contribution change
- Estimated monthly impact

Example:

Chicken Burger uses 150 grams of chicken.

Previous chicken cost per serving:
PKR 105.

Updated chicken cost per serving:
PKR 127.50.

Additional cost per burger:
PKR 22.50.

At 1,000 burgers:
Estimated additional cost of PKR 22,500.

Handle unit conversions accurately.

Support grams, kilograms, milliliters, liters, pieces and
other existing inventory units.

Respect wastage and recipe yield where recorded.

Provide an option to open the existing price simulator.

Do not automatically change selling prices.

==================================================
16 — BREAK-EVEN CALCULATOR
==================================================

Create a professional Break-even Calculator.

Support:

- Monthly fixed costs
- Rent
- Fixed salaries
- Fixed utilities
- Other fixed expenses
- Average selling price
- Average variable cost
- Weighted contribution margin
- Target profit

Calculate:

- Contribution per unit
- Contribution margin ratio
- Break-even units
- Break-even revenue
- Required daily sales
- Required daily orders
- Revenue required for target profit
- Current progress toward break-even

Example:

Monthly fixed expenses: PKR 300,000
Average selling price: PKR 1,000
Average variable cost: PKR 600

Contribution per eligible unit: PKR 400.

Break-even quantity:
750 units.

Break-even revenue:
PKR 750,000.

For multiple products, use an appropriate weighted sales
mix and explain the assumptions.

Handle zero or negative contribution safely.

Do not display misleading break-even figures when
required cost data is incomplete.

Include interactive charts and scenario comparison.

==================================================
17 — SALES FORECASTING AND FUTURE DEMAND
==================================================

Implement practical historical-data-based forecasting.

No paid AI API should be required.

Use transparent statistical approaches appropriate to the
available data, such as historical averages, moving averages,
weekday patterns and seasonal comparisons.

Forecast:

- Tomorrow's orders
- Tomorrow's revenue
- Next seven days
- Next thirty days where sufficient history exists
- Expected busy hours
- Expected dish demand
- Expected delivery volume
- Expected table demand

Example:

Tomorrow's Estimate

Expected Orders: 145
Expected Revenue: PKR 185,000
Expected Rush: 7 PM to 10 PM
Expected Pizza Demand: 42
Expected Burger Demand: 65

Display:

- Forecast method
- Historical data period
- Prediction range
- Data sufficiency
- Relevant assumptions
- Historical forecast accuracy where measurable

Implement historical backtesting.

Compare forecasts with a simple historical baseline.

Measure forecast errors using appropriate metrics.

Avoid falsely displaying confidence percentages without
a valid estimation method.

Do not provide misleading forecasts for restaurants with
insufficient data.

Handle:

- Restaurant closing days
- Promotions
- Unusual order spikes
- Missing data
- Newly launched dishes
- Historical stockouts
- Exceptional events

Keep actual values and predicted values visually distinct.

==================================================
18 — SMART KITCHEN PREPARATION PLANNER
==================================================

Use eligible demand forecasts and existing recipe mappings
to create preparation recommendations.

Display:

- Expected dish demand
- Required ingredient quantities
- Available ingredient quantities
- Expected ingredient shortage
- Suggested preparation quantities
- Expiring ingredients
- Suggested preparation timing

Example:

Expected burgers tomorrow: 100.

Chicken per burger: 150 grams.

Expected chicken requirement:
15 kg before additional configured yield or wastage.

Available chicken:
9 kg.

Estimated shortage:
6 kg.

Use existing recipe units and inventory balances.

Account for configured safety stock, applicable reserved
inventory and inbound stock where appropriate.

Provide actions:

- View Ingredients
- View Affected Recipes
- Open Purchase Order Draft
- Export Preparation List
- Print Kitchen Preparation Sheet

Do not automatically purchase inventory or deduct stock
from a forecast.

Require authorized human confirmation for operational
changes.

==================================================
19 — INVENTORY AND FOOD WASTAGE ANALYTICS
==================================================

Integrate with existing Inventory Management.

Provide:

- Current inventory valuation
- Ingredient consumption
- Most consumed ingredients
- Slow-moving ingredients
- Stock turnover
- Low stock
- Out-of-stock frequency
- Expiring stock
- Expired stock
- Recorded wastage
- Wastage cost
- Purchase price changes
- Inventory adjustments
- Stock discrepancy
- Estimated days of stock remaining

Compare:

- Theoretical recipe consumption
- Actual recorded consumption
- Stocktaking results

Example:

Expected chicken usage: 25 kg
Actual reconciled usage: 30 kg
Difference: 5 kg

Flag the difference for investigation.

Do not automatically describe discrepancies as theft.

Show possible explanations such as waste, stock adjustments,
incorrect recipe mapping or missing purchase records.

Provide charts and detailed ingredient drill-downs.

==================================================
20 — SUPPLIER PERFORMANCE ANALYTICS
==================================================

Analyze existing supplier and purchase order records.

Display:

- Total purchases
- Purchase frequency
- Average purchase value
- Ingredient price history
- Supplier price comparison
- Outstanding supplier balances
- Payment history
- On-time delivery where tracked
- Missing or rejected items where tracked
- Recorded quality issues

Compare suppliers providing comparable products and units.

Normalize units before comparing prices.

Example:

Supplier A:
Chicken PKR 750 per kg.

Supplier B:
Chicken PKR 720 per kg.

At 100 kg:
Potential purchase difference PKR 3,000.

Include relevant delivery charges and quality conditions
where recorded.

Do not claim guaranteed savings without considering
comparable purchase conditions.

==================================================
21 — CUSTOMER BEHAVIOUR AND RETENTION ANALYTICS
==================================================

Integrate with Customer CRM and verified customer identity.

Provide:

- Total identified customers
- New customers
- Returning customers
- Active customers
- Inactive customers
- Repeat purchase rate
- Average customer spending
- Average order frequency
- Average time between visits
- Historical customer value
- Favourite dishes
- Preferred ordering channels
- Customer retention cohorts
- Customer satisfaction

Implement customer segmentation using existing eligible
customer information.

Provide customer cohort analysis.

Example:

Customers first identified in January.

How many returned in:

- February
- March
- April

Use reliable customer identifiers.

Do not automatically treat anonymous orders as unique
identified customers.

Display the proportion of orders with known customer
identity so owners understand data coverage.

Restrict personal customer information to authorized users.

==================================================
22 — WORKFORCE AND STAFF ANALYTICS
==================================================

Integrate with existing Team & Workforce architecture.

Provide:

- Active staff
- Scheduled staff
- Attendance rate
- Late arrivals
- Missed shifts
- Overtime
- Total working hours
- Payroll cost
- Labour cost percentage
- Sales per labour hour
- Orders handled
- Tables served
- Customer service response time
- Completed staff tasks
- Workload distribution

Where eligible, provide employee-level operational reports.

Use fair comparisons accounting for:

- Shift duration
- Assigned responsibilities
- Working hours
- Order volume
- Restaurant workload

Do not automatically penalize staff or make disciplinary
decisions using incomplete analytics.

Do not assume that sales attributed to an employee are
entirely caused by that employee.

Keep salary and confidential employee information restricted.

==================================================
23 — KITCHEN PERFORMANCE ANALYTICS
==================================================

Integrate with existing Kitchen Display and kitchen stations.

Provide:

- Total kitchen tickets
- Average preparation time
- Median preparation time
- Preparation time by dish
- Preparation time by station
- Delayed orders
- On-time preparation rate
- Ready-to-served waiting time
- Most frequently prepared dishes
- Station workload
- Peak kitchen hours
- Rejected or remade items

Calculate using actual recorded timestamps.

Distinguish:

- Order approval delay
- Kitchen preparation delay
- Waiting for pickup
- Waiting for waiter service
- Delivery dispatch delay

Identify operational bottlenecks.

Example:

Grill & Roast average preparation time:
22 minutes.

Configured expected preparation:
15 minutes.

Difference:
7 minutes.

Provide an appropriate investigation suggestion.

Avoid fabricated preparation durations when timestamps
are unavailable.

==================================================
24 — TABLE AND FLOOR UTILIZATION
==================================================

Integrate with the existing Live Floor Map.

Provide:

- Total tables
- Available capacity
- Occupied tables
- Average occupancy
- Average dining duration
- Table turnover
- Revenue per table
- Revenue per available seat-hour where supported
- Seating zone performance
- Frequent reservation periods
- No-show rate
- Average customer waiting time

Example:

Table T-05

Total visits: 85
Average dining time: 48 minutes
Monthly sales: PKR 125,000

Use historical table session and occupancy records.

Do not derive historical occupancy from current table
status alone.

Display insufficient historical information honestly.

==================================================
25 — DELIVERY PERFORMANCE ANALYTICS
==================================================

Reuse and improve Phase 08 delivery reporting.

Provide:

- Delivery orders
- Delivery sales
- Delivery fee revenue
- Delivery discounts
- Average delivery value
- Average delivery distance
- Average preparation time
- Average assignment time
- Average travel time
- On-time delivery percentage
- Failed deliveries
- Redeliveries
- Delivery cancellations
- Delivery complaints
- Rider earnings
- Packaging costs
- Outstanding COD cash
- Delivery profitability
- Zone performance

Break down results by:

- Rider
- Delivery zone
- Time period
- Payment method
- Order status

Separate restaurant delivery revenue from rider cash
settlement movements.

Include actual recorded costs.

Clearly mark estimates when cost information is incomplete.

Do not expose sensitive rider location history unnecessarily.

==================================================
26 — LOYALTY AND MARKETING ANALYTICS
==================================================

Integrate with Phase 07.

Provide:

- Loyalty members
- Membership growth
- Points issued
- Points redeemed
- Points expired
- Reward redemption rate
- Coupon usage
- Referral conversion
- Stamp card completion
- Campaign audience
- Eligible recipients
- Confirmed message deliveries
- Campaign-associated orders
- Attributed sales
- Promotional cost
- Estimated campaign contribution
- Customer return rate

Provide campaign comparisons.

Verify campaign attribution windows.

Do not automatically claim a promotion caused all
subsequent customer purchases.

Do not calculate unsupported return-on-investment figures
without reliable cost or attribution information.

Keep customer communication preferences and confidential
information protected.

==================================================
27 — COMPLAINT AND CUSTOMER SATISFACTION ANALYTICS
==================================================

Integrate with Phase 06.5.

Provide:

- Total complaints
- Complaint rate per 100 eligible orders
- Most reported dishes
- Recurring complaint categories
- Service channel complaints
- Average first response time
- Average resolution time
- Unresolved complaints
- Critical complaints
- Service recovery cost
- Repeat complaint rate
- Returning customer rate after complaint
- Confirmed satisfaction after resolution

Identify recurring restaurant problems.

Example:

Chicken Burger received 12 complaints during the last month.

- Cold food: 6
- Incorrect customization: 4
- Missing items: 2

Display the eligible order volume and complaint rate
alongside raw complaint counts.

Do not expose private customer complaint details to
unauthorized users.

Do not use complaint analytics to automatically restrict
or penalize customers.

==================================================
28 — SMART LOSS AND ANOMALY DETECTION
==================================================

Implement a configurable rule-based anomaly detection
system.

Identify unusual operational or financial activity.

Examples:

- Unusual refund amounts
- Unusual discount frequency
- Excessive complimentary items
- Unexpected order cancellations
- Large cash drawer discrepancies
- Unusual inventory adjustments
- Unexpected ingredient consumption
- Rapidly increasing expenses
- Sudden sales decline
- Duplicate financial records
- Excessive food wastage
- Unusual loyalty adjustments
- Overdue rider cash settlements

Each alert must include:

- Alert title
- Category
- Severity
- Detected date
- Current value
- Expected or comparison value
- Difference
- Explanation
- Supporting records
- Recommended investigation
- Assigned reviewer
- Review status

Alert statuses:

- New
- Acknowledged
- Under Review
- Explained
- Resolved
- Dismissed

Allow owners to configure thresholds.

Use minimum data requirements.

Avoid excessive duplicate notifications.

An anomaly is a review signal.

Do not automatically accuse employees, customers or riders
of fraud or theft.

Do not automatically suspend accounts or perform financial
adjustments based on these alerts.

==================================================
29 — RESTAURANT BUSINESS HEALTH SCORE
==================================================

Create a transparent and configurable Business Health Score.

Display a score out of 100.

Suggested dimensions:

- Sales performance
- Profitability
- Customer satisfaction
- Inventory efficiency
- Workforce efficiency
- Kitchen performance
- Delivery performance

Example default weights:

Sales Performance: 20%
Profitability: 25%
Customer Satisfaction: 15%
Inventory Efficiency: 15%
Workforce Efficiency: 10%
Kitchen Performance: 10%
Delivery Performance: 5%

Total: 100%

Allow authorized owners to configure relevant thresholds
and weights.

Display:

- Overall score
- Individual dimension scores
- Previous period score
- Score change
- Data coverage
- Explanation of calculation
- Strongest areas
- Areas requiring improvement

If a restaurant does not offer delivery, do not penalize
it for missing delivery performance.

Reweight applicable dimensions transparently.

If insufficient information exists, display a provisional
score or unavailable state.

Do not display a fictional score.

The owner must be able to understand how every score was
calculated.

==================================================
30 — SMART BUSINESS INSIGHTS
==================================================

Create an actionable Smart Insights section.

Use deterministic calculations and historical data.

Example insights:

"Sales decreased by 18% compared with the previous
equivalent week."

"Chicken purchasing cost increased by 12%."

"Four dishes have recorded negative contribution."

"Food wastage increased by PKR 8,500."

"Friday between 7 PM and 9 PM is your busiest period."

"Three suppliers have overdue balances."

"Delivery cancellation rate increased this month."

"Your monthly sales target is 82% complete."

Each insight should include:

- Relevant metric
- Comparison period
- Supporting evidence
- Explanation
- Suggested action
- View Details button

Provide actions such as:

- View Affected Orders
- Review Dish Pricing
- Open Inventory
- Review Expenses
- Open Customer Complaints
- View Delivery Report
- Open Marketing Studio
- Review Workforce Schedule

Do not automatically execute business decisions.

Do not require paid AI services.

Prepare reusable structured insight data for future
Phase 10 integration.

==================================================
31 — BUSINESS TARGET MANAGEMENT
==================================================

Allow owners to create and manage business targets.

Support:

- Daily sales target
- Weekly sales target
- Monthly sales target
- Monthly profit target
- Order count target
- Average order value target
- Customer retention target
- Food cost target
- Maximum wastage target
- Maximum preparation time
- Delivery performance target
- Customer satisfaction target
- Marketing target

Each target should include:

- Target name
- Metric
- Target value
- Higher-is-better or lower-is-better direction
- Start date
- End date
- Current actual value
- Progress percentage
- Remaining amount
- Remaining days
- Status

Example:

Monthly sales target: PKR 2,000,000
Current sales: PKR 1,450,000
Progress: 72.5%
Remaining: PKR 550,000

Calculate the required remaining daily average where
appropriate.

Display statuses:

- On Track
- Behind Target
- At Risk
- Achieved
- Exceeded
- Period Completed

Provide progress indicators and configurable reminders.

==================================================
32 — CUSTOM REPORT BUILDER
==================================================

Create a professional Custom Report Builder.

Allow authorized users to create reports without writing
database queries.

STEP 1 — Select Report Type

- Sales
- Orders
- Payments
- Finance
- Inventory
- Customers
- Workforce
- Kitchen
- Delivery
- Marketing
- Loyalty
- Complaints

STEP 2 — Select Metrics

Display available permitted metrics.

STEP 3 — Select Dimensions

Examples:

- Date
- Category
- Product
- Order channel
- Payment method
- Employee
- Kitchen station
- Delivery zone

STEP 4 — Apply Filters

Examples:

- Date range
- Order status
- Product category
- Payment method
- Minimum amount
- Selected customer segment

STEP 5 — Visualization

- Table
- Line chart
- Bar chart
- Area chart
- Donut chart
- KPI summary
- Heatmap where applicable

STEP 6 — Preview and Save

Provide:

- Report name
- Description
- Save Report
- Duplicate Report
- Edit Report
- Delete Saved Report
- Export PDF
- Export CSV
- Print

Use an allowlisted server-side reporting layer.

Do not accept arbitrary database queries or unrestricted
field names from the browser.

Validate metric and dimension compatibility.

Prevent unauthorized access to sensitive reports.

Preserve saved report definitions across devices.

==================================================
33 — AUTOMATED BUSINESS REPORTS
==================================================

Implement configurable scheduled business summaries.

Available schedules:

- Daily
- Weekly
- Monthly
- Custom supported schedules

Available delivery channels:

- Existing email integration
- Existing WhatsApp integration where supported
- In-app notifications

Example daily summary:

DIGITAL RESTAURANT
DAILY BUSINESS SUMMARY

Date: 31 December

Completed Orders: 156
Net Sales: PKR 185,000
Food Cost: PKR 68,000
Operating Expenses: PKR 32,000
Recorded Operating Profit: PKR 85,000

Low Stock Items: 5
Pending Complaints: 2
Pending Rider Settlements: 3
Customer Rating: 4.7

Tomorrow's Demand Estimate:
145 orders

Allow owners to select:

- Report sections
- Frequency
- Delivery time
- Authorized recipients
- Email address
- Authorized WhatsApp number
- PDF attachment where supported

Use existing SMTP and WhatsApp architecture.

Use persistent scheduling compatible with the actual
Vercel hosting environment.

Implement execution history, failure handling, retry limits,
deduplication and schedule cancellation.

Prevent duplicate scheduled reports.

Recheck recipient authorization before dispatch.

Do not send real external emails or WhatsApp messages
during development or testing.

Use existing demo communication inboxes.

==================================================
34 — PROFESSIONAL EXPORT AND PRINT SYSTEM
==================================================

Support applicable report exports:

- PDF
- CSV
- Excel where practical
- Print

Every relevant exported report should include:

- Restaurant logo
- Restaurant name
- Report title
- Selected date range
- Applied filters
- Generated date and time
- Restaurant timezone
- Currency
- Summary totals
- Relevant table data
- Appropriate charts
- Page numbers
- Report generation information

Prevent:

- Clipped columns
- Overlapping labels
- Incorrect totals
- Broken page breaks
- Empty unnecessary pages
- Missing currency labels
- Unreadable charts

Large reports should use appropriate pagination or
streaming where necessary.

Protect spreadsheet exports against unsafe formula
interpretation.

Respect role-based permissions in exported reports.

Provide a professional print-friendly layout.

==================================================
35 — INTERACTIVE CHARTS AND DATA VISUALIZATION
==================================================

Use existing chart libraries where suitable.

Avoid unnecessary dependencies.

Support professional visualizations:

- Line charts
- Area charts
- Grouped bar charts
- Stacked bar charts
- Donut charts
- Horizontal bar charts
- Heatmaps
- Scatter plots
- Menu engineering quadrant charts
- Target progress charts

Provide:

- Interactive tooltips
- Accessible legends
- Clear axis labels
- Currency formatting
- Selected date ranges
- Responsive chart resizing
- Empty states
- Loading skeletons
- View Details
- Expand Chart
- Relevant data table alternatives

Use animations consistent with my existing TableOS design.

Avoid excessive animation during real-time updates.

Charts must use genuine database information.

==================================================
36 — REAL-TIME ANALYTICS SYNCHRONIZATION
==================================================

Integrate with the existing application-wide real-time
synchronization architecture.

Relevant analytics should update automatically when:

- A new eligible order is completed
- A payment is confirmed
- A refund is processed
- An expense is recorded
- Inventory changes
- Wastage is recorded
- Payroll is updated
- Delivery is completed
- Rider settlement is recorded
- A reward is redeemed
- A complaint is submitted
- A customer review is added
- A promotion is redeemed

Use targeted cache invalidation and efficient updates.

Do not recalculate every historical report after every
unrelated event.

Differentiate live operational metrics from expensive
historical aggregates.

Display Last Updated timestamps where appropriate.

Provide manual Refresh actions on reporting pages.

Avoid excessive polling and redundant database queries.

Preserve reconnect recovery.

Measure actual synchronization latency using independent
sessions.

Do not claim guaranteed millisecond performance without
measured evidence.

==================================================
37 — ANALYTICS PERFORMANCE AND DATABASE OPTIMIZATION
==================================================

Analytics must remain efficient as restaurant data grows.

Inspect existing database indexes and relationships.

Implement suitable:

- Database aggregations
- Efficient grouped queries
- Restaurant-scoped filtering
- Date-range filtering
- Pagination
- Indexed lookup
- Permission-aware caching
- Reusable reporting services
- Incremental aggregates where necessary
- Lazy loading of expensive reports

Avoid loading all historical orders into the browser.

Avoid N+1 database queries.

Avoid duplicate financial calculation services.

Prevent cached data from leaking between restaurants,
users or permission levels.

Ensure analytics queries do not unnecessarily slow down:

- POS
- Order placement
- Kitchen Display
- Customer checkout
- Payment processing
- Live delivery tracking

Measure representative query and dashboard loading times
using isolated test data.

==================================================
38 — ROLE-BASED ANALYTICS ACCESS
==================================================

Integrate with existing roles and permissions.

OWNER

- Complete authorized business analytics
- Financial information
- Targets
- Forecasting
- Custom reports
- Exports
- Automated report configuration

MANAGER

- Authorized operational reporting
- Assigned financial reporting
- Inventory analytics
- Kitchen analytics
- Delivery analytics

ACCOUNTANT

- Authorized financial reports
- Profit and loss
- Cash flow
- Expenses
- Payroll costs
- Financial exports

MARKETING STAFF

- Authorized marketing analytics
- Campaign reporting
- Loyalty performance
- Appropriate customer segments

KITCHEN MANAGER

- Kitchen performance
- Authorized preparation reporting
- Relevant inventory information

HR MANAGER

- Authorized workforce analytics
- Attendance
- Payroll reporting

RIDER, WAITER AND OTHER STAFF

- Only authorized personal or operational information

Use actual existing roles.

Do not automatically grant new permissions.

Enforce authorization on:

- Sidebar navigation
- Page-level tabs
- Reports
- Charts
- API endpoints
- Server actions
- Search results
- Saved reports
- Scheduled reports
- Exports

Protect restaurant-specific business information.

==================================================
39 — CENTRALIZED ANALYTICS SETTINGS
==================================================

Inside the existing centralized Settings architecture,
add or extend Analytics & Reporting Settings.

Include:

- Default reporting date range
- Business day start and end
- Restaurant timezone
- Default comparison period
- Dashboard preferences
- Report preferences
- Target notifications
- Health score configuration
- Anomaly thresholds
- Forecast configuration
- Minimum historical data requirements
- Scheduled business summaries
- Export preferences
- Report access permissions

Settings must be restaurant-specific.

Provide clear explanations.

Changes must affect actual backend calculations and
application behaviour.

Do not introduce non-functional configuration toggles.

==================================================
40 — COMPLETE DEMO DATA AND LIVE SIMULATION
==================================================

This is a mandatory requirement.

Integrate every Phase 09 feature with the existing
Demo & Testing system.

Create realistic connected synthetic historical data.

Where practical, provide at least twelve months of demo
history to support meaningful comparisons.

Suggested demo dataset:

- 10,000 historical orders
- Multiple order channels
- 500 synthetic customers
- 50 menu items
- Multiple combo deals
- Multiple kitchen stations
- Ingredient purchase history
- Supplier price changes
- Monthly operating expenses
- Payroll history
- Staff attendance
- Delivery orders
- Rider settlements
- Loyalty transactions
- Marketing campaigns
- Customer complaints
- Guest reviews
- Refund examples
- Food wastage
- Historical inventory changes

Reuse existing demo records where appropriate.

Generate coherent relationships between:

- Orders
- Payments
- Inventory
- Recipes
- Finance
- Expenses
- Payroll
- Delivery
- Loyalty
- Customer profiles

Provide realistic trends:

- Weekend order growth
- Lunch and dinner rush
- Seasonal sales changes
- Increasing ingredient prices
- Low-performing dishes
- High-performing dishes
- Different profit margins
- Inactive customers
- Recurring complaints
- Increasing wastage
- Unusual discounts
- Cash discrepancies

Do not generate disconnected random statistics that fail
to reconcile with underlying records.

Provide smaller and larger demo dataset options when
necessary for performance.

DEMO SIMULATION ACTIONS

- Simulate Busy Business Day
- Simulate Slow Business Day
- Simulate Sales Growth
- Simulate Sales Decline
- Simulate Ingredient Price Increase
- Simulate Inventory Shortage
- Simulate Food Wastage
- Simulate High Refund Activity
- Simulate Large Expense
- Simulate Marketing Campaign
- Simulate Delivery Delay
- Simulate Customer Complaints
- Simulate Monthly Target Achievement
- Advance Demo Date

Verify analytics update appropriately.

Demo mode must never:

- Modify actual restaurant records
- Send real external messages
- Process real payments
- Issue real refunds
- Modify production inventory
- Modify production financial records
- Consume paid AI services
- Access another restaurant's records

Preserve demo reset and reseeding functionality.

==================================================
41 — BACKUP AND RESTORE INTEGRATION
==================================================

Integrate appropriate new persistent Phase 09 business
records with the existing backup system.

Include:

- Saved report definitions
- Analytics preferences
- Business targets
- Health score configuration
- Anomaly rules
- Reviewed anomaly history
- Saved simulation scenarios
- Forecast configuration
- Scheduled report definitions
- Historical reporting metadata where required

Do not unnecessarily duplicate analytics data that can be
reliably recalculated from original business records.

Preserve original historical accounting records.

Support:

- Complete backup
- Selective backup
- Merge restore
- Complete restore
- Move to this account

After restore, rebuild derived analytics safely.

Do not automatically send previous scheduled reports.

Do not automatically transfer previous owners' private
report recipients or personal preferences.

Respect authorization after restaurant ownership migration.

Maintain compatibility with older backups.

Prevent missing database table errors in the existing
backup registry.

==================================================
42 — TECHNICAL AND DATABASE SAFETY
==================================================

Follow the existing project architecture.

Current technology stack includes:

- Next.js App Router
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- NextAuth
- Tailwind CSS
- Lucide React
- pnpm
- Vercel

Inspect actual installed versions and existing conventions.

Preserve server and client boundaries.

Never import Prisma into browser components.

Avoid:

- Prisma browser bundling errors
- Missing database table errors
- Hydration mismatches
- Next.js prerendering errors
- Circular dependencies
- Unnecessary API requests
- Duplicate financial calculations
- Excessive database usage
- Heavy client-side data processing

My existing Neon PostgreSQL database contains valuable
restaurant records.

Before introducing database changes:

- Inspect existing models.
- Reuse existing information.
- Identify necessary additional models.
- Use additive backward-compatible changes.
- Preserve all existing relationships.
- Preserve all historical financial records.

Provide:

- Required Prisma schema changes
- Exact database schema differences
- Required SQL
- Safe synchronization commands
- Existing data preservation plan
- Rollback instructions
- Post-migration verification

Test using an isolated development database.

Never reset my database.

Never drop existing business tables.

Never delete existing historical records.

Never use prisma migrate reset.

Never use force-reset.

Never use accept-data-loss.

Do not apply changes to my live Neon database without
explicit authorization.

Do not leave undocumented database synchronization
requirements.

==================================================
43 — COMPLETE PRACTICAL TESTING
==================================================

Perform actual functional and integration testing.

SCENARIO 01 — SALES RECONCILIATION

Create eligible synthetic orders totaling PKR 100,000.

Apply PKR 5,000 discounts and PKR 2,000 eligible refunds.

Expected net sales:
PKR 93,000.

Verify that reports, charts and exports agree.

SCENARIO 02 — PROFIT CALCULATION

Net sales:
PKR 93,000.

Cost of goods sold:
PKR 40,000.

Operating expenses:
PKR 20,000.

Expected gross profit:
PKR 53,000.

Expected operating profit:
PKR 33,000.

Verify calculations without duplicated costs.

SCENARIO 03 — BUSINESS COMPARISON

Previous sales:
PKR 100,000.

Current sales:
PKR 125,000.

Expected growth:
25%.

SCENARIO 04 — MENU ENGINEERING

Create dishes with different popularity and contribution.

Verify all four classifications and insufficient-data cases.

SCENARIO 05 — PROFIT SIMULATOR

Increase a dish's selling price.

Verify projected profit changes.

Confirm actual menu prices and financial records remain
unchanged.

SCENARIO 06 — INGREDIENT COST IMPACT

Increase synthetic chicken cost.

Verify all relevant dishes and combos are identified.

SCENARIO 07 — BREAK-EVEN CALCULATION

Validate known mathematical examples.

Test zero and negative contribution cases.

SCENARIO 08 — FORECASTING

Use synthetic historical order data.

Perform historical backtesting.

Compare forecasts against actual held-out test records.

Report measurable forecasting errors.

SCENARIO 09 — INVENTORY DISCREPANCY

Create a controlled difference between theoretical and
actual consumption.

Verify correct investigation alerts.

SCENARIO 10 — BUSINESS TARGET

Create a monthly sales target.

Complete synthetic orders.

Verify progress and remaining calculations.

SCENARIO 11 — ANOMALY DETECTION

Create synthetic unusual refund activity.

Verify threshold handling and alert deduplication.

SCENARIO 12 — DELIVERY ACCOUNTING

Complete a COD delivery and subsequent rider settlement.

Verify the same sale is not counted twice.

SCENARIO 13 — LOYALTY ACCOUNTING

Redeem a reward and complete a discounted order.

Verify the correct financial and inventory impact.

SCENARIO 14 — CUSTOM REPORT BUILDER

Create, save, reopen and export a report.

Verify filters, calculations, permissions and pagination.

SCENARIO 15 — AUTOMATED REPORTS

Simulate a scheduled daily report.

Verify content, recipient permissions, deduplication and
demo inbox delivery.

SCENARIO 16 — RESTAURANT ISOLATION

Create two isolated demo restaurants.

Verify all reports and cached analytics remain isolated.

SCENARIO 17 — REAL-TIME UPDATES

Open independent authorized sessions.

Record an eligible business transaction in one session.

Verify the relevant analytics update in the other session.

Measure actual synchronization latency.

SCENARIO 18 — BACKUP AND RESTORE

Export and restore an isolated demo workspace.

Verify original records, targets, report definitions and
recalculated analytics.

SCENARIO 19 — MOBILE RESPONSIVENESS

Test:

- 320px
- 375px
- 390px
- 430px
- 768px
- 1024px
- 1366px
- 1920px

Verify charts, tables, filters, modal layouts and exports.

SCENARIO 20 — EXISTING SYSTEM REGRESSION

Verify previous modules continue functioning after analytics
integration.

Run available project checks:

- Prisma validation
- TypeScript checking
- ESLint
- Unit tests
- Financial calculation tests
- Analytics integration tests
- Browser tests
- Production build

Use pnpm.

Add automated regression tests for critical analytics
calculations.

Do not claim a test passed unless it was actually executed.

==================================================
44 — FINAL IMPLEMENTATION REPORT
==================================================

Provide a complete final implementation report.

Include:

1. Existing reporting functionality discovered.
2. Existing features improved.
3. New analytics functionality implemented.
4. Metric definitions and calculation formulas.
5. Financial reconciliation results.
6. Dashboard implementation.
7. Menu engineering classifications.
8. Profit simulator calculations.
9. Forecasting methodology.
10. Forecast backtesting results.
11. Business health score calculations.
12. Anomaly detection rules.
13. Target management functionality.
14. Customer analytics integration.
15. Inventory integration.
16. Workforce integration.
17. Delivery integration.
18. Loyalty integration.
19. Complaint integration.
20. Custom report builder.
21. Scheduled report architecture.
22. Real-time synchronization measurements.
23. Dashboard loading performance.
24. Demo data coverage.
25. Backup and restore compatibility.
26. Database schema changes.
27. Required database synchronization.
28. Environment variables required.
29. Files created and modified.
30. Dependencies added.
31. Automated test results.
32. Browser testing results.
33. Production build results.
34. Remaining limitations.
35. Manual testing instructions.

Create a permanent implementation document:

docs/PHASE_09_IMPLEMENTATION.md

Create a separate analytics definition document:

docs/ANALYTICS_METRICS.md

Document every important business metric, formula, data
source, exclusions and limitations.

For every major requirement, identify:

- Already working
- Improved
- Implemented and verified
- Implemented but unverified
- Partially completed
- Blocked
- Not tested

Provide screenshots where available of:

- Executive dashboard
- Business health score
- Sales analytics
- Profit and loss
- Menu engineering
- Profit simulator
- Peak hours heatmap
- Sales forecasting
- Inventory analytics
- Customer analytics
- Delivery analytics
- Custom report builder
- Mobile layouts

==================================================
FINAL IMPORTANT INSTRUCTIONS
==================================================

Implement Phase 09 completely within my existing TableOS
software.

Preserve my original design.

Preserve existing reporting functionality.

Preserve all existing financial records.

Preserve existing operational business logic.

Preserve customer privacy.

Preserve restaurant data isolation.

Preserve existing sidebar organization.

Preserve role-based permissions.

Preserve existing real-time synchronization.

Preserve demo and backup functionality.

Do not introduce unnecessary sidebar links.

Do not create fake production analytics.

Do not fabricate financial figures or forecasts.

Do not silently change existing accounting policies.

Do not automatically execute business recommendations.

Do not introduce mandatory paid AI services.

Do not send real external messages.

Do not execute actual financial transactions.

Do not modify my live Neon database without authorization.

Do not commit, push or deploy without my instruction.

Do not begin Phase 10.

Divide the implementation into manageable internal stages.

Maintain a requirements checklist and complete each stage.

If a dependency prevents one feature from being verified,
continue completing all other independent work.

Do not stop after creating charts or frontend components.

Implement actual data aggregation, financial calculations,
business intelligence services, forecasting, interactive
reports, demo simulations and practical testing.

The final system should allow a restaurant owner to
understand business performance, identify operational
problems, investigate financial discrepancies and make
informed business decisions using reliable restaurant data.