PHASE 07 — ADVANCED LOYALTY & MARKETING AUTOMATION

PROJECT — TABLEOS SMART RESTAURANT MANAGEMENT SOFTWARE

Act as a senior full-stack software engineer, SaaS architect,
restaurant technology specialist, database architect and
professional UI/UX designer.

I want you to implement Phase 07 of my existing TableOS
restaurant management software.

The objective is to build a complete customer loyalty,
membership, rewards, customer retention and marketing
automation ecosystem.

This system should help restaurant owners increase repeat
visits, reward loyal customers, create personalized promotions,
manage marketing campaigns and measure campaign performance.

Implement complete working functionality with frontend,
backend, database integration, real-time synchronization,
permissions, demo data, backup support and practical testing.

Do not stop after creating a plan or frontend mockups.

==================================================
00 — IMPORTANT PARALLEL DEVELOPMENT NOTICE
==================================================

Claude is currently auditing and improving Phase 06 and
Phase 06.5 in this project.

You are responsible for Phase 07.

Preserve Claude's existing and ongoing changes.

Begin with an implementation audit and independent Phase 07
components, services, calculation logic and tests.

Take particular care with shared files:

- prisma/schema.prisma
- Customer CRM
- Customer authentication
- Customer recognition
- Orders
- Payments
- Finance
- Inventory
- Existing loyalty functionality
- Marketing Studio
- Sidebar
- Settings
- Notifications
- Backup registry
- Demo workspace
- package.json
- pnpm-lock.yaml

Inspect the latest contents before editing.

Avoid replacing entire shared files.

Use targeted changes.

If Claude is actively modifying the same file, defer the
overlapping integration work and document it clearly.

Do not overwrite another agent's changes.

Do not run simultaneous database synchronization or conflicting
build processes in the shared workspace.

Do not execute Git reset, restore, clean or stash.

Do not commit, push or deploy.

Do not modify the live Neon database.

Maintain a list of pending cross-phase integrations.

Complete all independent work that can be safely performed.

==================================================
01 — PROJECT CONTEXT
==================================================

Existing development roadmap:

Phase 01 — System Audit & Stability
Phase 02 — Smart Inventory & Suppliers
Phase 02.5 — Demo Data & Live Simulation
Phase 03 — Finance & Accounting
Phase 04 — Advanced POS System
Phase 04.5 — AI Marketing Studio
Phase 05 — Staff, HR & Payroll Management
Phase 06 — Advanced Customer Experience
Phase 06.5 — Customer Recognition & Complaints

Current phase:

Phase 07 — Loyalty & Marketing Automation

Future phases:

Phase 08 — Advanced Delivery Management
Phase 09 — Business Intelligence & Analytics
Phase 10 — Advanced AI Assistant
Phase 11 — PWA & Offline Management
Phase 12 — Multi-Branch Management
Phase 13 — Menu & QR Customization
Phase 14 — SaaS & Super Admin

Implement Phase 07 only.

Do not independently change this development roadmap.

==================================================
02 — COMPLETE EXISTING SYSTEM AUDIT
==================================================

First inspect the complete existing application.

Review:

- Existing customer loyalty points
- Existing reward redemption
- Existing review rewards
- Customer Rewards tab
- Customer profiles
- Customer authentication
- Customer verification
- Customer recognition
- Existing CRM
- POS
- Orders
- Payments
- Split bills
- Finance
- Inventory
- Existing marketing campaigns
- AI Marketing Studio
- Gemini caption generation
- Marketing Brand Kit
- Email SMTP integration
- WhatsApp integration
- Notifications
- Existing discounts
- Complaint service recovery
- Demo workspace
- Backup and restore
- Prisma schema
- Existing APIs
- Existing permissions

Identify existing features and upgrade them.

Do not create a second independent loyalty system.

Preserve existing customer balances, earned points,
redemption history and active promotions.

Create an internal checklist of existing, incomplete and
missing functionality.

==================================================
03 — STRICT DESIGN PRESERVATION
==================================================

My working branch contains my original TableOS design.

All new components must follow my existing software
design system.

Preserve:

- TableOS logo
- Original restaurant branding
- Restaurant workspace card
- Existing color palette
- Existing font family
- Existing typography
- Orange and golden accents
- Dark charcoal buttons
- Rounded cards
- Existing forms
- Existing tables
- Existing modals
- Existing icons
- Header and footer
- Light and dark themes
- Existing animations
- Existing sidebar architecture
- Existing customer-facing design

Use existing reusable components.

Use Lucide icons.

Do not introduce an unrelated design system.

Improve visual hierarchy, alignment, responsiveness,
readability and usability where appropriate.

The loyalty dashboard and customer rewards experience
should feel professional, modern and premium.

==================================================
04 — SIDEBAR AND NAVIGATION STRUCTURE
==================================================

I recently reorganized the sidebar to reduce navigation
clutter.

Do not add separate sidebar links for every new feature.

Use existing navigation groups.

CUSTOMERS & CRM

- Customers
- Guest Reviews
- Complaints
- Loyalty & Rewards

MARKETING

- Marketing Studio
- Campaigns
- Brand Kit

Organize Loyalty & Rewards using page-level tabs.

Suggested tabs:

1. Overview
2. Members
3. Membership Levels
4. Points History
5. Reward Store
6. Coupons
7. Stamp Cards
8. Referrals

Organize the existing Campaigns page using tabs.

1. Overview
2. All Campaigns
3. Automations
4. Customer Segments
5. Message Templates
6. Scheduled Messages
7. Analytics

Use responsive tab navigation.

On smaller screens, use appropriate horizontal scrolling
or an accessible overflow menu.

Place configuration inside existing centralized Settings.

Preserve:

- Single-open accordion behaviour
- Original link alignment
- Original active indicator
- Existing sidebar search
- Existing favourites
- Breadcrumbs
- Role-based visibility
- Existing mobile navigation

==================================================
05 — LOYALTY OVERVIEW DASHBOARD
==================================================

Create a professional Loyalty & Rewards dashboard.

Include dynamically calculated KPI cards:

- Total Loyalty Members
- Active Members
- New Members
- Returning Customers
- Total Points Issued
- Total Points Redeemed
- Available Customer Points
- Expired Points
- Pending Points
- Rewards Redeemed
- Active Coupons
- Referral Conversions
- Estimated Outstanding Reward Value
- Repeat Customer Rate

Include visualizations:

- Points earned versus redeemed
- Membership distribution
- Monthly member growth
- Reward redemption trends
- Returning customer trends
- Most redeemed rewards
- Top performing promotions
- Membership upgrades

Include:

- Recently joined members
- Recent reward transactions
- Upcoming customer birthdays
- Upcoming point expirations
- Pending reward approvals
- Inactive customer summary

Provide filters:

- Today
- Yesterday
- Last 7 Days
- Last 30 Days
- This Month
- Last Month
- This Year
- Custom Range

Use actual restaurant records.

Never display fabricated statistics.

==================================================
06 — ADVANCED LOYALTY POINTS ENGINE
==================================================

Implement a centralized server-side loyalty engine.

Allow each restaurant owner to configure their earning
and redemption rules.

Example earning rule:

Every PKR 100 of eligible spending earns 1 point.

Example:

Eligible order amount: PKR 2,500
Points earned: 25

These values must be configurable.

Support earning methods:

- Eligible completed purchases
- First eligible order
- Verified membership registration
- Approved referral
- Eligible customer review
- Birthday bonus
- Special campaigns
- Promotional multiplier
- Authorized manual adjustment

Preserve existing legitimate review rewards.

Review rewards must follow the same rules regardless of
whether the review is positive or negative.

Support configuration for:

- Minimum order amount
- Points per eligible spending amount
- Maximum points per order
- Maximum points per day
- Maximum points per customer
- Included order channels
- Eligible menu categories
- Excluded dishes
- Discounted item eligibility
- Tax inclusion or exclusion
- Service charge inclusion or exclusion
- Delivery fee inclusion or exclusion
- Points expiration
- Redemption limits
- Minimum redemption amount

Exclude tips by default.

Define and document the order lifecycle event that makes
points eligible.

Award points only after the applicable payment and order
completion conditions are satisfied.

Do not award points repeatedly during status updates.

Use decimal-safe calculations.

Prevent duplicate earning from:

- Double submissions
- Payment retries
- Multiple devices
- Browser refresh
- Duplicate webhooks
- Repeated order status changes
- Replayed synchronization events

==================================================
07 — LOYALTY TRANSACTION LEDGER
==================================================

Implement a reliable points transaction history.

Use existing suitable database structures where available.

Support transaction types:

- Earned
- Redeemed
- Reserved
- Released
- Expired
- Refunded
- Reversed
- Referral Bonus
- Birthday Bonus
- Campaign Bonus
- Manual Adjustment
- Opening Balance

Every applicable transaction should include:

- Restaurant ID
- Customer ID
- Transaction reference
- Transaction type
- Points amount
- Previous balance
- Resulting balance
- Related order
- Related payment
- Related reward
- Related campaign
- Related refund
- Reason
- Created timestamp
- Responsible staff member where appropriate
- Expiration information
- Idempotency reference

Preserve historical transactions.

Use corrective ledger entries instead of silently editing
historical balances.

Use atomic transactions and concurrency safeguards.

Prevent accidental negative balances.

Define a clear policy for refunds when previously earned
points have already been spent.

Existing customer balances must be migrated accurately
without granting the same points again.

Provide reconciliation tools to compare stored balances
against the ledger.

==================================================
08 — MEMBERSHIP LEVELS
==================================================

Implement configurable customer membership tiers.

Provide example default tiers:

- Bronze
- Silver
- Gold
- Platinum
- VIP

Allow the restaurant owner to customize:

- Membership name
- Icon
- Accent color
- Minimum eligible spending
- Minimum completed orders
- Minimum earned points
- Qualification period
- Membership validity
- Points multiplier
- Discount percentage
- Birthday benefit
- Exclusive rewards
- Free delivery benefit
- Upgrade conditions
- Downgrade conditions
- Grace period

Example membership configuration:

Bronze
Starting membership
Standard points

Silver
PKR 10,000 eligible spending
1.25x points

Gold
PKR 25,000 eligible spending
1.5x points

Platinum
PKR 50,000 eligible spending
2x points

VIP
PKR 100,000 eligible spending
Exclusive restaurant benefits

These are example configurations.

Do not automatically activate discounts or costly benefits
for existing restaurants without owner configuration.

Automatically calculate eligible membership upgrades.

Maintain membership history.

Display progress toward the next membership level.

Example:

Gold Membership

PKR 18,500 of PKR 25,000

PKR 6,500 remaining to unlock the next configured tier.

Ensure qualification progress uses consistent thresholds.

Handle refunds and cancelled orders according to a
documented membership policy.

==================================================
09 — DIGITAL MEMBERSHIP CARD
==================================================

Create a premium digital membership card inside the
customer Rewards experience.

Display:

- Restaurant logo
- Restaurant name
- Customer display name
- Unique membership ID
- Membership tier
- Available points
- Available rewards
- Membership start date
- Membership expiry where applicable
- Progress toward the next membership
- Personal membership QR code

Example:

Digital Restaurant
Gold Member
MEM-000125
Available Points: 850

Design a visually polished membership card that follows
the existing restaurant branding.

Provide:

- Show Membership Card
- Expand Card
- Display QR
- View Benefits
- View Points History
- Download Membership Card where appropriate

Ensure membership QR scanning works through authorized
staff interfaces and POS.

The QR must use an opaque secure reference.

Do not embed:

- Customer password
- OTP
- Email address
- Phone number
- Internal complaint information
- Private customer information
- Authentication secrets

A persistent membership QR should identify a customer
record for authorized staff lookup.

It must not independently authorize access to private
history or high-value reward redemption.

Require appropriate verification for sensitive actions.

==================================================
10 — CUSTOMER MEMBERS MANAGEMENT
==================================================

Create a Members management page inside Loyalty & Rewards.

Display:

- Customer name
- Membership ID
- Membership level
- Available points
- Lifetime earned points
- Lifetime redeemed points
- Total eligible spending
- Completed orders
- Last visit
- Membership status
- Joining date

Provide:

- Search
- Tier filter
- Status filter
- Available points filter
- Date filter
- Sorting
- Pagination
- Export CSV
- Refresh

Authorized actions:

- View member profile
- View membership card
- View transaction history
- Adjust points
- Assign membership level
- Issue reward
- Issue coupon
- Suspend membership benefits where authorized
- Reactivate membership

Require appropriate approval and audit records for
sensitive manual changes.

Do not expose customer information to unauthorized staff.

==================================================
11 — REWARD STORE
==================================================

Create a configurable Reward Store.

Customers should be able to redeem eligible points for
available restaurant rewards.

Support reward types:

- Free dish
- Free drink
- Free dessert
- Percentage discount
- Fixed amount discount
- Free delivery
- Free upgrade
- Complimentary add-on
- Exclusive combo
- Custom reward

Example reward catalog:

100 points — Free soft drink
250 points — Free fries
500 points — Free burger
750 points — Free dessert combo
1000 points — PKR 500 discount

Restaurant owners must control all reward values.

Reward configuration:

- Reward name
- Description
- Image
- Required points
- Reward type
- Related dish
- Related variation
- Related category
- Eligible memberships
- Minimum order
- Start date
- End date
- Quantity limit
- Per-customer usage limit
- Available order channels
- Active status

Integrate with actual menu and inventory availability.

Do not allow customers to redeem unavailable dishes.

Show customers:

- Available rewards
- Locked rewards
- Points remaining
- Expiring rewards
- Redeemed rewards
- Redemption history

Use safe points reservation during checkout.

Release reservations when checkout is cancelled or expires.

Prevent duplicate or concurrent redemption.

==================================================
12 — DIGITAL STAMP CARDS
==================================================

Implement restaurant-configurable digital stamp cards.

Example:

Buy 5 Burgers, Get 1 Free.

The customer should see a visual progress card showing
completed and remaining stamps.

Support:

- Specific dish purchases
- Category purchases
- Eligible order count
- Eligible restaurant visits
- Minimum order value

Configuration:

- Stamp card title
- Description
- Target stamps
- Eligible products
- Required quantity
- Start date
- End date
- Reward
- Usage limit
- Repeatable card
- Eligible customer tiers

Automatically issue stamps after qualifying transactions.

Handle refunds and cancelled orders.

Prevent issuing duplicate stamps.

Ensure completed stamp cards produce the correct reward
exactly once.

Provide attractive progress animations and a reward
completion experience.

==================================================
13 — DIGITAL COUPONS AND PROMOTIONAL VOUCHERS
==================================================

Create a complete promotional coupon management system.

Support:

- Percentage discount
- Fixed amount discount
- Buy One Get One
- Buy X Get Y
- Free delivery
- Free dish
- Free add-on
- First-order discount
- Membership-exclusive discount
- Birthday coupon
- Referral coupon
- Customer-specific voucher

Coupon configuration:

- Coupon name
- Coupon code
- Automatic generated code
- Description
- Discount type
- Discount amount
- Minimum eligible order
- Maximum discount cap
- Eligible dishes
- Eligible categories
- Excluded products
- Eligible membership levels
- Eligible order channels
- Start date
- Expiry date
- Available days
- Available time
- Total usage limit
- Per-customer usage limit
- Customer-specific eligibility
- Combinable discount rules
- Active status

Example:

WELCOME20
20% discount
Minimum order PKR 1,000
Maximum discount PKR 500
First eligible order only

Validate all coupons on the server.

Display meaningful errors:

- Invalid coupon
- Coupon expired
- Minimum spending not reached
- Usage limit reached
- Customer not eligible
- Product not eligible
- Coupon already used
- Coupon cannot be combined
- Coupon not available at this time

Integrate coupon application with:

- Customer checkout
- POS
- Delivery orders
- Takeaway orders
- Digital receipts
- Finance
- Existing service recovery

Distinguish promotional coupons from purchased gift cards
or stored-value financial products.

Do not introduce a separate stored-value payment system.

==================================================
14 — DISCOUNT AND REWARD CALCULATION ENGINE
==================================================

Implement one consistent calculation service for eligible
loyalty discounts, promotional coupons and rewards.

Inspect existing financial calculations first.

Support configuration for:

- Loyalty redemption
- Membership discounts
- Promotional coupons
- Existing restaurant discounts
- Happy hours
- Existing service recovery compensation

Define clear precedence and compatibility rules.

Prevent unintended discount stacking.

Provide an owner-configurable maximum combined discount
where permitted by existing business rules.

Example:

Order subtotal: PKR 2,000
Coupon discount: PKR 200
Loyalty redemption: PKR 100
Remaining eligible subtotal: PKR 1,700

Apply existing tax and service charge rules correctly.

Never change existing configured tax policy silently.

Ensure POS, customer checkout, receipts and Finance show
consistent totals.

Test rounding, partial refunds, split payments and
simultaneous redemption.

==================================================
15 — BIRTHDAY AND ANNIVERSARY AUTOMATION
==================================================

Implement optional customer birthday and anniversary
preferences.

Allow customers to voluntarily provide relevant dates.

Collect only necessary information.

Support owner-defined automated rewards.

Examples:

- Free birthday dessert
- Birthday bonus points
- Birthday percentage discount
- Anniversary meal offer
- Membership anniversary reward

Allow configuration:

- Reward type
- Reward value
- Eligible tiers
- Days before occasion
- Validity period
- Delivery method
- Message template
- Campaign status

Prevent duplicate birthday rewards during the same
qualifying period.

Handle date and timezone boundaries correctly.

Handle leap-day birthdays according to documented
restaurant configuration.

Respect customer marketing preferences.

Do not send messages to customers who have not authorized
the relevant marketing channel.

==================================================
16 — CUSTOMER REFERRAL SYSTEM
==================================================

Create a customer referral program.

Each eligible member receives a unique referral code.

Example:

BASHIR-7K92

Provide:

- Referral code
- Referral link
- Copy action
- Share action
- Referral history
- Successful referrals
- Pending referrals
- Earned referral rewards

Reward configuration:

- Referrer reward
- New customer reward
- Minimum qualifying purchase
- Maximum rewards per period
- Eligibility conditions
- Reward expiry
- Program activation

Example:

New customer receives 10% discount.

Referrer receives 100 points after the referred
customer completes an eligible first purchase.

Prevent:

- Self-referrals
- Duplicate referral rewards
- Repeated reward issuance
- Cancelled-order referral rewards
- Invalid referral references

Handle refunds and eligibility reversals consistently.

Do not automatically reward account creation alone unless
explicitly configured by the owner.

Provide referral performance reporting.

==================================================
17 — SMART CUSTOMER SEGMENTATION
==================================================

Implement automatic customer segmentation using existing
restaurant-specific customer records.

Provide segments such as:

- New Customers
- First-Time Customers
- Returning Customers
- Regular Customers
- High-Spending Customers
- VIP Customers
- Inactive Customers
- Customers with Expiring Points
- Customers Near Membership Upgrade
- Birthday Customers
- Customers with Available Rewards
- Delivery Customers
- Dine-In Customers
- Takeaway Customers

Allow owner-defined segments using filters.

Supported filter examples:

- Number of completed orders
- Last visit
- Total eligible spending
- Average order value
- Membership tier
- Available points
- Favourite dishes
- Preferred ordering channel
- Customer language
- Marketing consent

Example segment:

Customers who completed at least five orders,
spent more than PKR 10,000 and have not returned
during the last 30 days.

Display:

- Matching customer count
- Eligible marketing recipients
- Customers excluded due to preferences
- Segment conditions
- Last evaluation time

Allow saving and editing segments.

Exclude sensitive complaint information, confidential
internal notes and allergy data from promotional targeting.

==================================================
18 — WIN-BACK MARKETING AUTOMATION
==================================================

Implement configurable customer retention workflows.

Detect eligible customers who have not completed an order
for a configured period.

Example:

After 15 days:
Friendly reminder.

After 30 days:
Personalized promotional offer.

After 60 days:
Owner-configured return incentive.

Allow restaurants to configure:

- Inactivity threshold
- Eligible customer segment
- Reward
- Message template
- Communication channel
- Sending time
- Campaign duration
- Frequency limits

Stop the current inactivity sequence when a customer
completes a qualifying new order.

Prevent repeated unnecessary messages.

Respect customer opt-outs even when a campaign has already
been scheduled.

Use appropriate customer marketing consent.

Do not contact customers through unsupported channels.

==================================================
19 — HAPPY HOURS AND TIME-BASED OFFERS
==================================================

Implement configurable time-based promotional campaigns.

Examples:

Lunch Deal
Monday to Friday
12 PM to 3 PM
15% discount on selected dishes.

Weekend Family Deal
Saturday and Sunday
6 PM to 10 PM
Free dessert with eligible family combos.

Configuration:

- Campaign name
- Eligible dishes
- Eligible categories
- Discount or reward type
- Start date
- End date
- Selected weekdays
- Start time
- End time
- Eligible order channels
- Maximum redemptions
- Membership restrictions

Support overnight promotions.

Respect restaurant timezone.

Automatically show applicable offers on eligible:

- Customer menu
- Customer cart
- POS
- Checkout
- Marketing campaigns

Revalidate eligibility on the server before order submission.

Handle overlapping campaign rules consistently.

==================================================
20 — PERSONALIZED CUSTOMER OFFERS
==================================================

Generate rule-based personalized offer recommendations
using appropriate customer purchase history.

Examples:

- Frequently ordered dishes
- Favourite categories
- Existing available rewards
- Recently expired promotional interests
- Customer membership benefits
- Previous purchase patterns

Example:

A customer frequently orders pizza.

The system may suggest an eligible pizza and drink combo.

Do not require a paid AI API.

Avoid using confidential staff notes, complaints or
sensitive customer information for promotional profiling.

Allow customers to disable personalization.

Allow owners to enable or disable personalized offers.

==================================================
21 — PROFESSIONAL MARKETING CAMPAIGN BUILDER
==================================================

Inspect the existing Marketing Studio and Campaigns pages.

Upgrade and reuse the existing implementation.

Create a professional multi-step campaign builder.

STEP 1 — Campaign Information

- Campaign name
- Campaign type
- Internal description
- Campaign objective

STEP 2 — Audience

- All eligible opted-in customers
- Selected customer segment
- Selected membership level
- Selected authorized customers

Display estimated eligible recipient count.

STEP 3 — Content

- Email
- WhatsApp
- Existing in-app notifications
- Subject
- Message
- Call-to-action
- Coupon
- Existing Marketing Studio design
- Existing promotional image

STEP 4 — Scheduling

- Save as draft
- Schedule campaign
- Selected date and time
- Restaurant timezone
- Recurring schedule where supported

STEP 5 — Review and Approval

- Campaign summary
- Audience count
- Excluded recipients
- Selected reward
- Message preview
- Mobile preview
- Schedule
- Approval action

Campaign statuses:

- Draft
- Pending Approval
- Scheduled
- Processing
- Paused
- Completed
- Cancelled
- Failed

Only authorized users may approve or activate campaigns.

Do not send real promotional campaigns during development
or testing.

==================================================
22 — MARKETING AUTOMATION RULE BUILDER
==================================================

Create an understandable automation builder.

Use the following structure:

WHEN → IF → THEN

SUPPORTED TRIGGERS

- Customer joins loyalty program
- First qualifying order completed
- Eligible order completed
- Customer reaches spending threshold
- Membership upgraded
- Birthday approaching
- Anniversary approaching
- Points approaching expiry
- Customer inactive for selected days
- Stamp card completed
- Referral successfully completed

SUPPORTED CONDITIONS

- Membership tier
- Customer segment
- Minimum spending
- Completed order count
- Customer language
- Selected order type
- Marketing permission
- Previous campaign frequency

SUPPORTED ACTIONS

- Award bonus points
- Issue eligible coupon
- Unlock reward
- Send authorized email
- Queue authorized WhatsApp message
- Create in-app notification
- Notify restaurant management

Example automation:

WHEN a customer completes their fifth eligible order

IF the customer has not received this reward before

THEN issue a free dessert coupon.

Provide:

- Enable or disable automation
- Test using demo data
- Preview eligible customers
- Execution history
- Last successful run
- Failed execution information
- Pause and resume

Prevent duplicate executions and recursive automation loops.

==================================================
23 — WHATSAPP MARKETING INTEGRATION
==================================================

Inspect the existing WhatsApp integration.

Reuse the existing provider and server-side configuration.

Support:

- Approved marketing templates where applicable
- Personalized template variables
- Birthday messages
- Reward reminders
- Coupon notifications
- Authorized win-back campaigns
- Campaign delivery history
- Available provider delivery statuses

Respect existing provider capabilities and template
requirements.

Use approved recipient marketing permissions.

Do not treat an order confirmation or transactional message
permission as automatic promotional consent.

Support unsubscribe or opt-out processing.

Prevent duplicate promotional messages.

Handle:

- Missing configuration
- Invalid recipient
- Failed delivery
- Provider errors
- Unsupported templates
- Rate limits

Never expose access tokens through client components.

Do not send real WhatsApp messages during implementation
or automated testing.

==================================================
24 — EMAIL MARKETING INTEGRATION
==================================================

Inspect the existing Gmail SMTP email service.

Preserve the existing payment receipt workflow.

Implement professional responsive marketing email templates.

Support:

- Welcome email
- Membership confirmation
- Birthday offer
- Membership upgrade
- Reward unlocked
- Points expiry reminder
- Promotional coupon
- Customer return offer
- Special restaurant campaign

Each applicable marketing email should include:

- Restaurant branding
- Restaurant logo
- Customer display name
- Offer details
- Clear conditions
- Promotion expiry
- Call-to-action
- Restaurant contact information
- Unsubscribe action
- Marketing preferences link

Use responsive HTML email layouts.

Include plain-text fallback.

Support dark mode readability.

Respect SMTP sending limits and configured provider
capabilities.

Use controlled batches, retry handling and duplicate
prevention.

Preserve transactional receipt sending independently
from promotional campaigns.

Do not claim delivery success merely because a message
was queued.

Do not send real emails during development testing.

==================================================
25 — MARKETING STUDIO AND GEMINI INTEGRATION
==================================================

Integrate existing Marketing Studio functionality.

Allow authorized users to:

- Select a saved promotional design
- Attach an existing poster to a campaign
- Use an existing campaign template
- Generate optional captions with Gemini
- Edit generated captions
- Select English, Urdu or Roman Urdu
- Insert eligible coupon details
- Preview campaign content

Preserve the existing Gemini-only configuration.

Do not reintroduce OpenAI.

Do not require paid image generation.

Gemini caption generation must remain independent of
image generation.

All campaign creation and loyalty functionality must remain
usable without AI availability.

Provide editable local message templates.

Avoid sending private customer information to external
AI providers.

==================================================
26 — PROFESSIONAL MESSAGE TEMPLATE EDITOR
==================================================

Create a reusable message template manager.

Support dynamic placeholders:

{{customer_name}}
{{restaurant_name}}
{{membership_level}}
{{available_points}}
{{reward_name}}
{{coupon_code}}
{{discount_value}}
{{expiry_date}}
{{order_count}}
{{ordering_link}}

Provide:

- Create template
- Edit template
- Duplicate template
- Language selection
- Channel selection
- Live preview
- Sample customer preview
- Placeholder insertion
- Validation
- Save draft
- Archive template

Support English, Urdu and Roman Urdu.

Provide proper RTL presentation for Urdu where applicable.

Prevent broken placeholders from reaching customers.

Use appropriate HTML sanitization and escaping.

==================================================
27 — CUSTOMER COMMUNICATION PREFERENCES
==================================================

Implement customer-controlled communication preferences.

Allow customers to manage:

- Promotional emails
- Promotional WhatsApp messages
- In-app promotional notifications
- Birthday offers
- Personalized recommendations
- Reward notifications
- Preferred language

Keep transactional communications separate from marketing.

Record relevant:

- Customer choice
- Channel
- Timestamp
- Consent source
- Applicable preference version
- Withdrawal time

Do not automatically enable promotional communications
for existing customers.

Implement unsubscribe functionality.

An unsubscribe action must prevent future applicable
promotional sends, including previously queued messages
that have not yet been sent.

Allow customers to update preferences without losing
their legitimate existing loyalty balances.

Do not require customers to accept marketing messages
to place ordinary orders.

==================================================
28 — CAMPAIGN SCHEDULING AND DELIVERY ENGINE
==================================================

Implement reliable server-side execution compatible with
the project's Vercel deployment architecture.

Support:

- Scheduled campaigns
- Birthday automation
- Expiring points reminders
- Membership updates
- Referral processing
- Inactivity campaigns
- Recurring promotions
- Automation executions

Use persistent scheduling and job records.

Do not rely exclusively on browser timers or persistent
in-memory Node.js timers.

Implement:

- Execution locks
- Idempotency
- Controlled batching
- Retry limits
- Failure tracking
- Pause and resume
- Cancellation
- Delivery status
- Execution history
- Recovery after application restart

Check current hosting constraints before selecting the
scheduling architecture.

Document any required scheduling configuration or
external provider setup.

Do not enable recurring paid services automatically.

Recheck customer eligibility and consent immediately
before sending any promotional communication.

==================================================
29 — CAMPAIGN PERFORMANCE AND ANALYTICS
==================================================

Upgrade existing marketing analytics.

Provide:

- Total campaigns
- Scheduled campaigns
- Completed campaigns
- Eligible recipients
- Messages queued
- Messages accepted
- Messages delivered where confirmed
- Failed messages
- Coupon redemptions
- Reward redemptions
- Customer conversions
- Orders associated with campaigns
- Attributed sales
- Promotional discounts
- Campaign costs
- Estimated campaign contribution
- Customer retention trends

Provide campaign comparison.

Allow date and channel filtering.

Clearly define attribution rules and attribution windows.

Do not claim that every order after a campaign was caused
by that campaign.

Do not display fabricated open rates, delivery statistics
or read receipts.

If provider analytics are unavailable, display an honest
unavailable state.

Integrate relevant reports into Reports & Analytics.

Support CSV and PDF export using existing application
patterns.

==================================================
30 — CUSTOMER-FACING REWARDS EXPERIENCE
==================================================

Improve the existing Rewards tab on the customer side.

Create a premium mobile-first experience.

Include:

- Digital membership card
- Available points
- Membership level
- Next level progress
- Available rewards
- Active coupons
- Stamp cards
- Referral code
- Expiring points
- Points history
- Redeemed rewards
- Marketing preferences
- How to earn points
- How to redeem rewards

Example:

Hello, Bashir!

Gold Member

Available Points
850

150 more points to unlock your next configured reward.

Available Actions:

- View Membership Card
- Redeem Rewards
- View Coupons
- Invite Friends
- Points History

Provide visually polished progress indicators.

Use existing animations and restaurant branding.

Allow guests to browse regular menus without mandatory
membership registration.

Use secure verification before displaying private loyalty
balances and transaction history.

Support English, Urdu and Roman Urdu.

==================================================
31 — POS AND CUSTOMER CHECKOUT INTEGRATION
==================================================

Integrate loyalty functionality into:

- POS
- QR table ordering
- Online orders
- Takeaway
- Delivery
- Customer checkout
- Digital receipts

When an authorized customer is identified, display:

- Membership level
- Available points
- Eligible rewards
- Available coupons
- Applicable discounts
- Expected points after purchase

Allow authorized redemption.

For cashiers, support membership identification through:

- Verified customer lookup
- Membership ID
- Membership QR scanning
- Existing customer selection

Prevent unauthorized access to customer rewards.

Support shared table payments.

Ensure each participant earns eligible points only for
the spending attributed to them according to the restaurant's
configured rules.

Prevent awarding the same bill's full points to multiple
participants.

Do not duplicate rewards when a bill is split.

==================================================
32 — PHASE 06 AND 06.5 INTEGRATION
==================================================

Integrate the new loyalty system with the existing and
ongoing customer experience architecture.

Reuse:

- Stable Customer ID
- Verified customer identity
- Remembered customer login
- Existing customer profiles
- Order history
- Favourites
- Shared table ordering
- Split payments
- Existing rewards
- Customer preferences

Integrate with complaint service recovery where appropriate.

Example:

A manager approves a complimentary dessert after a
customer complaint.

The approved reward should become available through the
appropriate reward workflow.

Maintain a clear distinction between:

- Standard loyalty rewards
- Promotional rewards
- Complaint compensation
- Refunds

Do not expose confidential complaint history, internal
service attention flags or staff notes to customers.

Do not automatically send promotions mentioning previous
customer complaints.

Do not create separate customer identity records.

==================================================
33 — FINANCE AND INVENTORY INTEGRATION
==================================================

Integrate Phase 07 with existing Finance and Inventory.

For approved free dishes:

- Validate availability.
- Deduct ingredients using existing stock logic.
- Record applicable promotional cost.
- Prevent duplicate stock consumption.

For loyalty discounts:

- Record redeemed value.
- Update the applicable invoice.
- Preserve payment accuracy.
- Preserve existing tax and service rules.
- Record appropriate financial effects.

For cancelled orders:

- Restore eligible reserved points.
- Release eligible coupons.
- Reverse applicable earning transactions.

For refunds:

- Recalculate remaining eligible spending.
- Adjust earned points according to configured rules.
- Prevent duplicate reversals.

Track promotional costs separately where supported.

Avoid double counting promotional discounts, complimentary
items and campaign expenses.

Preserve existing financial ledger integrity.

==================================================
34 — ROLE-BASED PERMISSIONS
==================================================

Integrate with existing role and permission architecture.

OWNER

- Complete loyalty management
- Membership configuration
- Points configuration
- Campaign approval
- Reward approval
- Analytics
- Settings

MANAGER

- Authorized member management
- Reward management
- Coupon management
- Authorized points adjustments
- Campaign management within assigned permissions

CASHIER

- Authorized customer lookup
- View eligible rewards
- Apply approved coupons
- Redeem authorized points

MARKETING STAFF

- Campaign creation
- Authorized customer segments
- Message templates
- Campaign analytics
- Marketing Studio

ACCOUNTANT

- Authorized financial reports
- Promotional costs
- Reward redemption reports

WAITER

- Relevant eligible customer benefits
- Authorized reward requests

CUSTOMER

- Their own points
- Their own membership
- Their own eligible rewards
- Their own coupons
- Their own preferences

Respect existing custom roles.

Do not automatically grant new permissions.

Enforce restaurant and user authorization on the server.

Restrict sensitive customer contact information and exports.

==================================================
35 — REWARD ABUSE PREVENTION AND AUDIT HISTORY
==================================================

Implement defensive business controls for:

- Duplicate reward issuance
- Duplicate coupon redemption
- Repeated referral rewards
- Unauthorized manual point changes
- Concurrent redemption
- Repeated compensation redemption
- Expired coupons
- Invalid reward combinations
- Cancelled order rewards
- Cross-restaurant reward use

Record sensitive administrative actions.

Include:

- Responsible employee
- Previous value
- Updated value
- Reason
- Related customer
- Related transaction
- Timestamp

Provide authorized managers with a clear activity history.

Flag unusual activity for review without automatically
penalizing legitimate customers.

==================================================
36 — CENTRALIZED LOYALTY AND MARKETING SETTINGS
==================================================

Add or extend the following settings categories:

Settings → Loyalty & Rewards

- Enable loyalty program
- Points earning rules
- Points redemption rules
- Points expiration
- Maximum redemption
- Minimum spending
- Membership thresholds
- Membership benefits
- Birthday rewards
- Referral rewards
- Stamp cards
- Coupon rules
- Discount compatibility
- Manual adjustment permissions

Settings → Marketing & AI

- Campaign configuration
- Communication channels
- Promotional preferences
- Campaign approval rules
- Sending windows
- Frequency limits
- Message templates
- Existing Gemini configuration
- Existing AI usage

All settings must be restaurant-specific.

Use safe defaults.

Provide explanations of important settings.

Ensure changing a setting affects the actual backend
business logic.

Avoid creating configuration toggles that only change
frontend appearance.

==================================================
37 — REAL-TIME SYNCHRONIZATION
==================================================

Integrate with the existing real-time synchronization system.

Synchronize relevant changes across:

- Customer Rewards tab
- Customer profile
- Loyalty dashboard
- POS
- Orders
- Finance
- Inventory
- Campaigns
- Marketing analytics
- Authorized staff notifications

Examples:

When a customer earns points, the Rewards tab should update.

When a customer redeems points, available balance should
update across authorized devices.

When a coupon is used, the remaining usage count should
update.

When membership is upgraded, the customer's membership
card should refresh.

When a campaign is paused, scheduled processing should
respect the updated status.

Prevent duplicate events and stale balance information.

Do not introduce excessive database queries or individual
polling intervals for every component.

Keep manual Refresh actions where appropriate.

Measure actual synchronization latency using independent
sessions during practical testing.

==================================================
38 — COMPLETE DEMO DATA AND LIVE SIMULATION
==================================================

This is a mandatory requirement.

Integrate every new Phase 07 feature with the existing
Demo & Testing workspace.

Use realistic, connected synthetic restaurant data.

Suggested demo dataset:

- 150 loyalty members
- Five membership levels
- 500 points transactions
- 20 available rewards
- 15 active and expired coupons
- 10 stamp card programs
- 30 referral records
- 15 marketing campaigns
- 10 automation rules
- 10 customer segments
- Upcoming customer birthdays
- Inactive customers
- Customers nearing membership upgrades
- Customers with expiring points
- Historical reward redemptions
- Promotional financial records

Reuse compatible existing demo records.

Ensure data remains internally consistent.

Do not generate arbitrary ledger balances that disagree
with transaction history.

DEMO SIMULATION CONTROLS

Add practical simulation actions:

- Register loyalty member
- Complete eligible order
- Earn points
- Redeem points
- Upgrade membership
- Issue birthday reward
- Simulate customer birthday
- Complete referral
- Issue coupon
- Redeem coupon
- Complete stamp card
- Expire points
- Simulate inactive customer
- Trigger win-back automation
- Simulate marketing campaign
- Simulate campaign delivery
- Simulate service recovery reward
- Simulate refund
- Reverse eligible points

Provide a demo communication inbox or use the existing
demo message system.

Allow viewing simulated emails and WhatsApp campaigns.

Demo mode must never:

- Send real promotional emails
- Send real WhatsApp messages
- Charge customers
- Execute real refunds
- Modify production loyalty balances
- Deduct real inventory
- Consume paid AI services
- Access another restaurant's records

Ensure demo reset and reseeding work correctly.

==================================================
39 — BACKUP AND RESTORE INTEGRATION
==================================================

Extend existing backup and restore support.

Include appropriate Phase 07 business records:

- Loyalty configuration
- Membership levels
- Customer memberships
- Points ledger
- Reward catalog
- Reward redemptions
- Stamp cards
- Coupons
- Coupon usage
- Referrals
- Customer communication preferences
- Customer segments
- Campaigns
- Message templates
- Automation rules
- Execution history
- Campaign financial references

Support existing backup workflows:

- Complete backup
- Selective backup
- Merge restore
- Complete restore
- Move to this account

Preserve relationships and historical balances.

Prevent duplicate rewards and duplicate financial records
during restore.

Do not automatically resend historical marketing messages.

Do not re-execute completed automations.

Do not automatically reactivate scheduled campaigns after
ownership migration.

Respect customer consent scope and require appropriate
review before promotional sending resumes after migration.

Never restore previous owners' authentication credentials
or external provider secrets.

Maintain compatibility with older backup files.

==================================================
40 — ANIMATIONS AND RESPONSIVE DESIGN
==================================================

Preserve the existing TableOS animation system.

Implement appropriate:

- Membership upgrade animation
- Points counter animation
- Points earned feedback
- Reward redemption confirmation
- Stamp collection animation
- Reward unlocked animation
- Coupon application feedback
- Membership progress animation
- Dashboard card entrance
- Chart transitions
- Loading skeletons
- Modal transitions
- Button interactions

Keep animations lightweight.

Avoid unnecessary delays.

Respect reduced-motion preferences.

Test responsive layouts:

- 320px
- 375px
- 390px
- 430px
- 768px
- 1024px
- 1366px
- 1920px

Verify:

- Customer membership card
- Rewards tabs
- Coupon entry
- Campaign forms
- Customer segments
- Dashboard statistics
- Marketing previews
- Mobile keyboard behaviour
- Urdu RTL layout
- Light and dark themes

==================================================
41 — DATABASE AND TECHNICAL SAFETY
==================================================

Follow existing project architecture.

Current stack includes:

- Next.js App Router
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- NextAuth
- Tailwind CSS
- Cloudinary
- Gmail SMTP
- WhatsApp integration
- Gemini
- pnpm
- Vercel

Inspect actual installed versions.

Keep Prisma and server-side providers out of browser
bundles.

Avoid:

- Missing database table errors
- Prisma browser bundling
- Hydration mismatches
- Next.js prerendering errors
- Circular imports
- Duplicate API requests
- Excessive database queries
- Race conditions
- Memory leaks
- Duplicate real-time subscriptions

My existing database contains valuable restaurant data.

Use additive and backward-compatible database changes.

Preserve:

- Existing loyalty balances
- Existing customer data
- Existing rewards
- Existing transactions
- Existing tables
- Existing relationships
- Existing financial records

Review the current Prisma migration strategy.

Provide:

- Required schema changes
- Exact database diff
- Safe synchronization commands
- Rollback instructions
- Data migration explanation
- Existing balance reconciliation plan

If Claude is modifying prisma/schema.prisma, maintain a
separate proposed Phase 07 schema change document until
the shared schema can be safely integrated.

Never reset my database.

Never drop existing tables.

Never use force-reset.

Never use accept-data-loss.

Do not apply changes to the live Neon database without
my explicit authorization.

==================================================
42 — COMPLETE PRACTICAL TESTING
==================================================

Perform practical functional and integration testing using
isolated development data.

SCENARIO 01 — POINTS EARNING

Configure 1 point per PKR 100.

Complete an eligible PKR 2,500 order.

Verify exactly 25 points are awarded.

Repeat the completion event.

Verify no duplicate points.

SCENARIO 02 — POINTS REDEMPTION

Customer has 500 available points.

Redeem 200 points.

Verify remaining eligible balance is 300.

SCENARIO 03 — CONCURRENT REDEMPTION

Customer has 500 points.

Two independent sessions attempt to redeem 400 points
simultaneously.

Verify only an eligible redemption succeeds.

SCENARIO 04 — MEMBERSHIP UPGRADE

Complete orders that cross a membership threshold.

Verify accurate automatic upgrade and history.

SCENARIO 05 — STAMP CARD

Complete five qualifying purchases.

Verify one applicable reward is issued.

SCENARIO 06 — REFERRAL

Customer A refers Customer B.

Customer B completes their first eligible purchase.

Verify configured referral rewards are issued exactly once.

SCENARIO 07 — BIRTHDAY

Simulate a customer birthday.

Verify the correct reward is generated once.

SCENARIO 08 — COUPON

Apply an eligible coupon.

Verify minimum order, discount cap, expiry and usage limits.

SCENARIO 09 — REFUND

Complete a qualifying order and issue a simulated refund.

Verify appropriate points and financial adjustments.

SCENARIO 10 — SPLIT BILL

Three customers split one order.

Verify eligible spending allocations and prevent duplicate
full-bill rewards.

SCENARIO 11 — MARKETING CAMPAIGN

Create a campaign for 50 synthetic customers.

Include customers with different communication preferences.

Verify that only eligible recipients enter the simulated
delivery queue.

SCENARIO 12 — UNSUBSCRIBE

A customer unsubscribes after a campaign is scheduled.

Verify the customer is excluded before sending.

SCENARIO 13 — CUSTOMER RETURN

An inactive customer receives a simulated win-back offer.

The customer completes a new order.

Verify the applicable inactivity sequence stops.

SCENARIO 14 — COMPLAINT RECOVERY

Manager approves a complimentary dessert.

Verify the reward is available without appearing as an
ordinary promotional reward or generating duplicate costs.

SCENARIO 15 — RESTAURANT ISOLATION

Verify customers cannot access or redeem another
restaurant's rewards.

SCENARIO 16 — BACKUP

Export and restore Phase 07 demo records into an isolated
workspace.

Verify balances, transactions and relationships.

SCENARIO 17 — AUTOMATION RETRY

Simulate repeated scheduler execution.

Verify rewards and messages are not duplicated.

SCENARIO 18 — EXISTING LOYALTY DATA

Verify previously existing customer points remain accurate
after implementation.

Run appropriate project checks:

- Prisma validation
- TypeScript checks
- ESLint
- Unit tests
- Integration tests
- Browser tests
- Production build

Use pnpm.

Coordinate shared build processes with ongoing development.

Add appropriate automated regression tests.

Do not claim that tests passed unless they were executed.

==================================================
43 — FINAL IMPLEMENTATION REPORT
==================================================

Provide a detailed final report.

Include:

1. Existing loyalty functionality discovered.
2. Existing features improved.
3. New functionality implemented.
4. Membership calculation logic.
5. Points earning and redemption logic.
6. Coupon and discount rules.
7. Stamp card implementation.
8. Referral implementation.
9. Marketing automation architecture.
10. Email and WhatsApp integration.
11. Customer communication preferences.
12. Finance integration.
13. Inventory integration.
14. POS integration.
15. Phase 06 integration.
16. Phase 06.5 integration.
17. Real-time synchronization results.
18. Demo data and simulation.
19. Backup and restore compatibility.
20. Database schema changes.
21. Required database synchronization.
22. Files created and modified.
23. Dependencies added.
24. Automated test results.
25. Browser testing results.
26. Performance improvements.
27. Remaining issues.
28. Pending shared-file integrations with Claude.
29. Manual testing instructions.
30. Production readiness assessment.

Create a document inside the project:

docs/PHASE_07_IMPLEMENTATION.md

Include the complete implementation details and testing
checklist for an independent Claude review.

For each major feature, indicate:

- Already implemented
- Improved
- Completed and verified
- Implemented but unverified
- Partially completed
- Pending integration
- Blocked

Provide screenshots of important interfaces where available.

==================================================
FINAL IMPORTANT INSTRUCTIONS
==================================================

Implement Phase 07 thoroughly inside my existing project.

Preserve my original design.

Preserve all existing working functionality.

Preserve existing customer loyalty balances.

Preserve Claude's ongoing work.

Preserve existing database records.

Preserve restaurant data isolation.

Preserve role-based permissions.

Preserve existing real-time synchronization.

Preserve backup and restore.

Preserve existing navigation structure.

Do not create unnecessary sidebar links.

Do not replace my existing loyalty system with an
incompatible implementation.

Do not create fake features.

Do not hardcode production statistics.

Do not introduce unnecessary paid dependencies.

Do not send real promotional messages.

Do not execute real financial transactions.

Do not modify live Neon database records.

Do not begin Phase 08.

Do not commit, push or deploy.

Divide the implementation into manageable internal stages.

Maintain a progress checklist.

Continue completing all independent work while respecting
parallel development boundaries.

If a genuine shared-file conflict prevents an integration,
document the exact pending change and continue other work.

Implement, integrate, test and document the complete system.

The final TableOS loyalty and marketing experience should
be professional, scalable, financially accurate, reliable
and easy for restaurant owners and customers to use.