PHASE 06 — ADVANCED CUSTOMER EXPERIENCE
TABLEOS — SMART RESTAURANT MANAGEMENT SOFTWARE

Act as a senior full-stack software engineer, restaurant technology specialist, database architect and professional SaaS UI/UX designer.

I want you to implement Phase 06 of my existing TableOS restaurant management software.

PHASE NAME

Advanced Customer Experience

This phase focuses on improving the complete customer journey, starting from scanning a restaurant table QR code, browsing the digital menu, placing orders, interacting with restaurant staff, tracking food preparation, splitting bills, making payments, receiving receipts and submitting feedback.

The application must provide a professional, modern, responsive, reliable and enjoyable customer experience.

Implement the complete working functionality with proper frontend, backend, database integration, permissions, real-time synchronization, demo data and testing.

Do not stop after creating a plan or frontend mockups.

==================================================
01 — PROJECT CONTEXT AND DEVELOPMENT ROADMAP
==================================================

The existing project is TableOS, a multi-tenant restaurant management software.

Existing development phases include:

Phase 01 — System Audit & Stability
Phase 02 — Smart Inventory & Suppliers
Phase 02.5 — Demo Data & Live Simulation
Phase 03 — Finance & Accounting
Phase 04 — Advanced POS System
Phase 04.5 — AI Marketing Studio
Phase 05 — Staff, HR & Payroll Management

Current phase:

Phase 06 — Advanced Customer Experience

Future phases:

Phase 07 — Loyalty & Marketing Automation
Phase 08 — Advanced Delivery Management
Phase 09 — Business Intelligence & Analytics
Phase 10 — Advanced AI Assistant
Phase 11 — PWA & Offline Management
Phase 12 — Multi-Branch Management
Phase 13 — Menu & QR Customization
Phase 14 — SaaS & Super Admin

Implement Phase 06 only.

Preserve integration compatibility with future phases.

Do not independently change this roadmap or phase numbering.

==================================================
02 — COMPLETE EXISTING SYSTEM AUDIT
==================================================

Before implementing anything, thoroughly inspect the current application.

Review:

- Customer-facing restaurant pages
- QR code ordering flow
- Restaurant public routes
- Table ordering routes
- Existing digital menu
- Shopping cart
- Dish customization
- Existing order placement
- Customer authentication
- Customer identification
- Table sessions
- Existing split bill functionality
- Tip calculations
- Existing payment methods
- Payment confirmation
- Email receipts
- Customer rewards
- Customer games
- Guest reviews
- Waiter requests
- Wi-Fi information
- Customer service tabs
- Reservations
- Customer CRM
- Live Floor Map
- Kitchen Display
- POS
- Inventory
- Finance
- Workforce
- Real-time synchronization
- Demo workspace
- Backup and restore

Inspect the actual Prisma schema, API endpoints, server actions, components, existing routes and current database relationships.

Identify which requested features already exist.

Improve existing implementations wherever possible.

Avoid duplicate functionality, database models, APIs and components.

Preserve existing working business logic.

==================================================
03 — STRICT ORIGINAL DESIGN PRESERVATION
==================================================

This is one of the most important requirements.

My current working branch contains my original TableOS design.

All new functionality must follow the existing application design system.

Preserve:

- Original TableOS branding
- Restaurant's original logo
- Restaurant's dynamic branding
- Existing typography
- Existing font family
- Existing orange and golden accents
- Existing dark charcoal buttons
- Existing background colors
- Existing card design
- Existing rounded corners
- Existing input styling
- Existing modal design
- Existing icons
- Existing light and dark themes
- Existing animations
- Existing dashboard layout
- Existing sidebar structure
- Existing header and footer

You may professionally improve customer-facing layouts, visual hierarchy, spacing, usability and interaction while maintaining the original identity.

The customer experience should feel premium, modern, clean and mobile-first.

Do not introduce an unrelated design system.

Do not replace existing restaurant branding with placeholders.

Do not use emojis as production UI icons.

Use the existing icon library and reusable components.

==================================================
04 — SMART CUSTOMER WELCOME EXPERIENCE
==================================================

Improve the customer experience immediately after scanning a restaurant QR code.

Display relevant dynamic information:

- Restaurant logo
- Restaurant name
- Welcome message
- Table number
- Seating area or zone
- Current restaurant status
- Opening and closing information
- Language selection
- Available customer services

Example:

Welcome to Digital Restaurant
Table T-10 · Main Hall
Enjoy your dining experience.

Provide quick actions:

- Browse Menu
- View My Orders
- Call Waiter
- Join Group Order
- View Wi-Fi
- How to Order

Detect an existing valid customer session and restore relevant information.

For returning identified customers, provide a personalized welcome when their identity has been verified.

Allow guest checkout without requiring account creation.

Avoid unnecessary onboarding screens or mandatory steps that delay ordering.

Handle invalid, disabled, expired or unavailable table sessions with a clear recovery screen.

Never expose previous customers' private information.

==================================================
05 — ADVANCED DIGITAL MENU
==================================================

Improve the existing customer digital menu.

Implement:

- Professional food cards
- Clear dish images
- Dish names
- Short descriptions
- Prices
- Original and discounted prices where applicable
- Availability indicators
- Estimated preparation time
- Dish variations
- Add-ons
- Dietary information
- Spice level
- Ingredient information
- Existing review information where available

Support functional badges where supported by real data:

- Bestseller
- Popular
- Recommended
- New
- Limited Time
- Out of Stock
- Vegetarian
- Spicy
- Chef's Special

Do not display fabricated ratings, availability or promotional labels.

MENU BROWSING

Implement:

- Category navigation
- Sticky category selector
- Smooth category scrolling
- Active category highlighting
- Search
- Filters
- Sorting
- Favourites
- Recently viewed dishes
- Clear filters
- Search result count
- Empty result state

FILTER OPTIONS

- Price range
- Category
- Availability
- Dietary preferences
- Spice level
- Preparation time
- Popularity
- Rating where available

SORT OPTIONS

- Recommended
- Most Popular
- Price Low to High
- Price High to Low
- Preparation Time
- Highest Rated
- Newest

Ensure fast browsing even with large menus.

Optimize image loading, pagination and rendering.

==================================================
06 — PROFESSIONAL DISH DETAIL EXPERIENCE
==================================================

When a customer selects a dish, display a professional responsive detail modal or mobile bottom sheet.

Include:

- Large dish image
- Image gallery where available
- Dish name
- Description
- Price
- Available sizes
- Variations
- Add-ons
- Extra toppings
- Quantity selection
- Special instructions
- Ingredients
- Allergens
- Dietary labels
- Spice level
- Estimated preparation time
- Customer rating where available

Implement real-time price calculation as the customer changes:

- Size
- Quantity
- Add-ons
- Extras
- Customizations

Display a clear final action.

Example:

Add to Order — PKR 1,450.00

Validate required choices before adding the dish.

Handle unavailable variations and add-ons correctly.

Support editing an existing item from the shopping cart.

Prevent duplicate identical items from producing confusing cart rows.

Keep differently customized items separate.

==================================================
07 — SMART FOOD RECOMMENDATIONS
==================================================

Implement a practical recommendation system using existing restaurant data.

Recommendation sections may include:

- Frequently Ordered Together
- Complete Your Meal
- Popular With This Dish
- Recommended Drinks
- Recommended Desserts
- Trending Today
- Chef's Recommendations
- Based on Previous Orders

Example:

If a customer selects a burger, suggest relevant fries and beverages.

If a customer selects a pizza, suggest relevant drinks or sides.

Use:

- Existing order history
- Menu categories
- Existing combo deals
- Actual dish popularity
- Customer preferences where permitted
- Current availability
- Restaurant-configured recommendations

Do not require a paid AI API.

Use deterministic recommendation logic and existing restaurant data.

Exclude unavailable items and respect disclosed dietary restrictions.

Allow the restaurant to enable or disable recommendations.

Avoid intrusive popups and repeated recommendations.

==================================================
08 — ADVANCED SHARED TABLE AND GROUP ORDERING
==================================================

This is a major feature of Phase 06.

Allow multiple customers sitting at the same restaurant table to participate in a shared dining session using their own mobile devices.

Example:

Four friends sit at Table T-10.

Each person scans the same restaurant QR code.

Each person can join the current authorized dining session and add their own dishes.

SESSION FEATURES

- Unique dining session
- Restaurant and table association
- Session creation time
- Active participants
- Participant display names
- Participant identifiers
- Individual carts
- Shared cart
- Participant-specific order items
- Session organizer
- Session status
- Real-time synchronization

Provide customer options:

- Order Individually
- Start Group Order
- Join Group Order

GROUP ORDERING INTERFACE

Example:

Table T-10

Participants:

Abdul
Bilal
Ahmed
Sara

Each customer can identify their own items.

Display sections:

- My Items
- Shared Items
- Everyone's Order
- My Total
- Table Total

Allow shared items such as drinks, fries and desserts to be assigned to multiple participants.

Allow customers to decide whether they want to share specific dishes.

Provide a clear submission flow that prevents duplicate orders.

Allow the organizer to submit authorized shared items.

Allow individual customers to submit their own items according to restaurant configuration.

GROUP SESSION SECURITY

A static restaurant table QR code identifies the table.

It must not automatically grant access to all private information from an ongoing or previous session.

Implement an appropriate secure join mechanism such as:

- Short-lived session invitation
- Join code
- Organizer approval
- Staff-authorized session

Prevent unauthorized participation.

Customers must not be able to:

- Modify another customer's private items without permission
- Remove another customer's submitted dishes
- Access another table's session
- Read historical customers' personal information
- Manipulate prices
- Manipulate payment status

Handle simultaneous updates, reconnects, participant departure, duplicate operations and session expiration.

Ending a table session must invalidate previous participant access.

==================================================
09 — ADVANCED SHOPPING CART
==================================================

Improve the existing shopping cart with:

- Sticky cart summary
- Live item count
- Live subtotal
- Item images
- Selected variations
- Add-on details
- Quantity controls
- Edit item
- Remove item
- Undo removal where practical
- Special instructions
- Participant name
- Shared item indicator
- Estimated preparation time

Display a complete financial breakdown.

- Subtotal
- Existing discounts
- Existing loyalty redemption
- Taxes
- Service charges
- Other configured charges
- Final total

Preserve existing loyalty logic.

Do not implement the full Phase 07 marketing automation system.

Validate all prices, discounts and availability on the server.

If prices change while a cart is open, inform the customer before final submission.

If stock becomes unavailable, clearly identify affected items and provide alternatives where possible.

Preserve valid cart data after accidental refresh.

Keep cart data isolated between restaurants and table sessions.

==================================================
10 — PROFESSIONAL ORDER CONFIRMATION
==================================================

Before placing an order, provide a clear confirmation summary.

Display:

- Restaurant
- Table
- Customer name
- Selected dishes
- Quantities
- Variations
- Add-ons
- Special instructions
- Charges
- Discounts
- Final payable amount
- Estimated preparation time

Preserve the existing name and email experience.

Support:

- Optional email where permitted
- Existing editable Gmail suffix functionality
- Other valid email domains
- Phone number with country code where appropriate

Do not force customers to enter a Gmail address.

Prevent duplicate order submission caused by:

- Double-clicking
- Slow connections
- Browser retries
- Multiple devices
- Accidental refresh

Use server-side idempotency for order submission.

After successful placement, show:

- Order number
- Order status
- Estimated preparation time
- Order summary
- Track Order action
- Continue Ordering action

==================================================
11 — ADVANCED LIVE ORDER TRACKING
==================================================

Improve the existing customer Orders section.

Provide a professional real-time order tracking timeline.

Use existing business statuses and map them to meaningful customer-facing labels.

Example:

1. Order Received
2. Awaiting Approval
3. Order Confirmed
4. Preparing Your Food
5. Ready to Serve
6. Served
7. Payment Completed

Display:

- Order number
- Order date and time
- Current status
- Estimated remaining time
- Ordered items
- Current preparation status
- Completed items
- Pending items
- Payment status
- Status history
- Relevant customer actions

Support multiple orders within a dining session.

If different dishes are prepared at different kitchen stations, show accurate item-level progress when available.

Support:

- Partially prepared orders
- Partially served orders
- Rejected orders
- Cancelled orders
- Delayed orders
- Unavailable dishes

Provide meaningful customer explanations.

Do not expose internal staff notes.

Do not display fabricated preparation progress or inaccurate timers.

Use the existing real-time infrastructure.

Customers should receive status changes without manual page refresh under normal connected conditions.

==================================================
12 — SMART PREPARATION TIME
==================================================

Improve estimated preparation time using available information.

Consider:

- Dish preparation time
- Existing kitchen workload
- Kitchen station assignments
- Number of pending tickets
- Item quantities
- Concurrent preparation
- Existing preparation history

Display estimates honestly.

Example:

Estimated preparation time: 15–20 minutes

When a delay occurs:

Your order is taking a little longer than expected.
The kitchen is preparing your meal.

Do not guarantee exact preparation times.

Avoid artificial countdowns that continue showing inaccurate information after an order is delayed.

==================================================
13 — ADVANCED WAITER AND CUSTOMER ASSISTANCE
==================================================

Expand the existing Call Waiter functionality into a customer service request system.

Provide quick request options:

- Call Waiter
- Request Water
- Request Tissues
- Request Cutlery
- Request Sauces
- Request Extra Plates
- Request Table Cleaning
- Request Bill
- Request Payment Assistance
- Report an Issue
- Other Request

Allow optional notes.

Each request should contain:

- Restaurant
- Table
- Session
- Request type
- Customer note
- Created time
- Assigned staff member where applicable
- Request status
- Completion time

REQUEST STATUS

- Requested
- Acknowledged
- On the Way
- Completed
- Cancelled

Integrate requests with:

- Waiter workspace
- Relevant staff dashboards
- Live Floor Map
- Existing notification system
- Existing task management where appropriate

Customers should see live request progress.

Prevent repeated accidental submissions and duplicate active requests.

Allow customers to cancel eligible pending requests.

Track response and completion time for operational reporting.

Do not create duplicate waiter notification systems.

==================================================
14 — CUSTOMER NOTIFICATION CENTER
==================================================

Implement a compact customer-facing notification experience.

Provide notifications for:

- Order received
- Order approved
- Food preparation started
- Food ready
- Food served
- Order delayed
- Order cancelled
- Waiter coming
- Service request completed
- Bill requested
- Payment confirmed
- Receipt available

Requirements:

- Real-time in-app notifications
- Unread count
- Mark as read
- Clear relevant notifications
- Timestamp
- Relevant destination link
- Deduplication
- Session isolation

Provide optional notification sound and vibration preferences where supported.

Respect user permissions and preferences.

Do not repeatedly interrupt the customer.

Keep browser push notifications or full background offline support compatible with future Phase 11.

==================================================
15 — ADVANCED SPLIT BILL MANAGEMENT
==================================================

Improve the existing split bill system.

Support the following payment modes:

1. Pay Full Bill
2. Split Equally
3. Pay for My Items
4. Pay for Selected Items
5. Enter Custom Amount
6. Pay for Another Participant
7. Split Shared Items

EXAMPLE

Abdul ordered a burger worth PKR 650.

Bilal ordered a pizza worth PKR 1,200.

Ahmed ordered pasta worth PKR 850.

They ordered shared drinks worth PKR 300.

The system should calculate individual responsibilities and allow the shared drinks to be divided correctly.

Display:

- Original bill
- Paid amount
- Remaining amount
- Individual share
- Shared item share
- Applicable taxes
- Service charges
- Discounts
- Optional tip
- Final amount payable

Ensure accurate allocation of taxes, discounts and service charges.

Use decimal-safe calculations and the existing currency rules.

Handle rounding differences deterministically.

Prevent:

- Double payment
- Overpayment
- Duplicate settlement
- Concurrent payment conflicts
- Multiple customers paying for the same allocated items
- Incorrect remaining balances
- Duplicate financial ledger entries

Use transactional server-side validation.

Track pending, confirmed, failed and reversed payments using the existing payment architecture.

Never mark a payment as successful based only on a customer-side button click.

Support staff confirmation or verified provider confirmation according to the existing payment method.

==================================================
16 — CUSTOMER PAYMENT EXPERIENCE
==================================================

Improve the existing payment interface.

Preserve supported payment methods including:

- Cash
- Card where supported
- Easypaisa
- JazzCash
- Bank Transfer
- Other already configured payment methods

Display payment methods according to restaurant configuration.

Preserve existing payment verification logic.

Improve:

- Payment method selection
- Payment instructions
- Payment confirmation
- Pending payment status
- Staff verification
- Failed payment recovery
- Retry behaviour
- Remaining balance
- Payment history

TIP MANAGEMENT

Provide configurable tip options.

Example:

- No Tip
- 5%
- 10%
- 15%
- Custom Tip

Clearly show the selected tip and final amount.

Ensure tips integrate correctly with existing finance and reporting logic.

Do not add fake payment gateways.

Do not transfer real money during development or testing.

==================================================
17 — DIGITAL RECEIPTS
==================================================

Improve the existing digital receipt experience.

Display a professional branded receipt after confirmed payment.

Include where available:

- Restaurant logo
- Restaurant name
- Address
- Contact information
- Receipt number
- Order number
- Table number
- Date and time
- Ordered items
- Quantities
- Unit prices
- Add-ons
- Subtotal
- Taxes
- Service charges
- Discounts
- Loyalty redemption
- Tip
- Payment method
- Split bill information
- Amount paid
- Remaining balance where appropriate

Provide actions:

- Download PDF
- Print Receipt
- Email Receipt
- Resend Receipt
- Share Receipt through supported device sharing
- Rate Visit

EMAIL RECEIPTS

Preserve the existing Gmail SMTP integration.

Use the actual customer-entered recipient address.

Never hardcode a test recipient.

Create a professional responsive HTML email.

Verify:

- Proper label and amount alignment
- Mobile readability
- Desktop readability
- Light and dark mode compatibility
- Clear financial breakdown
- Restaurant branding
- Plain-text fallback

Email failure must never reverse a successful payment.

Show accurate email delivery status.

Only allow authorized receipt access.

Avoid exposing another participant's personal or payment information.

==================================================
18 — CUSTOMER PROFILES AND PREFERENCES
==================================================

Improve the existing customer CRM integration.

Allow customers to continue as guests.

Where supported, provide an optional verified customer profile containing:

- Name
- Email
- Phone
- Preferred language
- Favourite dishes
- Dietary preferences
- Allergy information
- Spice preferences
- Previous orders
- Existing loyalty balance
- Existing rewards
- Saved addresses where applicable

Ensure customers can manage their own preferences.

Do not identify customers solely through an unverified email or phone number.

Use existing secure verification mechanisms or implement an appropriate secure verification flow if necessary.

Prevent unauthorized people from accessing order history or personal customer information.

Keep all customer records isolated by restaurant and applicable account permissions.

==================================================
19 — FAVOURITE DISHES AND REORDER
==================================================

Allow customers to save favourite dishes.

Features:

- Favourite and unfavourite
- Favourite dishes section
- Recently viewed dishes
- Previous order history
- Reorder a previous order
- Reorder selected dishes
- Edit previous customizations

During reorder:

- Check current availability.
- Check current pricing.
- Check current variations.
- Check available add-ons.
- Inform customers about changed prices.
- Inform customers about unavailable dishes.
- Recalculate totals using current business rules.

Never automatically charge a customer during reorder.

Require a fresh order confirmation.

==================================================
20 — FOOD ALLERGIES AND DIETARY PREFERENCES
==================================================

Add structured ingredient, allergen and dietary information to dish management and customer-facing menu pages.

Support restaurant-configured information for:

- Milk
- Eggs
- Peanuts
- Tree nuts
- Wheat
- Gluten
- Soy
- Fish
- Shellfish
- Sesame
- Other allergens

Support dietary labels where verified by the restaurant:

- Vegetarian
- Vegan
- Halal
- Gluten-free
- Dairy-free
- Other configured dietary requirements

Allow customers to disclose allergy information voluntarily.

Show clear warnings when customer preferences conflict with dish information.

Include variation and add-on allergen information.

Ensure kitchen staff receive relevant allergy instructions.

Do not automatically certify a dish as safe based only on incomplete ingredient data.

Clearly indicate unknown allergen information.

Support restaurant-configured cross-contact warnings.

Allergy information must be handled as sensitive customer information.

==================================================
21 — MULTILINGUAL CUSTOMER EXPERIENCE
==================================================

Implement customer-facing language support for:

- English
- Urdu
- Roman Urdu

Translate customer interface elements including:

- Navigation
- Menu controls
- Dish customization labels
- Shopping cart
- Checkout
- Order tracking
- Payment interface
- Service requests
- Notifications
- Feedback
- Error messages

Provide proper RTL layout support for Urdu.

Keep English and Roman Urdu left-to-right.

Support restaurant-provided translated dish names and descriptions.

When a translation is missing, fall back to the original dish information.

Do not fabricate missing translations.

Preserve the selected language during navigation and refresh.

Ensure typography remains readable across all supported languages.

Do not require a paid translation API.

==================================================
22 — CUSTOMER FEEDBACK AND COMPLAINTS
==================================================

Improve the existing Guest Reviews system.

Allow customers to rate:

- Food quality
- Taste
- Service
- Cleanliness
- Ambience
- Value for money
- Overall experience

Support:

- Star ratings
- Written feedback
- Dish-specific feedback
- Optional staff service feedback
- Suggestions
- Complaint submission

Separate private complaints from public reviews.

COMPLAINT MANAGEMENT

Provide statuses:

- Submitted
- Acknowledged
- In Progress
- Resolved
- Closed

Include:

- Complaint reference
- Related order
- Table
- Category
- Description
- Created date
- Assigned staff member
- Resolution notes

Provide an owner or authorized manager interface to manage complaints.

Allow customers to view appropriate resolution updates through authorized access.

Prevent duplicate reward claims.

Preserve existing review reward calculations.

Do not manipulate ratings or suppress legitimate negative feedback.

==================================================
23 — CUSTOMER ENTERTAINMENT AND GAMES
==================================================

Inspect the existing customer Games section.

Improve the current experience while waiting for food.

Preserve existing working games.

Where appropriate, add lightweight original games such as:

- Food Memory Match
- Restaurant Trivia
- Ingredient Guessing
- Food Puzzle

Requirements:

- Mobile-friendly
- Lightweight
- Fast loading
- Optional sound controls
- Pause and resume
- No interference with ordering
- Order status remains accessible
- No mandatory participation

Use original assets and original game designs.

Do not introduce gambling mechanics.

Do not introduce new redeemable financial rewards without existing authorized business rules.

==================================================
24 — CUSTOMER SERVICE INFORMATION
==================================================

Improve the existing Service section.

Include available restaurant information:

- Wi-Fi information
- Opening and closing hours
- Restaurant contact
- Restaurant address
- Available services
- Payment methods
- Restaurant policies
- Customer ordering guide
- Frequently asked questions
- Service request history

Preserve existing Wi-Fi and customer guide functionality.

Support copy actions where appropriate.

Display useful information dynamically from restaurant settings.

==================================================
25 — PROFESSIONAL MOBILE-FIRST NAVIGATION
==================================================

The majority of customers will access the restaurant using mobile phones.

Improve the existing customer-facing navigation.

Preserve all existing functional destinations.

Organize important customer actions clearly.

Recommended primary mobile navigation:

- Menu
- Orders
- Cart
- Rewards
- More

Organize additional functionality inside More or relevant page sections:

- Games
- Feedback
- Service
- Favourites
- Order History
- Preferences

Adapt this recommendation to the existing architecture.

Requirements:

- Sticky navigation where appropriate
- Accessible cart
- Live cart count
- Order status indicator
- Large touch targets
- Safe-area support
- No overlapping buttons
- No hidden content behind floating elements
- Responsive bottom sheets
- Smooth modal behaviour
- Proper mobile keyboard handling
- No horizontal overflow
- Clear loading states
- Professional empty states
- User-friendly error messages

Ensure desktop and tablet layouts also remain polished.

==================================================
26 — CUSTOMER EXPERIENCE DASHBOARD
==================================================

Provide owners and authorized managers with customer experience insights using existing operational data.

Include where available:

- Total customers
- New customers
- Returning customers
- Average order value
- Average visit duration
- Average preparation time
- Average service response time
- Average customer rating
- Pending complaints
- Resolved complaints
- Most requested services
- Most popular dishes
- Customer satisfaction trends

Use actual database records.

Provide date filters:

- Today
- Yesterday
- Last 7 Days
- Last 30 Days
- Custom Range

Integrate this information into the existing Customers & CRM and Reports & Analytics architecture.

Avoid duplicating future Phase 09 advanced business intelligence functionality.

==================================================
27 — OWNER CONFIGURATION AND SETTINGS
==================================================

Add relevant customer experience configuration inside the existing centralized Settings architecture.

Create a Customer Experience settings category or appropriate subsection.

Provide controls for:

- Enable guest ordering
- Enable group ordering
- Group session joining rules
- Maximum group participants
- Enable individual payments
- Enable shared dish splitting
- Enable custom split payments
- Enable customer recommendations
- Enable favourite dishes
- Enable reorder
- Enable customer games
- Enable customer feedback
- Enable complaints
- Enable waiter requests
- Available service request types
- Supported languages
- Default language
- Customer welcome message
- Display preparation time
- Display ingredient information
- Display allergen information
- Receipt preferences
- Customer notification preferences

Use safe defaults.

All configurations must be restaurant-specific.

Respect existing permissions.

Do not introduce duplicate settings sources.

==================================================
28 — EXISTING MODULE INTEGRATION
==================================================

Integrate Phase 06 with existing modules.

ADVANCED POS

- Customer orders
- Shared dining sessions
- Split bill allocation
- Payment confirmation
- Receipt generation

LIVE FLOOR MAP

- Session status
- Active customer count where available
- Table order totals
- Customer service requests
- Payment progress
- Table availability

KITCHEN DISPLAY

- New orders
- Dish customizations
- Allergy instructions
- Special preparation instructions
- Item-level preparation
- Customer-facing status updates

INVENTORY

- Ingredient availability
- Out-of-stock dishes
- Recipe availability
- Existing stock deduction logic

FINANCE

- Payments
- Taxes
- Discounts
- Tips
- Partial settlements
- Refunds
- Existing financial reports

WORKFORCE

- Assigned waiters
- Service requests
- Staff response times
- Relevant assignments
- Existing staff permissions

CUSTOMER CRM

- Customer profiles
- Order history
- Preferences
- Existing loyalty information
- Customer reviews
- Complaints

NOTIFICATIONS

- New orders
- Service requests
- Payment requests
- Complaints
- Relevant staff alerts

Ensure every business event is processed exactly once where applicable using appropriate transactional and idempotency controls.

Do not duplicate inventory deductions, orders, payments, loyalty entries or financial records.

==================================================
29 — SIDEBAR AND NAVIGATION REQUIREMENTS
==================================================

I recently reorganized my complete sidebar.

Do not create unnecessary new sidebar links for Phase 06.

Use existing navigation groups.

Customers & CRM:

- Customers
- Guest Reviews
- Loyalty & Rewards where supported

Organize new customer-related functionality using relevant page-level tabs.

Recommended Customers page tabs:

- Customers
- Customer Profiles
- Order History
- Preferences
- Service History

Recommended Guest Reviews page tabs:

- Reviews
- Complaints
- Suggestions
- Satisfaction

Use the existing Reports & Analytics group for appropriate reporting.

Use centralized Settings for configuration.

Preserve:

- Original sidebar link styling
- Single-open accordion behaviour
- Existing active link design
- Existing icons
- Existing search
- Existing favourites
- Existing breadcrumbs
- Existing collapsed sidebar
- Existing mobile navigation

Do not reintroduce excessive sidebar clutter.

==================================================
30 — REAL-TIME SYNCHRONIZATION
==================================================

Use the existing application-wide real-time synchronization architecture.

Synchronize relevant changes across:

- Customer mobile devices
- Shared group ordering participants
- Owner dashboard
- POS
- Kitchen Display
- Live Floor Map
- Waiter workspace
- Customer CRM
- Payments
- Finance
- Inventory
- Notifications

Examples:

When a customer adds a shared item, authorized participants should receive the update.

When a customer places an order, relevant restaurant dashboards should update.

When a kitchen marks an item ready, the customer should receive the update.

When a waiter acknowledges a request, the customer should see the updated status.

When a payment is confirmed, the remaining balance should update across authorized devices.

Provide automatic recovery after temporary connection loss.

Prevent stale information and duplicate event processing.

Avoid implementing excessive polling intervals.

Preserve manual Refresh actions where appropriate.

Measure actual synchronization latency using independent sessions.

Report measured results honestly.

Do not claim guaranteed millisecond synchronization without evidence.

==================================================
31 — COMPLETE DEMO DATA AND LIVE SIMULATION
==================================================

This is a mandatory requirement.

Integrate every new Phase 06 feature with my existing Demo & Testing workspace.

Create realistic, connected and reusable demo data.

Include:

- Multiple restaurant tables
- Individual dining sessions
- Group dining sessions
- Different customer participants
- Customer profiles
- Favourite dishes
- Customer preferences
- Dietary preferences
- Food allergen information
- Shared carts
- Individual carts
- Customized dishes
- Add-ons
- Active orders
- Pending orders
- Preparing orders
- Ready orders
- Served orders
- Rejected orders
- Cancelled orders
- Partially paid orders
- Fully paid orders
- Individual payments
- Shared payments
- Split bills
- Tips
- Digital receipts
- Service requests
- Completed service requests
- Delayed service requests
- Customer reviews
- Customer complaints
- Resolved complaints
- Customer notifications
- Previous order history
- Reorder scenarios

Include realistic customer-facing examples using synthetic Pakistani restaurant data and PKR currency.

DEMO SIMULATION

Extend the existing demo simulation system with scenarios such as:

- Customer joins a table
- Multiple customers join a group
- Customer adds a shared dish
- Customer customizes an order
- Customer submits an order
- Kitchen starts preparation
- Food becomes ready
- Customer calls waiter
- Waiter acknowledges request
- Customer requests bill
- Multiple customers split payment
- Payment is simulated
- Receipt is generated
- Customer submits review
- Table session ends

Allow practical testing of the complete customer journey.

Demo mode must never:

- Send real emails
- Send real WhatsApp messages
- Charge real payments
- Modify real restaurant records
- Deduct real inventory
- Create real financial transactions
- Consume paid AI services

Preserve complete isolation between demo and real workspaces.

==================================================
32 — BACKUP AND RESTORE INTEGRATION
==================================================

Update the existing backup and restore architecture for every new persistent Phase 06 entity.

Include appropriate business records:

- Customer experience settings
- Customer profiles
- Customer preferences
- Historical dining sessions
- Group ordering history
- Order item allocations
- Payment allocations
- Service requests
- Customer feedback
- Complaints
- Resolution history
- Allergen records
- Dish dietary information
- Existing relevant customer records

Preserve database relationships and historical financial integrity.

Support existing relevant restore modes:

- Merge
- Complete
- Selective
- Move to this account

Ensure restaurant ownership migration respects data ownership and security boundaries.

Do not restore active customer authentication sessions, live session credentials, temporary join codes or expired authorization tokens.

Do not automatically transfer previous owners' personal preferences or credentials.

Review compatibility with older backup files.

Ensure new database entities do not break backup statistics, validation, export or restore.

==================================================
33 — SECURITY AND DATA ISOLATION
==================================================

Implement strong server-side authorization and restaurant isolation.

Protect against:

- Cross-restaurant data access
- Unauthorized table session access
- Unauthorized customer profile access
- Unauthorized receipt access
- Price manipulation
- Discount manipulation
- Duplicate payment submission
- Unauthorized order modification
- Unauthorized service request access

Ensure:

- Secure temporary session identifiers
- Appropriate session expiration
- Server-side validation
- Appropriate request rate limiting
- Safe handling of customer information
- Input sanitization
- Transactional payment allocation
- Safe error handling
- Restricted employee permissions

Never expose sensitive customer data through public endpoints.

Never expose database credentials, API secrets or internal server errors through customer interfaces.

==================================================
34 — TECHNICAL REQUIREMENTS
==================================================

Follow the existing project stack and inspect actual installed versions.

Current architecture includes:

- Next.js App Router
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- NextAuth
- Tailwind CSS
- Lucide React
- Cloudinary
- Gmail SMTP
- pnpm
- Vercel

Reuse existing services, components, validation utilities, APIs and database architecture.

Keep Prisma server-only.

Maintain appropriate server and client boundaries.

Avoid:

- Prisma browser bundling errors
- Missing database table errors
- Hydration mismatches
- Next.js prerendering errors
- Circular imports
- Duplicate API requests
- Duplicate subscriptions
- Unnecessary dependencies
- Excessive component rerenders
- Inconsistent calculations

Optimize customer-facing pages for mobile networks and slower devices.

==================================================
35 — DATABASE SAFETY
==================================================

My existing Neon PostgreSQL database contains valuable restaurant records.

Never reset, delete or overwrite existing business data.

Before changing the Prisma schema:

- Inspect existing models and relationships.
- Reuse existing records where appropriate.
- Identify necessary additional models and fields.
- Use backward-compatible schema changes.
- Preserve existing foreign keys.
- Preserve existing orders.
- Preserve existing payments.
- Preserve existing customer records.
- Preserve existing inventory records.
- Preserve existing finance records.

My project has previously used Prisma db push.

Inspect the actual database migration strategy before selecting an approach.

Provide:

- Prisma schema changes
- Exact database diff
- Required SQL or database synchronization commands
- Explanation of each database change
- Rollback instructions
- Safe deployment instructions

Test database changes against an isolated development database.

Never use:

- prisma migrate reset
- prisma db push --force-reset
- prisma db push --accept-data-loss

Do not modify the live Neon database without my explicit authorization.

Do not leave the application referencing missing database tables after deployment.

Clearly report any pending database synchronization.

==================================================
36 — ANIMATIONS AND USER EXPERIENCE
==================================================

Preserve and improve my existing animation system.

Add professional animations where appropriate:

- Menu card entrance
- Category transitions
- Add-to-cart feedback
- Cart quantity changes
- Favourite toggle
- Modal transitions
- Mobile bottom sheets
- Order confirmation
- Order status timeline
- Service request status
- Payment confirmation
- Receipt appearance
- Notification transitions
- Loading skeletons

Animations should be smooth and lightweight.

Avoid unnecessary delays during ordering and payment.

Respect reduced-motion preferences.

Maintain usable loading states during slow network conditions.

==================================================
37 — COMPLETE PRACTICAL TESTING
==================================================

Perform actual functional and integration testing.

Test the complete customer journey.

SCENARIO 01

A customer scans a QR code, browses the menu, customizes a dish, places an order, tracks preparation, receives food, pays and downloads a receipt.

SCENARIO 02

Four customers join the same table from four independent sessions, add individual dishes, share items and split their bill.

SCENARIO 03

Two customers attempt to pay for the same remaining balance simultaneously.

Verify that duplicate payment is prevented.

SCENARIO 04

A selected dish becomes unavailable before order submission.

Verify customer notification and safe cart recovery.

SCENARIO 05

A customer submits an allergy preference and selects a conflicting dish.

Verify clear warnings and relevant kitchen instructions.

SCENARIO 06

A customer requests a waiter.

A waiter acknowledges and completes the request.

Verify live updates on both devices.

SCENARIO 07

A customer submits a complaint.

An authorized manager reviews and resolves it.

SCENARIO 08

A customer returns and reorders a previous order containing changed prices or unavailable items.

SCENARIO 09

A dining session ends and a new customer scans the same table QR.

Verify that previous customer information is inaccessible.

SCENARIO 10

A customer temporarily loses internet connectivity and reconnects.

Verify correct session recovery and duplicate prevention.

SCENARIO 11

Test English, Urdu and Roman Urdu.

Verify RTL layout and translated customer interface.

SCENARIO 12

Run complete demo scenarios.

Confirm no external messages or real transactions occur.

SCENARIO 13

Export a backup and restore it into an isolated test workspace.

Verify Phase 06 relationships and historical records.

SCENARIO 14

Verify POS, inventory and finance integrations.

Confirm that orders, stock deductions, payments and financial entries are recorded correctly without duplication.

SCENARIO 15

Verify existing Phase 01 through Phase 05 functionality for regressions.

RESPONSIVE TESTING

Test at minimum:

- 320px
- 375px
- 390px
- 430px
- 768px
- 1024px
- 1366px
- 1920px

Run available project checks:

- Prisma validation
- TypeScript checks
- ESLint
- Unit tests
- Integration tests
- End-to-end tests
- Production build

Add relevant automated regression tests.

Use actual browser testing tools where available.

Do not claim tests passed unless they were executed.

==================================================
38 — FINAL IMPLEMENTATION REPORT
==================================================

After completing Phase 06, provide a detailed implementation report.

Include:

1. Existing customer experience audit.
2. Features already available before implementation.
3. Existing features improved.
4. Newly implemented features.
5. Customer-facing routes.
6. Owner-facing management features.
7. Shared ordering architecture.
8. Split bill calculation verification.
9. Real-time synchronization results.
10. Customer session isolation.
11. Inventory integration.
12. Finance integration.
13. POS integration.
14. Workforce integration.
15. Customer CRM integration.
16. Demo data and simulation.
17. Backup and restore integration.
18. Prisma schema changes.
19. Required database synchronization.
20. Files created and modified.
21. Dependencies added.
22. Automated test results.
23. Practical browser testing results.
24. Mobile responsiveness results.
25. Production build results.
26. Remaining issues and limitations.
27. Manual testing instructions.

Create a Phase 06 implementation document inside the project for a subsequent independent code review.

For every major requirement, clearly indicate:

- Already working
- Implemented
- Improved
- Tested
- Partially completed
- Blocked
- Not tested

Provide screenshots where available.

==================================================
FINAL IMPORTANT INSTRUCTIONS
==================================================

Implement Phase 06 completely in my existing TableOS project.

Preserve my original software design.

Preserve my existing customer-facing functionality.

Preserve existing database records.

Preserve all existing permissions.

Preserve my newly organized sidebar.

Preserve existing real-time synchronization.

Preserve existing financial calculations.

Preserve existing inventory calculations.

Preserve existing POS functionality.

Preserve existing staff and workforce functionality.

Preserve demo workspace isolation.

Preserve backup and restore functionality.

Do not create unnecessary sidebar links.

Do not introduce fake data outside demo mode.

Do not create non-functional buttons or placeholder pages.

Do not require paid AI services.

Do not make real payments or send external customer messages during development.

Do not start Phase 07.

Do not commit, push or deploy without my explicit instruction.

Divide the implementation internally into manageable stages, maintain a progress checklist and continue through all stages.

If one external dependency is blocked, complete all independent functionality before reporting the blocker.

Inspect first, implement thoroughly, test practically and provide an honest completion report.

The final result should provide a professional, premium, reliable and enjoyable customer dining experience while remaining consistent with my existing TableOS software.