PHASE 11 — ADVANCED PWA, OFFLINE MANAGEMENT, AUTOMATIC SYNCHRONIZATION AND SMART ORDER NUMBERING

Project: TableOS — Digital Restaurant
Technology: Next.js, React, TypeScript, Prisma, Neon PostgreSQL, Vercel
Package Manager: pnpm

Act as a senior full-stack software architect, PWA engineer, database engineer, offline synchronization specialist and restaurant POS system developer.

Implement a complete, production-oriented Phase 11 inside the existing application.

This phase must improve the restaurant's ability to continue operating during internet interruptions, provide an installable application experience, safely synchronize pending operations and standardize order numbering throughout the software.

Build real working functionality with proper frontend, backend, database integration, error handling and automated testing.

Do not create mock functionality, decorative controls, fake synchronization, simulated success messages or disconnected UI components.


==================================================
1. MANDATORY EXISTING SYSTEM AUDIT
==================================================

Before implementing anything, inspect the complete existing project.

Read the existing architecture, AGENTS.md, development roadmap, relevant documentation, Prisma schema, database scripts and previous phase implementations.

Specifically inspect:

- Authentication and authorization
- Restaurant and workspace isolation
- Staff roles and permissions
- POS order creation
- QR table ordering
- Delivery and takeaway orders
- Kitchen Display System
- Table management
- Payment processing
- Inventory deductions
- Loyalty and rewards
- Customer management
- Finance and accounting
- Existing idempotency protections
- Real-time synchronization
- Backup and restore
- Demo mode
- Existing caching
- Existing PWA or service worker implementation
- Vercel deployment configuration
- Speed Insights and Web Analytics privacy filters
- SEO implementation
- Existing order number generation

Identify reusable functionality and potential conflicts.

Preserve the previous phases and extend the existing architecture.

Do not introduce a second independent database, paid infrastructure or unnecessary external services.

Continue using Neon PostgreSQL as the authoritative central database.

Use browser-side IndexedDB for appropriate offline storage and pending operations.


==================================================
2. INSTALLABLE PROGRESSIVE WEB APPLICATION
==================================================

Convert the existing software into a properly installable Progressive Web Application.

Support compatible environments including:

- Android mobile devices
- Android tablets
- iPhone and iPad
- Windows laptops and desktops
- macOS
- Chrome
- Microsoft Edge
- Safari where supported

Implement:

- Valid web app manifest
- Existing application branding
- Existing restaurant software logo
- Required application icons
- 192x192 and 512x512 icons
- Maskable icons
- Apple touch icons
- Appropriate theme and background colors
- Standalone display mode
- Correct application scope and start URL
- Responsive standalone application layout
- Appropriate mobile safe-area handling
- Service worker registration
- Offline fallback experience
- Compatible application shortcuts for frequent staff actions

Preserve the existing TableOS visual identity.

Do not replace the current logo with a generic icon or placeholder.

Ensure opening the installed application still respects authentication, restaurant selection and staff permissions.

Never embed customer table tokens, confidential parameters or authentication secrets inside the application manifest or shortcuts.


==================================================
3. SMART APPLICATION INSTALLATION EXPERIENCE
==================================================

Add an intelligent installation experience integrated into the existing interface.

Provide:

- Install App button
- Install on Mobile option
- Install on Computer option
- Device-specific installation instructions
- Installation status
- Dismiss and remind later option
- Detection of standalone mode where supported

Place the permanent installation option inside an appropriate existing Settings section.

A compact installation option may also appear in the existing header or profile menu.

Do not create unnecessary sidebar links.

For supported browsers, use the browser's native installation prompt.

For iPhone and iPad, provide clear instructions for using Share and Add to Home Screen where applicable.

If installation is unavailable, explain the reason instead of displaying a broken button.

Avoid repeatedly interrupting users with installation prompts.

Do not show unnecessary installation prompts to customers who are simply scanning a restaurant table QR code.


==================================================
4. INTELLIGENT INTERNET CONNECTION DETECTION
==================================================

Implement a centralized connection management system.

Do not rely exclusively on navigator.onLine.

Verify actual connectivity with a lightweight application health endpoint using reasonable intervals, timeouts and retry behavior.

Detect:

- Online
- Slow connection
- Internet disconnected
- Application server unavailable
- Reconnecting
- Synchronizing
- Synchronization failed

Add a compact connection indicator inside the existing application header.

Suggested states:

Green    Online
Amber    Slow Connection
Orange   Offline Mode
Blue     Synchronizing
Red      Action Required

Show useful information when the indicator is clicked:

- Current connection status
- Last successful synchronization
- Pending operations
- Failed operations
- Operations requiring review
- Last server connection
- Retry synchronization button
- Open Sync Center button

Use the existing application design system.

Avoid excessive polling, unnecessary server requests and repeated notification messages.

Distinguish authentication failures, permission errors and validation errors from genuine connectivity problems.


==================================================
5. OFFLINE POS AND RESTAURANT OPERATIONS
==================================================

Implement carefully controlled offline functionality.

After a successful authenticated online session and initial synchronization, authorized staff should be able to perform selected operations during an internet interruption.

SUPPORTED OFFLINE OPERATIONS

- View previously synchronized menu items
- View cached categories
- View cached prices and modifiers
- Search available cached menu items
- Create new local POS orders
- Add and remove cart items
- Change quantities
- Add order instructions
- Apply previously authorized fixed pricing rules
- Select previously synchronized tables
- Create takeaway orders
- Create pickup orders
- Prepare delivery order drafts
- Save order drafts
- Resume locally saved drafts
- Record provisional cash collections where allowed
- Print provisional kitchen tickets where supported
- Print provisional cash receipts where supported
- View the last synchronized kitchen information
- View the last synchronized floor map
- View the last synchronized active orders

Clearly identify stale information and show when it was last updated.

Every locally saved operation must display its actual synchronization status.

Suggested labels:

- Saved on this device
- Pending Sync
- Synchronizing
- Synced
- Requires Review
- Sync Failed

When an order is created offline, inform staff that it has been saved locally and has not yet reached the central server or other devices.

Do not pretend that the kitchen, waiter, owner or customer has received an offline order.

If a kitchen ticket is printed locally, clearly distinguish manual or locally printed tickets from centrally received tickets.

The system must accurately explain the difference between offline operation on one device and communication between multiple devices.

Do not claim that disconnected devices synchronize instantly without an available communication channel.


==================================================
6. RESTRICTED OFFLINE OPERATIONS
==================================================

For safety, the following operations must require appropriate online server verification:

- Online card payments
- Payment gateway confirmations
- Bank transfer verification
- EasyPaisa and JazzCash verification
- Online refunds
- Loyalty points redemption
- Coupon redemption requiring centralized validation
- Customer OTP verification
- Staff invitation and account creation
- Password and security changes
- Permission changes
- Financial settlements
- Payroll processing
- Final shift closing and Z reports
- Database backup and restoration
- Sensitive administrative operations
- AI requests requiring external services
- WhatsApp and email delivery confirmation
- Delivery OTP verification

Never mark an online transaction as successful while offline.

Never falsely confirm that an email or WhatsApp message was delivered.

Provide clear, friendly explanations whenever an operation requires internet access.

Do not expose technical database errors, SQL filenames, stack traces or internal exceptions to customers.


==================================================
7. OFFLINE CASH PAYMENT SAFETY
==================================================

Implement a controlled provisional cash payment workflow.

When authorized staff receive physical cash during an internet interruption:

- Record the cash collection locally
- Assign a unique operation identifier
- Record the staff member and device
- Preserve the associated local order identifier
- Record the amount and currency
- Record the local creation time
- Display the payment as pending synchronization

Allow an appropriate provisional receipt clearly marked:

OFFLINE RECEIPT — PENDING SYNCHRONIZATION

During synchronization:

- Verify the staff member's current permissions
- Verify the restaurant and shift
- Validate the associated order
- Check whether the payment already exists
- Prevent duplicate payment recording
- Prevent duplicate receipt creation
- Prevent incorrect order settlement
- Preserve the actual collection time
- Record the server synchronization time separately

Handle price changes, closed shifts, cancelled orders, already-paid orders and conflicting balances safely.

If there is a conflict, preserve the original cash record and require authorized review.

Do not silently discard received cash records.

Do not automatically modify the amount of cash physically collected.

Block final shift settlement while unresolved offline cash operations exist.


==================================================
8. LOCAL STORAGE AND DATA PROTECTION
==================================================

Use IndexedDB or an appropriate existing browser database abstraction.

Do not use localStorage as the primary offline transaction database.

Implement structured and versioned local storage for:

- Menu snapshots
- Categories
- Approved pricing information
- Minimal table information
- Local order drafts
- Pending orders
- Provisional cash records
- Synchronization queue
- Synchronization metadata
- Conflict information
- Required device metadata

Protect restaurant and user data.

Every offline record must be scoped appropriately using:

- Restaurant ID
- Authorized user ID
- Device identifier
- Relevant shift or session information
- Branch ID where supported

Never allow one restaurant to access another restaurant's offline records.

Never allow a newly logged-in user to see the previous user's private data.

Do not store:

- Plain-text passwords
- Authentication tokens in the offline queue
- OTP codes
- Payment card details
- API keys
- Database credentials
- Confidential customer complaint notes
- Unnecessary customer personal information

Use an appropriate trusted-device policy, bounded offline authorization and local session locking.

Protect sensitive local records using suitable platform-security measures.

Do not rely on a hardcoded browser encryption key.

Handle:

- Browser storage limits
- Low storage conditions
- Storage write failures
- Database version upgrades
- Interrupted writes
- Browser restarts
- Application restarts
- Corrupted local records

Only show "Saved locally" after the local transaction has actually succeeded.

Warn users before actions that could permanently remove unsynchronized information.

Request persistent browser storage where supported, but do not assume the browser guarantees permanent storage.


==================================================
9. AUTOMATIC SYNCHRONIZATION ENGINE
==================================================

Build a reliable synchronization engine integrated with the existing backend.

Each queued operation should contain the required information, including:

- Unique operation UUID
- Client-generated order UUID where applicable
- Restaurant ID
- Authorized user reference
- Device identifier
- Operation type
- Payload version
- Required business data
- Creation timestamp
- Retry count
- Last attempt timestamp
- Dependencies
- Synchronization status
- Safe error information

Implement:

- Automatic synchronization when connectivity returns
- Automatic synchronization when the app reopens
- Synchronization when the app returns to the foreground
- Manual synchronization
- Retry failed operations
- Exponential backoff with jitter
- Request timeouts
- Dependency-aware processing
- Controlled batch processing
- Duplicate prevention
- Interrupted synchronization recovery
- Recovery after application crashes
- Multi-tab synchronization coordination
- Protection against concurrent queue processing

Use Background Sync where supported.

Provide a reliable foreground fallback for browsers that do not support it.

Do not depend on service-worker background execution while an application is completely closed.

Preserve the correct business operation order.

For example:

1. Create the order.
2. Confirm the authoritative server order.
3. Process dependent provisional cash records.
4. Apply the appropriate inventory effects.
5. Process eligible loyalty and financial effects.
6. Update kitchen and restaurant information.
7. Trigger eligible notifications.
8. Refresh the relevant application screens.

Respect existing transaction boundaries and business rules.

All server-side business effects must be idempotent.

Replaying the same request must never create:

- Duplicate orders
- Duplicate payments
- Duplicate inventory deductions
- Duplicate loyalty points
- Duplicate receipts
- Duplicate accounting entries
- Duplicate customer notifications

If the server processes a request but the connection fails before the response reaches the device, retrying must return the original result safely.


==================================================
10. CONFLICT DETECTION AND RESOLUTION
==================================================

Implement intelligent synchronization conflict detection.

Handle scenarios including:

- Two devices using the same table
- A table becoming unavailable
- An item being removed from the menu
- An item becoming unavailable
- A price changing during offline operation
- Stock becoming insufficient
- An order already being completed
- A payment already being recorded
- A staff member losing permission
- A shift being closed
- A restaurant being suspended
- Multiple devices editing the same order
- An offline kitchen update becoming outdated

Do not silently overwrite newer server data.

Do not silently discard local operations.

Use safe server-side validation, record versions and database transactions where appropriate.

Create a clear conflict review interface for authorized staff.

Display:

- Original local operation
- Current server information
- Reason for the conflict
- Available safe resolution actions
- Person who resolved the conflict
- Resolution date and time

Allow appropriate actions such as:

- Retry
- Review and correct
- Accept current server information
- Reassign table
- Confirm an authorized price adjustment
- Escalate to manager
- Cancel an invalid pending operation with recorded reason

Financial conflicts must receive appropriate authorization and audit history.


==================================================
11. SMART ORDER NUMBERING SYSTEM
==================================================

IMPORTANT EXISTING ORDER NUMBER ISSUE

The existing system currently generates inconsistent order numbers across different order sources.

Examples currently appearing in the application:

ORD-3655ACD349
ORD-9P672S
ORD-90WMES

Replace inconsistent public order number generation for all new orders with one centralized, standardized numbering system.

FINAL REQUIRED FORMAT

ORD-482731
ORD-735194
ORD-291846
ORD-864253
ORD-519372

STRICT REQUIREMENTS

- Prefix must always be ORD-
- Exactly six random numeric digits after the prefix
- No alphabetic characters after ORD-
- No long hexadecimal strings
- No UUID strings displayed as public order numbers
- No sequential numbering
- Generate values from 100000 to 999999
- Use a secure server-side random number generator
- Enforce uniqueness within each restaurant
- Use a database-level unique constraint scoped to the restaurant
- Handle simultaneous order creation safely
- Implement bounded collision retries
- Never rely exclusively on checking availability before insertion
- Never reuse cancelled or deleted order numbers
- Preserve existing internal database IDs
- Preserve historical order numbers and references
- Preserve existing relationships, receipts and financial history

Never generate the public order number by truncating an existing database ID.

Never use the public order number as an authentication credential or as the only mechanism for accessing private order information.

Keep internal UUIDs and public order numbers independent.

IMPORTANT CAPACITY REQUIREMENT

The selected numeric range provides 900,000 possible unique values per restaurant.

Implement appropriate monitoring and early warnings for number-space exhaustion.

Document a safe future expansion strategy.

Do not silently introduce longer order numbers or change the agreed format.

If the available number space approaches exhaustion, provide an explicit administrative warning.

Do not allow infinite generation loops.

CENTRALIZED ORDER NUMBER SERVICE

Use a single shared backend order number generation service across:

- POS orders
- QR table orders
- Waiter orders
- Dine-in orders
- Takeaway orders
- Pickup orders
- Online delivery orders
- Staff-created delivery orders
- Orders generated from approved bookings
- Offline orders during synchronization
- Any other existing order creation flow

Ensure every module uses the same authoritative public order number.

OFFLINE ORDER NUMBER HANDLING

Offline devices cannot independently guarantee that a random public order number is available.

During offline creation:

- Generate a unique internal client UUID.
- Display a clearly marked temporary local reference.
- Example: LOCAL-482731
- Mark it as Pending Sync.
- Preserve the same internal client UUID across retries.

When synchronization succeeds:

- Generate the permanent six-digit public order number on the server.
- Store the mapping between the temporary and permanent reference.
- Update all dependent local records.
- Preserve the original temporary reference for reconciliation.
- Ensure retries return the same permanent order number.
- Do not create a second order.

If a provisional receipt was printed, allow staff to search for its temporary reference after synchronization.

Never silently change a permanently assigned public order number.


==================================================
12. FIX INCORRECT TABLE LABELS FOR DELIVERY ORDERS
==================================================

IMPORTANT USER-REPORTED ISSUE

The current Orders page incorrectly displays:

ORD-3655ACD349    Table DELIVERY

This is incorrect because delivery orders are not physical restaurant tables.

Audit the complete order type and fulfillment implementation.

Create a centralized order source and fulfillment display helper.

REQUIRED DISPLAY FORMAT

Dine-in order:
ORD-482731     Table T-08

VIP table order:
ORD-735194     Table VIP-02

Delivery order:
ORD-291846     Delivery

Takeaway order:
ORD-864253     Takeaway

Pickup order:
ORD-519372     Pickup

Never display:

- Table DELIVERY
- Table TAKEAWAY
- Table PICKUP
- Table null
- Table undefined
- Table DELIVERY-01
- Table Table T-08

Only display the Table prefix when the order belongs to a genuine physical restaurant table.

Determine the correct display using authoritative order type, fulfillment type and actual table relationships.

Do not rely solely on fragile string replacement.

If the existing database uses internal virtual tables for delivery or takeaway orders, preserve compatibility while preventing those placeholders from appearing as physical tables.

Ensure virtual tables do not incorrectly affect:

- Physical table counts
- Table occupancy
- Available tables
- Floor map
- Table cleaning
- Reservation availability
- Table turnover calculations
- Physical table reporting

Audit historical records without modifying their original business data.


==================================================
13. ORDER TYPE BADGES AND STATUS CORRECTIONS
==================================================

Improve order identification using consistent compact badges and existing Lucide icons.

Suggested badges:

Dine-in     Existing orange theme
Delivery    Blue
Takeaway    Purple
Pickup      Teal

Maintain readable colors in both light and dark mode.

Use consistent icons where appropriate:

- Physical table icon
- Delivery truck or bike icon
- Shopping bag icon
- Package icon

Separate order fulfillment type from order creation source.

A QR order may be a dine-in order.
A manually created POS order may be a delivery order.

Do not confuse the ordering channel with the fulfillment method.

Also audit the current order statuses.

The screenshot currently shows a delivery order marked "Served".

Ensure delivery orders display appropriate delivery lifecycle information when available.

Dine-in order flow:

Pending Approval
Approved
Preparing
Ready
Served
Completed

Delivery order flow:

Pending Approval
Approved
Preparing
Ready for Dispatch
Rider Assigned
Out for Delivery
Delivered
Completed

Takeaway and pickup flow:

Pending Approval
Approved
Preparing
Ready for Pickup
Collected
Completed

Respect the existing Phase 08 delivery workflow and existing database state transitions.

Keep kitchen preparation status, payment status and delivery fulfillment status independent.

Do not mark an order as Delivered simply because the kitchen has completed preparation.

Do not invent a new delivery state when the existing data does not confirm it.


==================================================
14. APPLY ORDER FIXES THROUGHOUT THE APPLICATION
==================================================

Apply the standardized order display and fulfillment labels throughout all relevant modules.

Inspect:

- Orders cards
- Orders list
- Active orders
- Pending approval
- Order history
- Order details
- Order search
- Global search
- POS
- Kitchen Display System
- Kitchen tickets
- Waiter dashboard
- Delivery dashboard
- Rider dashboard
- Cashier
- Payment history
- Customer order history
- Customer order tracking
- CRM
- Complaints
- Loyalty history
- Restaurant dashboard
- Notifications
- Activity logs
- Printed bills
- KOT printing
- Thermal receipts
- Email receipts
- WhatsApp messages
- PDF invoices
- CSV exports
- Excel exports
- Analytics and reporting

Ensure the same order never displays different public order numbers across different screens.

Retain backward-compatible search for historical order numbers.

Update search to support:

- ORD-482731
- 482731
- Historical order numbers
- Authorized temporary offline references

Review all existing validation patterns and remove assumptions that only legacy alphanumeric order numbers are valid.


==================================================
15. MOBILE ORDER CARD IMPROVEMENTS
==================================================

Review the mobile Orders page carefully.

The existing long order number and incorrect Table DELIVERY badge cause unnecessary wrapping and poor alignment.

Improve the mobile order card header.

Preferred layout:

ORD-482731      Delivery      Approved
32m ago · Customer Name

Or use an intentionally responsive two-row layout when necessary.

Requirements:

- Order number must remain clearly readable.
- Order type badge must remain visible.
- Status badge must remain properly aligned.
- Prevent overlapping text and icons.
- Avoid unnecessary horizontal scrolling.
- Preserve long historical order numbers without losing information.
- Keep customer names readable.
- Keep action buttons consistently aligned.
- Maintain appropriate touch target sizes.
- Preserve existing rounded cards, fonts and colors.
- Ensure the floating AI Assistant does not cover order actions.

Support mobile widths including:

- 320px
- 360px
- 375px
- 390px
- 412px
- 430px

Also verify tablets, laptops and desktop screens.

Do not redesign unrelated modules.


==================================================
16. CENTRALIZED SYNC CENTER
==================================================

Create a professional Sync Center inside the existing Settings or appropriate operational section.

Avoid adding unnecessary top-level navigation links.

Provide:

Overview cards:

- Connection status
- Pending orders
- Pending cash records
- Pending operations
- Failed operations
- Conflicts requiring review
- Last successful synchronization
- Local storage usage

Sections:

- Pending
- Synchronizing
- Completed
- Failed
- Requires Review
- Device Information

Each record should display appropriate information:

- Local reference
- Permanent order number where available
- Operation type
- Creation time
- Synchronization time
- Device
- Staff member
- Retry count
- Current status
- Safe failure reason

Actions:

- Sync Now
- Retry Failed
- Review Conflict
- View Details
- Refresh Connection
- Clear completed local records using a safe retention policy

Provide proper role-based access.

Regular staff must only access information appropriate to their authorized restaurant, role and device.

Owners and authorized managers may review synchronized device information and reported issues across their restaurant.

Do not pretend the server can see operations that remain exclusively on an offline device.

Never provide a dangerous "Clear Everything" action that could remove unsynchronized orders or payments.


==================================================
17. SERVICE WORKER AND INTELLIGENT CACHING
==================================================

Implement a robust caching strategy compatible with the existing Next.js application and Vercel deployment.

Use appropriate strategies for:

- Application shell
- Static JavaScript and CSS
- Fonts
- Application icons
- Public menu images
- Approved menu snapshots
- Offline fallback resources

Use versioned caches and safe cache cleanup.

Do not indiscriminately cache every page or API response.

Do not cache sensitive information inside the shared service worker cache.

Exclude sensitive resources including:

- Authentication endpoints
- Session endpoints
- Password reset pages
- OTP verification
- Customer personal information
- Customer-specific receipts
- Financial records
- Payment gateway responses
- Staff security settings
- Confidential complaints
- Backup downloads
- Private reports
- API credentials
- QR table tokens
- Delivery tracking secrets

Never cache POST, PUT, PATCH or DELETE requests as ordinary reusable responses.

Never serve another restaurant's cached information.

Ensure authenticated pages, Next.js server components and dynamic routes are handled correctly.

Verify that service worker caching does not break:

- Existing real-time updates
- Authentication
- Middleware
- SEO
- Vercel Speed Insights
- Web Analytics privacy filters
- Dynamic restaurant menus
- QR ordering
- Existing image optimization


==================================================
18. SAFE APPLICATION UPDATES
==================================================

Implement a safe PWA version update system.

When a new application version is available, display a compact message:

"A new version is available."

Actions:

- Update Now
- Later

Before activating an update, check for:

- Unsaved POS carts
- Active order creation
- Pending offline operations
- Provisional cash collections
- Active payment processing
- Pending synchronization
- Unresolved conflicts

Do not automatically reload an active POS session and lose work.

Handle service worker updates and IndexedDB upgrades safely.

Preserve pending operations through application upgrades.

Ensure old queued payload versions remain compatible or can be migrated safely.

Prevent permanent stale-cache issues after deployment.


==================================================
19. CUSTOMER QR MENU OFFLINE EXPERIENCE
==================================================

Improve the experience when a customer loses internet after opening the QR menu.

Where safe, allow:

- Viewing previously loaded public menu information
- Viewing previously loaded categories
- Viewing cached public food images
- Managing a local cart
- Preserving current cart selections during temporary connection loss

Display a clear message:

"You are offline. Your cart is saved on this device. Reconnect to place your order."

Never falsely confirm an order as submitted.

Never automatically place a previously unconfirmed customer order after reconnection.

When the internet returns:

- Revalidate the table and session
- Check menu availability
- Recalculate current prices
- Check item availability
- Validate applicable discounts
- Show relevant changes
- Allow the customer to confirm the order

Prevent duplicate customer orders when a connection drops after submission.

Preserve the existing customer privacy and table session isolation.

A new customer using the same table must never gain access to a previous customer's private information.

Do not expose internal synchronization details to customers.


==================================================
20. REAL-TIME RECOVERY AFTER RECONNECTION
==================================================

When connectivity returns:

- Restore the authenticated server connection.
- Refresh current permissions.
- Recover existing real-time subscriptions.
- Safely process eligible pending operations.
- Refresh active orders.
- Refresh kitchen tickets.
- Refresh table statuses.
- Refresh floor map information.
- Refresh dashboard counters.
- Refresh delivery information.
- Refresh appropriate inventory information.
- Refresh relevant financial information.

Avoid unnecessary full-page reloads.

Update affected components immediately after successful synchronization using the existing real-time architecture.

Prevent duplicate event listeners and excessive polling.

Ensure another connected device receives newly synchronized orders through the existing server-side real-time mechanism.


==================================================
21. LOGOUT, ACCOUNT SWITCHING AND DEVICE MANAGEMENT
==================================================

Handle shared restaurant computers and tablets correctly.

When a staff member logs out:

- Protect the previous staff member's private information.
- Clear appropriate cached private data.
- Lock pending operations to their original authorized context.
- Prevent synchronization under a different staff identity.
- Preserve unresolved financial and order records safely.

If pending operations exist, provide an appropriate warning before logout.

Allow safe logout without exposing pending data to the next user.

When switching restaurants or accounts:

- Do not reuse the previous restaurant's menu snapshots.
- Do not expose previous orders.
- Do not expose offline cash records.
- Do not automatically transfer pending operations.
- Revalidate the active restaurant and permissions.

Provide an appropriate trusted-device management option for authorized owners.

Respect the limitation that remote revocation cannot instantly reach a completely disconnected device.

Use bounded offline access and enforce revocation when connectivity returns.


==================================================
22. DEMO MODE INTEGRATION
==================================================

Integrate Phase 11 with the existing demo environment.

Where practical, provide demo controls for testing:

- Offline mode
- Slow connection
- Reconnection
- Synchronization failure
- Duplicate request recovery
- Order conflict
- Price change conflict
- Pending cash payment
- Application update availability

Keep simulated data completely isolated from real restaurant data.

Demo operations must never trigger real payments, emails, WhatsApp messages or production inventory changes.

Do not expose development-only simulation controls to ordinary production users.


==================================================
23. DATABASE AND MIGRATION SAFETY
==================================================

Review all database changes carefully.

The project has previously experienced production issues caused by missing database tables and unapplied SQL scripts.

Prevent this from happening again.

Requirements:

- Inspect the existing Prisma schema.
- Reuse existing transaction and idempotency protections.
- Create additive migrations where required.
- Preserve existing live data.
- Check existing order numbers for potential conflicts.
- Preserve historical order references.
- Add appropriate unique constraints and indexes.
- Validate migration compatibility.
- Provide a migration verification process.
- Provide a rollback or safe recovery plan.
- Document every required database command.
- Test migrations against an isolated database.

Do not run destructive database operations.

Do not run:

- prisma migrate reset
- Database reset
- Destructive db push
- DROP DATABASE
- TRUNCATE production tables
- Automatic production reseeding

Do not modify the live Neon database without explicit authorization.

Do not silently execute production migrations.

If a migration is required, provide the exact reviewed PowerShell-compatible commands separately.

Ensure the application handles a missing migration gracefully.

Customers must never see messages such as:

"This feature needs a database update.
Apply prisma/phaseXX.sql."

Provide friendly user-facing errors and actionable private administrative diagnostics.


==================================================
24. PERFORMANCE AND INFRASTRUCTURE
==================================================

Preserve Phase 09.5 performance improvements.

Preserve Phase 09.7 SEO improvements.

Preserve Phase 10 AI Assistant functionality.

Do not introduce:

- Unnecessary database queries
- Excessive heartbeat requests
- Continuous aggressive polling
- Large unnecessary JavaScript bundles
- Duplicate real-time connections
- Unbounded IndexedDB storage
- Unbounded application caches
- Unnecessary background timers

Use lazy loading where appropriate.

Load offline management components efficiently.

Preserve the existing Vercel region configuration and scheduled cron jobs.

Do not add Redis, Upstash, read replicas or additional paid infrastructure unless separately justified and approved.

Do not introduce OpenAI dependencies.

Preserve the existing Gemini-only AI integration.


==================================================
25. UI AND DESIGN REQUIREMENTS
==================================================

Follow the existing Digital Restaurant / TableOS design language.

Preserve:

- Existing logo
- Existing typography
- Existing color combinations
- Existing dark mode
- Existing light mode
- Existing sidebar structure
- Existing grouped sidebar navigation
- Existing single-open accordion behavior
- Existing cards and buttons
- Existing header
- Existing responsive layouts
- Existing animations and skeleton loaders

New components must look like native parts of the existing application.

Avoid unnecessary large banners.

Avoid cluttering the existing navigation.

Use compact connection badges, subtle animations, proper tooltips, accessible dialogs and clear status indicators.

Respect reduced-motion preferences.

All new interactive elements must have working actions, appropriate loading states and error handling.


==================================================
26. MANDATORY PRACTICAL TESTING
==================================================

Do not consider this phase complete after writing code.

Run practical and automated tests.

TEST GROUP A — INSTALLATION

- Manifest validation
- Application icons
- Standalone launch
- Installation detection
- Unsupported browser fallback
- Service worker registration
- Offline fallback
- Application update recovery

TEST GROUP B — OFFLINE OPERATIONS

- Create an order while offline
- Create multiple offline orders
- Close and reopen the browser
- Refresh while offline
- Restart the application
- Resume a draft
- Record provisional cash
- Print a provisional receipt where supported
- Recover locally saved orders
- Simulate storage failure

TEST GROUP C — SYNCHRONIZATION

- Restore internet connectivity
- Synchronize multiple pending orders
- Disconnect during synchronization
- Retry the same operation
- Simulate server success followed by a lost response
- Open multiple browser tabs
- Synchronize from multiple devices
- Verify permanent order references
- Verify correct dependency processing

TEST GROUP D — FINANCIAL INTEGRITY

- No duplicate cash payments
- No duplicate receipts
- No duplicate inventory deductions
- No duplicate accounting entries
- No duplicate loyalty rewards
- No unauthorized financial adjustments
- Correct rounding and existing tax calculations
- Correct handling of closed shifts

TEST GROUP E — ORDER NUMBERING

- Verify every new permanent order number follows:

  ^ORD-[1-9][0-9]{5}$

- Test POS orders.
- Test QR orders.
- Test takeaway orders.
- Test pickup orders.
- Test delivery orders.
- Test waiter orders.
- Test offline synchronization.
- Test concurrent order creation.
- Force random number collisions.
- Verify safe collision recovery.
- Verify historical order numbers remain searchable.
- Verify cancelled numbers are not reused.
- Verify number-space exhaustion handling.

TEST GROUP F — ORDER LABELS

- Physical table displays Table T-08
- Delivery displays Delivery
- Takeaway displays Takeaway
- Pickup displays Pickup
- No Table DELIVERY
- No Table TAKEAWAY
- No Table undefined
- No duplicate Table prefix
- Delivery status reflects actual fulfillment
- Virtual tables do not affect physical occupancy statistics

TEST GROUP G — SECURITY AND ISOLATION

- Restaurant A cannot access Restaurant B data.
- Staff A cannot access Staff B private offline records.
- Logout does not expose previous user information.
- Revoked staff permissions are revalidated.
- Browser caches do not expose sensitive records.
- QR sessions remain isolated.
- Customer information does not leak through trackers.
- Unauthorized users cannot resolve financial conflicts.

TEST GROUP H — RESPONSIVENESS

- Mobile
- Tablet
- Laptop
- Desktop
- Light mode
- Dark mode
- Standalone application
- Narrow screen order cards
- Floating AI Assistant positioning

Run all existing relevant project checks, including:

- Prisma validation
- TypeScript checking
- ESLint
- Unit tests
- Integration tests
- Browser tests
- Production build

Use the actual package scripts defined in the repository.

Use an isolated testing database and test data.

Never load-test or mutate the live production database.

Do not claim physical Android, iPhone, printer or production Vercel testing unless it was actually performed.

Clearly distinguish real tests, browser emulation, mocked services and untested environments.


==================================================
27. REQUIRED DOCUMENTATION
==================================================

Follow the project's existing documentation organization.

Do not clutter the project root with unnecessary Markdown files.

Create or update appropriate documentation for:

- Phase 11 implementation progress
- PWA architecture
- Offline supported operations
- Offline restricted operations
- Synchronization architecture
- Conflict resolution
- Order number generation
- Offline cash reconciliation
- Device management
- Database migration instructions
- Installation instructions
- Production deployment checklist
- Practical testing guide
- Known limitations

Update the existing development roadmap accurately.

Do not mark unverified functionality as fully completed.


==================================================
28. FINAL IMPLEMENTATION REPORT
==================================================

After implementation, provide a detailed final report containing:

1. Existing architecture findings.

2. Features implemented.

3. Existing issues discovered and fixed.

4. Files created and modified.

5. Dependencies added and why.

6. Database changes required.

7. Exact database migration commands, if required.

8. Offline functionality matrix.

9. Synchronization behavior.

10. Order number generation and uniqueness protection.

11. Delivery and takeaway label corrections.

12. Security and restaurant isolation protections.

13. Automated test results with actual counts.

14. Browser testing results.

15. Production build results.

16. Remaining issues and limitations.

17. Features requiring physical device testing.

18. Vercel deployment requirements.

19. Installation instructions for mobile and desktop.

20. Recommended Git commit message.

Provide practical verification steps that the project owner can perform after deployment.

Do not include confidential environment values, database URLs, credentials or API keys in documentation or reports.


==================================================
29. FINAL NON-NEGOTIABLE INSTRUCTIONS
==================================================

- Implement the actual working system.
- Complete frontend and backend integration.
- Preserve previous phases.
- Preserve all existing restaurant data.
- Preserve all historical orders and payments.
- Preserve existing authentication and permissions.
- Preserve finance and inventory accuracy.
- Preserve existing working functionality.
- Preserve the existing application design.
- Do not generate duplicate business transactions.
- Do not falsely report synchronization success.
- Do not introduce paid services without approval.
- Do not expose internal errors to customers.
- Do not modify the live database.
- Do not commit, push, merge or deploy automatically.
- Do not begin Phase 12.
- Do not stop after creating a plan.
- Continue through implementation, testing and verification.

If an architectural limitation prevents a feature from working reliably, explain the limitation clearly and implement the safest practical alternative.

The highest priorities are business continuity, financial accuracy, data integrity, reliable synchronization, restaurant isolation and a professional user experience.

Begin Phase 11 implementation now.