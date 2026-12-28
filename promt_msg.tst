PHASE 04 — ADVANCED RESTAURANT POS (POINT OF SALE) SYSTEM

Project: Digital Restaurant / TableOS

Act as a senior full-stack software engineer, restaurant
POS system architect, database engineer and professional
UI/UX designer.

Implement a complete, production-quality Restaurant
Point of Sale (POS) system inside my existing TableOS
restaurant management software.

The POS must allow restaurant cashiers, managers and
authorized staff to efficiently create, manage, process
and complete customer orders directly from the counter.

This must be a fully functional POS system with actual
frontend, backend, database integration and business logic.

The system should be fast, intuitive, touchscreen-friendly,
responsive and suitable for everyday restaurant operations.

==================================================
01. EXISTING APPLICATION AND PREVIOUS PHASES
==================================================

The following development phases have already been
worked on:

Phase 01:
System Audit, Stability and Smart Dining Sessions.

Phase 02:
Smart Inventory and Supplier Management.

Phase 02.5:
Demo Workspace, Demo Data and Live Simulation.

Phase 03:
Finance, Accounting, Expenses and Profit Management.

Before implementing Phase 04, inspect the actual existing
codebase and previous phase documentation.

Review:

- Prisma schema
- Database relationships
- Existing restaurant management
- Customer QR ordering
- Tables and floor map
- Dining sessions
- Menu and combos
- Kitchen Display
- Kitchen stations
- Orders
- Payments
- Split bills
- Refunds
- Digital receipts
- Customers and CRM
- Loyalty points
- Inventory management
- Recipe management
- Finance and accounting
- Cash drawer management
- Staff roles and permissions
- Shift management
- Notification system
- Real-time synchronization
- Demo Workspace
- Backup and restore

Reuse existing business services and database models.

Do not create duplicate ordering, payment, inventory,
customer or accounting systems.

Previous Prisma browser bundling errors and missing
DemoWorkspace database table issues have been resolved.

Preserve these fixes.

Keep all database-dependent operations server-side.

==================================================
02. DESIGN SYSTEM — EXTREMELY IMPORTANT
==================================================

My existing TableOS application already has an established
design system.

You must strictly follow my existing software's design,
layout and branding.

Inspect existing dashboard pages and reusable components
before designing the POS interface.

Preserve:

- Original TableOS logo
- Existing restaurant branding
- Existing typography
- Warm background colors
- Orange accent colors
- Existing button designs
- Existing card designs
- Border radius
- Shadows
- Borders
- Input fields
- Dropdowns
- Icons
- Modals
- Header
- Sidebar
- Footer
- Light mode
- Dark mode
- Existing animation system

Do not introduce an unrelated visual design.

The POS screen may use a specialized operational layout
for faster billing while maintaining the existing
TableOS design language.

The interface should look premium, organized, modern
and professional.

Prioritize:

- Minimum clicks
- Fast product selection
- Clear pricing
- Large touch targets
- Readable typography
- Efficient screen utilization
- Simple transaction processing
- Accessible keyboard navigation

Avoid unnecessary decorative elements that slow down
restaurant operations.

==================================================
03. POS NAVIGATION
==================================================

Add a dedicated sidebar navigation link named:

Point of Sale

Place it inside the existing Service navigation group.

Suggested route:

/dashboard/pos

Use an appropriate Lucide icon.

Support:

- Existing active link indicator
- Sidebar collapse and expand
- Existing hover animations
- Existing page transition loader
- Permission-based visibility
- Global search integration
- Quick actions integration

Allow authorized cashiers to access POS directly after
login when configured as their default workspace.

==================================================
04. PROFESSIONAL POS SCREEN LAYOUT
==================================================

Create a dedicated professional POS workspace.

DESKTOP LAYOUT

Divide the main POS interface into two primary sections.

LEFT SECTION — Approximately 65%

- Product search
- Barcode scanner input
- Menu category navigation
- Product filters
- Favourite products
- Frequently ordered products
- Product cards
- Product availability
- Menu images
- Product prices
- Quick add controls

RIGHT SECTION — Approximately 35%

- Current order number
- Order type
- Customer information
- Table selection
- Selected products
- Quantity controls
- Item customization
- Order notes
- Discounts
- Tax
- Service charges
- Tip
- Delivery charges
- Subtotal
- Grand total
- Hold Order
- Send to Kitchen
- Checkout

The cart should support independent scrolling.

Keep the checkout total and primary actions accessible
without scrolling through the entire cart.

Provide a distraction-free fullscreen POS mode.

Allow switching between normal dashboard mode and
fullscreen mode without losing the current order.

Prevent accidental loss of unsaved orders.

==================================================
05. PRODUCT SEARCH AND MENU CATEGORIES
==================================================

Implement instant product search.

Support searching by:

- Product name
- Category
- Product code
- SKU
- Barcode
- Available aliases where supported

Include category controls:

- All Items
- Favourites
- Frequently Ordered
- Recently Added
- Existing restaurant menu categories

Category navigation should be responsive and easily
scrollable on touchscreen devices.

Provide filters for:

- Available products
- Unavailable products
- Combo deals
- Discounted products
- Vegetarian products
- Featured products

Use actual menu records from the existing database.

==================================================
06. PROFESSIONAL PRODUCT CARDS
==================================================

Each product card should display:

- Product image
- Product name
- Selling price
- Availability indicator
- Preparation time where appropriate
- Favourite button
- Quick Add button
- Selected quantity indicator

Include relevant product badges:

- Popular
- New
- Discount
- Combo
- Low Stock
- Out of Stock
- Unavailable

Clicking a simple product should immediately add it
to the cart.

Products with required variants or customization should
open a product customization modal.

Use smooth hover and click animations.

Prevent unavailable products from being added unless
an explicitly authorized override exists.

==================================================
07. PRODUCT CUSTOMIZATION
==================================================

Integrate with existing menu customization functionality.

Support:

- Different sizes
- Product variants
- Extra toppings
- Add-ons
- Extra cheese
- Extra sauces
- Combo customization
- Ingredient removal
- Spice level
- Special cooking instructions
- Customer notes
- Quantity selection

Dynamically calculate the updated price.

Example:

Chicken Burger              PKR 650
Extra Cheese                PKR 80
Extra Sauce                 PKR 30
Large Fries                 PKR 200

Total                       PKR 960

Validate required selections and customization limits
on both frontend and backend.

Preserve customization information throughout:

- Cart
- Order
- Kitchen ticket
- Receipt
- Inventory consumption
- Financial calculations

==================================================
08. MULTIPLE ORDER TYPES
==================================================

Support the following order types:

1. Dine-in
2. Takeaway
3. Delivery
4. Walk-in Quick Sale
5. Advance Order
6. Existing Table Order

DINE-IN

- Select dining zone.
- Select table.
- Show table capacity.
- Display existing dining session.
- Add guest count.
- Assign waiter.
- Add items to existing authorized sessions.

TAKEAWAY

- Optional customer name.
- Optional phone number.
- Pickup time.
- Takeaway token number.
- Packaging charges where configured.

DELIVERY

- Customer information.
- Phone number.
- Delivery address.
- Delivery charges.
- Delivery instructions.
- Rider assignment.
- Payment method.
- Estimated delivery time.

WALK-IN QUICK SALE

- Immediate billing.
- No mandatory customer registration.
- Minimum required steps.

ADVANCE ORDER

- Scheduled date.
- Scheduled time.
- Customer information.
- Deposit payment.
- Outstanding balance.
- Kitchen scheduling.

Use existing order and dining session lifecycle rules.

==================================================
09. LIVE TABLE AND FLOOR MAP INTEGRATION
==================================================

Integrate POS with the existing Live Floor Map.

Allow cashiers to select tables visually.

Display actual table statuses:

- Available
- Occupied
- Reserved
- Cleaning
- Temporarily unavailable

Show:

- Table number
- Seating capacity
- Guest count
- Current bill amount
- Occupied duration
- Assigned waiter
- Existing orders

Support authorized actions:

- Open dining session
- Add items to existing table
- Transfer order to another table
- Merge compatible tables
- Separate bills
- Change assigned waiter
- View current table bill
- Complete payment
- Request table cleaning

Prevent conflicting table assignments.

Existing customer QR orders must appear in POS without
creating duplicate orders.

==================================================
10. ADVANCED CART MANAGEMENT
==================================================

Allow cashiers to:

- Add products
- Increase quantity
- Decrease quantity
- Remove products
- Edit customization
- Add notes
- Duplicate items
- Clear draft cart
- Apply authorized discounts
- Assign items to guests
- Move items between compatible bills

Display:

- Product name
- Selected variants
- Add-ons
- Unit price
- Quantity
- Item total
- Item discount
- Preparation status

Clearly distinguish:

- Draft items
- Items already sent to kitchen
- Preparing items
- Ready items
- Served items
- Cancelled items

Items already sent to the kitchen must follow an
authorized cancellation or modification workflow.

Do not silently remove previously submitted kitchen items.

==================================================
11. HOLD AND RESUME ORDERS
==================================================

Implement a professional Hold Order feature.

Allow cashiers to:

- Hold an unfinished order.
- Enter an optional reference.
- Save customer information.
- Resume a held order.
- Search held orders.
- Transfer authorized held orders.
- Cancel held orders with appropriate permissions.

Display:

- Order reference
- Customer name
- Order type
- Total amount
- Held duration
- Staff member
- Table number

Persist held orders in the database.

Held orders must survive:

- Browser refresh
- Application restart
- Authorized device switching
- Temporary connectivity interruption after persistence

Holding a draft must not automatically generate revenue,
consume inventory or create kitchen tickets.

==================================================
12. DISCOUNTS AND PROMOTIONS
==================================================

Support:

- Percentage discounts
- Fixed amount discounts
- Individual item discounts
- Entire bill discounts
- Promotional codes
- Existing combo deals
- Customer loyalty rewards
- Membership discounts where available

Provide configurable rules:

- Maximum discount percentage
- Maximum discount amount
- Eligible products
- Minimum order value
- Discount expiry
- Manager approval thresholds
- Discount stacking restrictions

Require a reason for manual discounts where configured.

Record:

- Original amount
- Discount amount
- Staff member
- Approval details
- Date and time

Ensure discounts are correctly reflected in receipts,
finance, reports and loyalty calculations.

==================================================
13. ADVANCED CHECKOUT SYSTEM
==================================================

Create a professional checkout modal or dedicated
checkout panel.

Display a clear financial breakdown:

- Item count
- Subtotal
- Discounts
- Loyalty discount
- Tax
- Service charges
- Packaging charges
- Delivery charges
- Tips
- Previous payments
- Outstanding amount
- Grand total

Support the existing payment methods:

- Cash
- Debit Card
- Credit Card
- JazzCash
- Easypaisa
- Bank Transfer
- Other configured methods

Support:

- Full payment
- Partial payment
- Mixed payment
- Split bill
- Customer deposit
- Authorized credit sale

Provide a touchscreen-friendly numeric keypad.

Include quick payment amount buttons.

For PKR, support useful denominations:

- PKR 10
- PKR 20
- PKR 50
- PKR 100
- PKR 500
- PKR 1,000
- PKR 5,000

Include an Exact Amount button.

Automatically calculate cash change.

Example:

Total Bill: PKR 2,730
Cash Received: PKR 3,000
Change Returned: PKR 270

Prevent accidental duplicate payment submissions.

All authoritative payment calculations must happen
on the server.

Do not mark an external payment successful without
the required confirmation or authorized manual
verification.

==================================================
14. ADVANCED SPLIT BILL SYSTEM
==================================================

Integrate with existing split bill functionality.

Support:

- Equal bill splitting
- Custom amount splitting
- Percentage splitting
- Item-based splitting
- Guest-based splitting
- Mixed payment methods

Example:

Total Bill: PKR 4,500

Guest 1 pays Cash: PKR 1,500
Guest 2 pays Card: PKR 2,000
Guest 3 pays JazzCash: PKR 1,000

Remaining Balance: PKR 0

Display each guest's payment status.

Correctly distribute:

- Discounts
- Tax
- Service charges
- Shared items
- Tips
- Rounding differences

Prevent overcharging or charging the same item twice.

An outstanding bill must remain visible until settled
or handled through an authorized credit workflow.

==================================================
15. KITCHEN DISPLAY AND KOT INTEGRATION
==================================================

Integrate directly with the existing Kitchen Display.

When an order is submitted:

- Create the appropriate kitchen tickets.
- Route items to assigned kitchen stations.
- Notify relevant kitchen staff.
- Preserve all customization and notes.
- Display order type.
- Display table or token number.
- Display order creation time.

Example:

Chicken Burger → Main Kitchen
Chicken Tikka → Grill Station
Mango Shake → Bar & Beverages
Chocolate Cake → Dessert Station

Support:

- Send to Kitchen
- Send Additional Items
- Reprint Kitchen Ticket
- Authorized item cancellation
- Preparation status tracking
- Ready notification
- Served confirmation

Additional items must generate only the necessary
new kitchen instructions.

Never duplicate kitchen tickets for previously
submitted items.

Support Kitchen Order Ticket printing.

==================================================
16. INVENTORY INTEGRATION — PHASE 02
==================================================

Fully integrate POS with existing inventory management.

Use the existing inventory reservation and consumption
business rules.

Verify:

- Stock availability
- Ingredient requirements
- Recipe quantities
- Product variants
- Add-ons
- Combo deals
- Packaging
- Ingredient substitutions

When an order is approved, reserve appropriate stock
according to existing rules.

When preparation begins, consume ingredients exactly
once according to existing inventory logic.

Handle cancellations correctly.

Release unused reservations.

Do not return consumed ingredients to available stock
unless an authorized, valid adjustment applies.

Record applicable wastage.

Automatically update product availability when required
ingredients become unavailable.

Prevent two simultaneous cashiers from overselling
limited inventory.

==================================================
17. FINANCE INTEGRATION — PHASE 03
==================================================

Integrate with the existing Finance and Accounting
system.

Every completed POS transaction must correctly affect
the relevant existing financial records.

Integrate:

- Sales revenue
- Customer collections
- Cash accounts
- Bank accounts
- Digital wallets
- Payment clearing accounts
- Tax liabilities
- Tips payable
- Discounts
- Refunds
- Cost of goods sold
- Gross profit
- Net profit reporting
- Cash drawer
- Daily Z-Report
- Transaction history

Never create a second independent accounting engine.

Never record the same sale twice.

Never treat supplier payments as a second ingredient
expense.

Use precise monetary calculations.

Maintain consistency between:

- POS receipts
- Existing Orders page
- Payments page
- Finance Dashboard
- Profit & Loss Report
- Daily Z-Report
- Inventory consumption

==================================================
18. CASHIER SHIFT AND CASH DRAWER
==================================================

Integrate with existing shift and cash drawer management.

Display:

- Current cashier
- Employee ID
- Current shift
- Shift duration
- Assigned cash drawer
- Opening balance
- Cash transaction count
- Current authorized cash summary

Support:

- Open shift
- Open cash drawer
- Cash in
- Cash out
- Record authorized withdrawals
- Cash reconciliation
- Close cash drawer
- Close shift

Prevent unauthorized cash transactions.

Require reasons for cash adjustments.

Provide shift closing summaries and printable reports.

Do not expose confidential restaurant profit information
to unauthorized cashiers.

==================================================
19. REFUNDS, VOIDS AND CANCELLATIONS
==================================================

Create a controlled refund and cancellation workflow.

Support:

- Cancel draft order
- Void an authorized item
- Cancel submitted order
- Full refund
- Partial refund
- Item-based refund
- Payment reversal where supported

Require:

- Refund reason
- Original transaction reference
- Responsible employee
- Manager approval where configured
- Refund amount
- Refund method
- Timestamp

Ensure appropriate updates to:

- Orders
- Payments
- Accounting records
- Cash drawer
- Loyalty points
- Inventory
- Kitchen tickets
- Customer history
- Reports

Prevent refunds exceeding the remaining refundable amount.

Prevent duplicate refunds.

Do not delete original financial history.

==================================================
20. PROFESSIONAL RECEIPT SYSTEM
==================================================

Integrate with existing digital receipt functionality.

Support:

- 58mm thermal receipts
- 80mm thermal receipts
- Standard A4 printing
- PDF download
- Email receipt
- WhatsApp receipt where configured
- Duplicate receipt printing
- Kitchen Order Ticket printing

Receipt information:

- Restaurant logo
- Restaurant name
- Address
- Contact details
- Tax registration information where configured
- Receipt number
- Order number
- Table number
- Token number
- Order type
- Cashier name
- Date and time
- Customer information where appropriate
- Item names
- Quantities
- Unit prices
- Add-ons
- Subtotal
- Discount
- Tax
- Service charges
- Delivery charges
- Tip
- Grand total
- Amount paid
- Remaining balance
- Payment methods
- Cash received
- Change returned
- Thank-you message
- Feedback QR code where available

Use professional column alignment.

Ensure values never overlap on narrow thermal receipts.

Provide print preview.

Clearly mark reprinted receipts as duplicate copies.

Never create a new payment when reprinting a receipt.

Use browser-compatible printing by default.

Document any additional hardware or local print bridge
required for automatic printing and physical cash drawer
control.

==================================================
21. BARCODE SCANNER SUPPORT
==================================================

Implement barcode-based product selection.

Support:

- Product barcode
- SKU
- USB keyboard-style barcode scanners
- Manual barcode entry
- Optional camera-based scanning where supported

Automatically add matching available products.

Handle:

- Unknown barcode
- Unavailable item
- Duplicate barcode configuration
- Products requiring customization

Repeated intentional scans should increase quantity.

Avoid duplicate additions caused by a single scan event.

Do not interfere with typing in other input fields.

==================================================
22. CUSTOMER AND LOYALTY INTEGRATION
==================================================

Integrate POS with existing CRM and loyalty systems.

Allow cashiers to:

- Search customers
- Create a new customer
- Select an existing customer
- Continue as guest
- View authorized customer information
- View loyalty balance
- Redeem eligible loyalty points
- Apply eligible rewards
- Update permitted contact information

Automatically update customer purchase history and
loyalty transactions after qualifying sales.

Do not award duplicate loyalty points.

Reverse relevant points after eligible refunds.

Do not require customer registration for ordinary
quick sales.

==================================================
23. CUSTOMER-FACING DISPLAY
==================================================

Create an optional customer-facing POS display.

Allow opening it in a separate browser window or device.

Display:

- Restaurant logo
- Welcome message
- Current order items
- Quantities
- Product prices
- Discounts
- Tax
- Charges
- Grand total
- Payment status
- Change returned
- Thank-you message

Synchronize the display with the assigned POS terminal.

Use secure, restricted display sessions.

Never expose:

- Internal financial reports
- Employee credentials
- Other customer orders
- Private customer information
- Inventory costs
- Restaurant profit

Automatically clear completed customer information.

==================================================
24. POS ORDER HISTORY
==================================================

Create a searchable transaction and order history.

Display:

- Order number
- Receipt number
- Customer
- Table
- Order type
- Cashier
- Payment method
- Total amount
- Payment status
- Order status
- Date and time

Support:

- Today's orders
- Previous orders
- Held orders
- Unpaid orders
- Completed orders
- Cancelled orders
- Refunded orders

Allow authorized actions:

- View details
- Resume order
- Reorder items
- Print receipt
- Download receipt
- Resend receipt
- Process refund

Provide filters, sorting and pagination.

==================================================
25. KEYBOARD SHORTCUTS
==================================================

Add configurable keyboard shortcuts for common actions.

Suggested shortcuts:

F2 — Focus product search
F3 — Customer selection
F4 — Hold order
F6 — Held orders
F7 — Discount
F8 — Send to kitchen
F9 — Checkout
F10 — Print receipt
Escape — Close active modal
Enter — Confirm appropriate action

Avoid browser shortcut conflicts.

Do not trigger financial actions accidentally while
typing inside input fields.

Provide a keyboard shortcut help dialog.

Require appropriate confirmation for sensitive actions.

==================================================
26. REAL-TIME SYNCHRONIZATION
==================================================

Integrate POS with the existing real-time infrastructure.

Synchronize:

- POS terminals
- Owner Dashboard
- Waiter Dashboard
- Kitchen Display
- Customer QR ordering
- Live Floor Map
- Orders
- Payments
- Finance
- Inventory
- Customer-facing display
- Notifications

When a customer places an order through QR, authorized
POS terminals should receive the appropriate update.

When a cashier completes payment, all relevant authorized
screens should update automatically.

Target sub-second updates under normal conditions.

Test using multiple independent browser sessions.

Measure actual synchronization latency.

Prevent duplicate subscriptions, excessive polling and
unnecessary full-page reloads.

Include manual Refresh functionality.

==================================================
27. NETWORK FAILURE AND RECOVERY
==================================================

Handle temporary connection problems gracefully.

Implement:

- Connection status indicator
- Safe draft recovery
- Retry functionality
- Unsaved order protection
- Duplicate transaction prevention
- Payment status reconciliation
- Clear error messages

If payment confirmation is uncertain, display a pending
verification state until the authoritative status is known.

Never silently mark an unsuccessful or unconfirmed
payment as completed.

Do not implement the entire Phase 11 offline architecture
during this phase.

Prepare compatible integration points for future offline
support.

==================================================
28. POS SETTINGS
==================================================

Create a dedicated POS Settings section.

Allow authorized owners to configure:

- Default order type
- Default payment method
- Default POS layout
- Product card size
- Show or hide product images
- Show preparation time
- Show stock indicators
- Favourite products
- Automatic receipt preview
- Receipt paper width
- Kitchen ticket printing preference
- Customer-facing display
- Barcode scanning
- Keyboard shortcuts
- Discount limits
- Supervisor approvals
- Cash drawer requirements
- Receipt branding
- Takeaway token numbering
- Tax and service charge preferences through existing
  financial settings

Persist settings per restaurant.

Do not duplicate existing global settings.

==================================================
29. ROLE-BASED ACCESS AND SECURITY
==================================================

Integrate with the existing Team & Roles system.

OWNER

- Complete POS access.
- Refund approval.
- Discount approval.
- POS settings.
- All transaction reports.

MANAGER

- Authorized POS operations.
- Approval workflows.
- Authorized refunds.
- Transaction review.

CASHIER

- Create orders.
- Process authorized payments.
- Print receipts.
- Hold and resume orders.
- Manage assigned cash drawer.
- Restricted discounts.

WAITER

- Create permitted table orders.
- Add items to assigned tables.
- Submit orders to kitchen.
- View authorized dining information.

KITCHEN STAFF

- Access relevant kitchen tickets.
- Update preparation statuses.

ACCOUNTANT

- Review authorized financial transactions and
  reconciliation information.

Provide granular permissions for:

- POS access
- Apply discounts
- Process refunds
- Cancel orders
- Void items
- Transfer tables
- Merge bills
- Open cash drawer
- Close cash drawer
- Reprint receipts
- View transaction history
- Modify POS settings

Enforce all permissions on the server.

Maintain restaurant and user isolation.

==================================================
30. COMPLETE DEMO SYSTEM INTEGRATION — MANDATORY
==================================================

Extend the existing Phase 02.5 Demo Workspace and
Live Restaurant Simulation.

Every POS feature must include realistic demo data and
testing scenarios.

Generate:

- Demo POS terminals
- Demo cashier accounts
- Open cashier shifts
- Closed cashier shifts
- Cash drawer sessions
- Dine-in orders
- Takeaway orders
- Delivery orders
- Walk-in sales
- Held orders
- Advance orders
- Split bills
- Mixed payments
- Discounts
- Loyalty redemptions
- Partial payments
- Refunds
- Cancelled orders
- Kitchen tickets
- Digital receipts
- Cash reconciliation differences

Add one-click POS testing scenarios:

- Open Cashier Shift
- Quick Cash Sale
- Large Dine-In Order
- Existing QR Table Order
- Busy Takeaway Counter
- Delivery Order
- Mixed Payment
- Split Bill
- Customer Loyalty Redemption
- Manager Discount Approval
- Out-of-Stock Product
- Last Available Ingredient
- Hold and Resume Order
- Partial Refund
- Full Refund
- Failed Payment
- Cash Drawer Shortage
- Cash Drawer Surplus
- Simultaneous Cashiers
- Kitchen Overload
- Rush Hour Simulation

Extend the live simulator to create realistic POS
workflows and associated financial effects.

All demo payments must remain simulated.

Never initiate real payments, external refunds, emails,
WhatsApp messages or production integrations during
demo testing.

Demo reset must safely remove only demo-owned records.

==================================================
31. BACKUP AND RESTORE INTEGRATION
==================================================

Integrate all new POS business records with the existing
backup and restore system.

Include:

- POS orders
- POS order items
- Held orders
- Payment relationships
- Receipt records
- Refund records
- Discount history
- Cash drawer records
- Shift relationships
- POS settings
- Kitchen ticket relationships
- POS audit history

Support applicable existing backup modes:

- Complete encrypted backup
- JSON export
- ZIP export
- Selective restore
- Merge restore
- Complete restore
- Authorized owner migration

Prevent duplicate orders, payments, kitchen tickets,
inventory deductions and financial postings during restore.

Never include reusable authentication credentials or
active terminal pairing secrets in backups.

==================================================
32. ANIMATIONS AND USER EXPERIENCE
==================================================

Use the existing application animation system.

Add:

- Smooth POS page entrance
- Product card hover effects
- Product add-to-cart feedback
- Quantity change animation
- Animated cart totals
- Smooth category transitions
- Button press feedback
- Checkout modal animations
- Payment progress indicators
- Payment success animation
- Loading skeletons
- Smooth toast notifications

Keep operational actions fast.

Do not introduce artificial delays during product
selection, checkout or payment processing.

Respect reduced-motion accessibility preferences.

Avoid replaying page animations during every real-time
update.

==================================================
33. RESPONSIVE DESIGN
==================================================

DESKTOP

- Product grid and cart visible together.
- Efficient use of widescreen layouts.
- Fullscreen POS option.

TABLET

- Large touch targets.
- Responsive product grid.
- Accessible cart controls.
- Landscape and portrait support.

MOBILE

- Responsive product categories.
- Product grid.
- Sticky cart summary.
- Expandable full-screen cart.
- Touch-friendly checkout.
- Accessible numeric keypad.

Prevent horizontal overflow, clipped buttons, overlapping
elements and inaccessible checkout controls.

Ensure the floating AI Assistant does not cover important
POS actions.

==================================================
34. DATABASE AND TECHNICAL SAFETY
==================================================

Use the existing project technologies:

- Next.js App Router
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- Existing authentication
- Existing storage infrastructure
- Existing real-time infrastructure
- Existing UI component system
- Vercel-compatible architecture

My existing database contains important business data.

Do not:

- Reset the database.
- Drop existing tables.
- Remove existing business records.
- Execute destructive schema synchronization.
- Use prisma db push --accept-data-loss.
- Create duplicate business models.
- Expose Prisma Client to browser components.
- Expose database credentials or server secrets.

Inspect how schema changes are currently managed.

Prepare safe, non-destructive migrations or reviewed
schema synchronization scripts.

Provide proposed database changes and rollback
instructions.

Do not apply changes to production without my permission.

==================================================
35. AUTOMATED TESTING
==================================================

Write meaningful automated tests covering:

- Adding products
- Product customization
- Menu pricing
- Quantity changes
- Draft management
- Hold and resume
- Table selection
- Existing QR orders
- Kitchen routing
- Discount calculations
- Tax calculations
- Service charges
- Cash change calculation
- Partial payments
- Mixed payments
- Split bills
- Loyalty redemption
- Refunds
- Cash drawer reconciliation
- Inventory consumption
- Accounting integration
- Simultaneous transactions
- Duplicate request prevention
- Role permissions
- Demo isolation
- Backup and restore

Use deterministic calculation fixtures.

Example:

Item subtotal: PKR 3,000
Discount: PKR 300
Discounted subtotal: PKR 2,700
Tax 5% on discounted subtotal: PKR 135
Service charge 2% on discounted subtotal: PKR 54
Tip: PKR 100

Grand Total: PKR 2,989
Cash Received: PKR 3,000
Change Returned: PKR 11

Verify all calculations exactly.

Use these rates and calculation bases as test fixture
settings only.

Live transactions must follow the restaurant's actual
configured business rules.

==================================================
36. PRACTICAL BROWSER TESTING
==================================================

Use an isolated database and demo workspace.

Practically test the complete POS workflow:

1. Sign in as cashier.
2. Open a cashier shift.
3. Open the POS screen.
4. Select a dining table.
5. Add multiple dishes.
6. Customize a product.
7. Apply an authorized discount.
8. Send the order to kitchen.
9. Verify kitchen tickets.
10. Start food preparation.
11. Verify inventory deductions.
12. Mark food as ready.
13. Serve the order.
14. Split the bill.
15. Process mixed simulated payments.
16. Verify cash change.
17. Generate and preview receipt.
18. Verify payment records.
19. Verify accounting records.
20. Verify dashboard revenue.
21. Verify inventory balances.
22. Verify customer loyalty.
23. Complete table cleaning.
24. Process an authorized refund.
25. Reconcile and close the cashier shift.

Also test:

- Browser refresh
- Multiple cashier sessions
- Simultaneous QR and POS orders
- Temporary network interruption
- Duplicate checkout requests
- Mobile and tablet layouts
- Dark mode and light mode
- Demo reset and regeneration

Run:

pnpm exec prisma validate
pnpm exec prisma generate
pnpm exec tsc --noEmit
pnpm lint
pnpm build

Run applicable automated and integration tests.

Fix all discovered errors.

Check browser console errors, hydration issues,
network failures and server exceptions.

Clearly report any testing that could not be completed.

==================================================
37. IMPLEMENTATION TRACKING
==================================================

Create or update:

- DEVELOPMENT_ROADMAP.md
- PHASE_04_PROGRESS.md
- POS_ARCHITECTURE.md
- POS_TESTING_GUIDE.md
- POS_HARDWARE_SETUP.md

Implement Phase 04 in the following internal stages:

04.1 — Existing system audit and POS architecture.

04.2 — Product selection and cart management.

04.3 — Order types and table integration.

04.4 — Checkout and payment processing.

04.5 — Kitchen, inventory and finance integration.

04.6 — Receipts, printing and barcode support.

04.7 — Customer display and POS settings.

04.8 — Permissions and security.

04.9 — Demo data, simulation and backup integration.

04.10 — Complete testing and optimization.

Track each requirement as:

- Pending
- In Progress
- Implemented
- Tested
- Verified
- Blocked

Continue through all internal stages without requiring
routine approval between them.

Do not stop after completing only the frontend.

==================================================
38. FINAL IMPLEMENTATION REPORT
==================================================

Provide a detailed final report containing:

1. Complete list of implemented features.
2. Files created and modified.
3. Existing services reused.
4. Database schema changes.
5. POS architecture.
6. Payment integration details.
7. Inventory integration details.
8. Finance integration details.
9. Kitchen integration details.
10. Demo data integration.
11. Backup and restore integration.
12. Role-based permissions.
13. Automated test results.
14. Browser testing results.
15. Real-time performance measurements.
16. Hardware requirements.
17. Required environment variables.
18. Remaining limitations.
19. Missing or incomplete functionality.
20. Step-by-step POS usage guide.

Document the implementation clearly so that another
independent engineer can audit and test it afterwards.

Do not claim a feature is working without appropriate
verification.

==================================================
FINAL INSTRUCTIONS
==================================================

Implement the complete Phase 04 POS system.

Preserve my existing application design and previous
development phases.

Do not replace working functionality unnecessarily.

Do not create hardcoded demonstration interfaces.

Implement actual frontend, backend, database integration,
business logic and testing.

Maintain complete restaurant data isolation.

Do not modify production data without permission.

Do not commit, push, switch branches or deploy without
my explicit permission.

Complete Phase 04 only.

Do not automatically begin Phase 05.

Wait for my review after completing implementation.