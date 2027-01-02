PHASE 11.5 — TABLEOS LOCAL HUB & ADVANCED OFFLINE RESTAURANT COMMUNICATION

Project: TableOS — Digital Restaurant

Existing Technology Stack

- Next.js
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- Vercel
- PWA
- IndexedDB
- Existing offline synchronization engine
- Existing real-time communication
- pnpm

Act as a senior software architect, distributed systems engineer, restaurant POS specialist, networking engineer and full-stack developer.

Implement a complete Local Restaurant Network system that allows essential restaurant operations to continue when external internet connectivity is unavailable but the restaurant's local Wi-Fi or Ethernet network is operational.

The feature will be named:

TABLEOS LOCAL HUB

Build real, functional, persistent and secure communication between restaurant devices.

Do not create mock functionality, disconnected screens, simulated production connections or decorative controls.

Complete the implementation, integration, testing and documentation.


==================================================
1. UNDERSTAND THE EXISTING PROJECT
==================================================

Before implementing anything, inspect:

- AGENTS.md
- README.md
- Existing project architecture
- Development roadmap
- Phase 11 implementation
- Existing offline POS
- IndexedDB database
- Sync Center
- Service workers
- Order creation services
- Payment processing
- Kitchen Display System
- Kitchen stations
- Waiter interface
- Live Floor Map
- Restaurant dashboard
- Delivery management
- Authentication and permissions
- Existing real-time communication
- Database migration workflow
- Existing database verification tools

IMPORTANT PROJECT UPDATE

The previous database reconciliation has already been completed.

According to the latest verified production report:

- 135 database tables
- 418 indexes
- 230 foreign keys
- 98 real-time triggers
- Zero remaining Prisma schema differences

The application already includes:

pnpm db:check
pnpm db:verify
pnpm db:deploy

Preserve this database workflow.

Inspect the actual repository before making architectural decisions.

Reuse existing Phase 11 functionality instead of creating duplicate implementations.

Do not rebuild the complete software or redesign unrelated modules.


==================================================
2. THREE AUTOMATIC OPERATING MODES
==================================================

Implement a centralized connectivity management system supporting three operating modes.

MODE A — CLOUD ONLINE

When external internet is available:

- Existing cloud application works normally.
- Neon PostgreSQL remains authoritative.
- Local Hub receives appropriate updates.
- Restaurant devices remain synchronized.
- Existing real-time functionality continues.

MODE B — LOCAL NETWORK ACTIVE

When external internet is unavailable but the Local Hub is reachable:

- POS continues accepting eligible orders.
- Kitchen receives local orders.
- Waiters receive food-ready notifications.
- Managers monitor local operations.
- Table occupancy updates locally.
- Provisional cash transactions are recorded.
- Local printers receive eligible print jobs.
- Cloud operations remain pending.

MODE C — DEVICE OFFLINE

When neither the cloud nor the Local Hub is reachable:

- Existing Phase 11 offline functionality continues.
- Operations are stored safely on the individual device.
- Staff are informed that other devices cannot receive the information.
- Pending operations synchronize after reconnection.

Switch automatically between these modes.

Do not require staff to manually activate offline mode.

Avoid duplicate orders during mode transitions.

Distinguish cloud connectivity, Local Hub connectivity and individual device connectivity.


==================================================
3. TABLEOS LOCAL HUB APPLICATION
==================================================

Develop a lightweight standalone companion application that runs on a designated restaurant computer.

Primary supported environment:

- Windows 10
- Windows 11

Consider future compatibility with Linux, macOS and dedicated mini PCs.

Use a maintainable architecture compatible with the existing TypeScript ecosystem where practical.

The Local Hub must provide:

- Independently runnable local service
- Secure local API
- Real-time device communication
- Durable local database
- Device registration
- Restaurant pairing
- Local event management
- Local transaction processing
- Automatic cloud synchronization
- Crash recovery
- Health monitoring
- Diagnostic information

Use SQLite or an appropriate lightweight persistent local database.

The local database stores authorized restaurant snapshots, local transactions and pending synchronization records.

Neon PostgreSQL remains the central cloud database.

Do not introduce another paid cloud database.

Never embed Neon database credentials inside the Local Hub.

Communicate with the cloud through authenticated restaurant-scoped backend APIs.

Restaurants without Local Hub must continue using the existing cloud application normally.


==================================================
4. SIMPLE INSTALLATION AND SETUP
==================================================

Restaurant owners should be able to install and configure Local Hub without programming knowledge.

Implement the following setup experience:

1. Open Settings.
2. Select Local Network.
3. Download the Local Hub package.
4. Install it on a restaurant computer.
5. Start the Local Hub.
6. Pair it with the authorized restaurant account.
7. Connect restaurant devices.
8. Test local communication.

Provide:

- Local Hub installation instructions
- Start Hub
- Stop Hub
- Restart Hub
- Optional start with Windows
- Hub name
- Connection status
- Local network address
- Version information
- Connected devices
- Pending synchronization
- Database health
- Storage usage
- Update availability

Provide a functional Windows packaging configuration.

Where the development environment supports it, produce a working installer.

If the installer cannot be built in the current environment, provide complete build scripts and exact Windows instructions.

Do not display fake installer download buttons.

Do not require staff to open VS Code or run development commands every day.

Do not automatically disable firewalls or operating system protections.


==================================================
5. SECURE LOCAL NETWORK COMMUNICATION
==================================================

Support devices connected through:

- Restaurant Wi-Fi
- Ethernet
- Mixed wired and wireless networks

Support devices including:

- Cashier computers
- Kitchen computers
- Kitchen tablets
- Waiter mobile phones
- Manager laptops
- Owner tablets
- Additional POS counters

Implement secure communication through an appropriate supported transport such as WebSockets.

Provide:

- Automatic reconnection
- Connection heartbeat
- Device health monitoring
- Message acknowledgement
- Missed event recovery
- Duplicate message protection
- Ordered event processing
- Persistent event storage
- Appropriate fallback behavior

Handle:

- Router restart
- Wi-Fi interruption
- Local IP address changes
- Hub restart
- Device restart
- Mobile network changes
- Application reopening
- Temporary connection loss

Provide a Test Local Connection button.

Detect common problems including:

- Different Wi-Fi networks
- Guest network isolation
- Firewall restrictions
- Incorrect local address
- Unreachable Local Hub
- Certificate errors

Provide understandable instructions for resolving connection problems.


==================================================
6. HTTPS, PWA AND BROWSER COMPATIBILITY
==================================================

The existing application is hosted on Vercel over HTTPS.

Carefully evaluate secure communication between the hosted application, installed PWA and Local Hub.

Account for:

- Mixed-content restrictions
- Secure WebSockets
- Local network permissions
- Cross-origin restrictions
- Certificate trust
- Service worker restrictions
- Browser compatibility
- Mobile Safari limitations

Do not assume that an HTTPS application can freely communicate with an insecure local HTTP endpoint.

Evaluate a secure architecture such as:

- Trusted local HTTPS endpoints
- Secure application interface served by Local Hub
- Properly provisioned local hostnames
- Packaged companion applications
- Other technically supported secure alternatives

Select and implement a practical architecture after testing.

Never require users to disable browser security.

Never require insecure browser launch flags.

Never instruct users to ignore certificate warnings.

Do not depend on an external internet tunnel for essential offline communication.

Verify whether previously paired devices can reopen the application during an actual internet outage.

Clearly document any initial online setup requirements.


==================================================
7. DEVICE PAIRING AND MANAGEMENT
==================================================

Create a secure device pairing system.

Support:

- QR code pairing
- Temporary pairing code
- Authorized manual connection
- Device approval
- Device removal
- Device revocation
- Device renaming
- Role assignment

Example registered devices:

- Cashier Counter 01
- Cashier Counter 02
- Main Kitchen Display
- BBQ Kitchen Display
- Waiter Mobile 01
- Waiter Mobile 02
- Manager Laptop
- Owner Tablet

Each device should contain appropriate information:

- Unique device ID
- Device name
- Device type
- Restaurant ID
- Assigned role
- Permissions
- Registration date
- Last activity
- Connection status
- Trusted status
- Application version

Pairing workflow:

1. Owner or authorized manager selects Pair Device.
2. Local Hub generates a temporary invitation.
3. Staff scans the QR code or enters the pairing code.
4. The manager approves the device.
5. Appropriate permissions are assigned.
6. The device joins the restaurant network.

Pairing codes must expire and support single use.

Do not expose permanent credentials inside QR codes.

Never grant access solely because a device is connected to restaurant Wi-Fi.

Enforce restaurant isolation and role-based permissions.

Revalidate authorization when cloud connectivity returns.


==================================================
8. REAL-TIME LOCAL ORDER COMMUNICATION
==================================================

Implement the complete POS-to-kitchen-to-waiter workflow.

Example scenario:

1. Restaurant internet disconnects.
2. Cashier and kitchen devices remain connected locally.
3. Cashier selects Table T-08.
4. Cashier creates an order.
5. Local Hub durably saves the order.
6. Kitchen receives the appropriate ticket.
7. Kitchen starts preparation.
8. Cashier and waiter receive the updated status.
9. Kitchen marks food ready.
10. Waiter receives a notification.
11. Waiter serves the order.
12. Local dashboard updates.
13. Internet returns.
14. The entire eligible transaction synchronizes with the cloud.

Support real-time events including:

- Order created
- Order approved
- Order modified
- Order rejected
- Preparation started
- Food ready
- Order served
- Order completed
- Order cancelled
- Table occupied
- Table available
- Table cleaning
- Waiter requested
- Bill requested
- Provisional cash recorded

Distinguish the following states clearly:

- Saved on Device
- Accepted by Local Hub
- Received by Kitchen
- Pending Cloud Sync
- Synchronized with Cloud

Never falsely confirm kitchen receipt.

Persist accepted operations before acknowledging success.

If a kitchen device disconnects, retain its pending tickets and deliver them after reconnection.


==================================================
9. SMART KITCHEN STATION ROUTING
==================================================

Integrate existing kitchen station configuration.

Example stations:

- Main Kitchen
- BBQ
- Fast Food
- Drinks
- Desserts

Example order:

- Chicken Karahi
- Zinger Burger
- Cold Drink
- Ice Cream

Automatically route each item to its assigned kitchen station.

Support:

- Station-specific tickets
- New order alerts
- Preparation status
- Partial readiness
- Multiple stations
- Order modifications
- Authorized cancellations
- Completed items
- Missed ticket recovery

Do not mark the complete order ready until all required items satisfy the existing readiness rules.

Prevent duplicate kitchen tickets after browser refresh, Local Hub restart, Wi-Fi interruption and cloud synchronization.


==================================================
10. WAITER AND FLOOR MAP SYNCHRONIZATION
==================================================

Integrate the existing waiter application.

Authorized waiters should be able to:

- View assigned tables
- Create eligible local orders
- View preparation progress
- Receive food-ready notifications
- Acknowledge notifications
- Mark food as served
- View local table occupancy
- View accepted service requests
- View bill requests

Update the Live Floor Map across connected devices.

Synchronize:

- Available tables
- Occupied tables
- Cleaning tables
- Active orders
- Guest counts
- Assigned waiters
- Pending bills
- Previously validated reservations

Prevent incompatible simultaneous assignments to the same table.

Preserve the existing floor map layout and automatic alignment.

Exclude delivery and takeaway placeholders from physical table counts.


==================================================
11. ORDER NUMBERING AND REFERENCES
==================================================

Preserve the existing six-digit random public order format.

Examples:

ORD-482731
ORD-735194
ORD-291846

Do not introduce hexadecimal, sequential or long public order numbers.

Use stable internal UUIDs.

During disconnected local operation, use a clearly marked temporary reference such as:

LOCAL-482731

All connected restaurant devices must display the same local reference.

When cloud connectivity returns:

- Retain the original operation UUID.
- Synchronize the existing local order.
- Obtain the permanent cloud order number.
- Preserve temporary reference mapping.
- Update connected devices.
- Preserve receipt reconciliation.
- Prevent duplicate orders.

Never independently assign permanent public order numbers without an authoritative reservation.

Preserve correct order labels:

ORD-482731     Delivery
ORD-735194     Table T-08
ORD-291846     Takeaway
ORD-864253     Pickup

Never display Table DELIVERY or Table TAKEAWAY.


==================================================
12. LOCAL CASH PAYMENT MANAGEMENT
==================================================

Extend the existing provisional cash payment workflow.

Authorized cashiers may record physical cash through Local Hub.

Record:

- Unique payment operation ID
- Internal order ID
- Restaurant ID
- Device ID
- Cashier ID
- Shift ID
- Amount received
- Currency
- Original collection time
- Hub acceptance time
- Cloud synchronization status

Prevent conflicting payments from multiple local cashiers.

Display provisional payment status clearly.

Separate:

- Confirmed cloud revenue
- Locally accepted provisional cash
- Device-only pending cash
- Cash requiring reconciliation

Never count the same payment twice.

Do not allow unsupported offline operations such as:

- Card payment confirmation
- Bank transfer verification
- Online refunds
- Final financial settlement
- Unverified loyalty redemption
- Final payroll processing
- Final Z report closure

Preserve original financial records.

Handle closed shifts, changed balances, cancelled orders and previously recorded payments through controlled reconciliation.


==================================================
13. LOCAL INVENTORY SYNCHRONIZATION
==================================================

Maintain an authorized local inventory snapshot.

Support:

- Local stock visibility
- Pending stock movements
- Recipe-based consumption
- Ingredient availability
- Low-stock warnings
- Unavailable menu items

Respect the existing inventory deduction lifecycle.

Prevent duplicate inventory deductions.

Clearly indicate when inventory information is provisional.

Reconcile local inventory against authoritative cloud records after reconnection.

Handle conflicts involving online orders, supplier receipts, manual adjustments and locally accepted orders.


==================================================
14. LOCAL KOT AND THERMAL PRINTING
==================================================

Inspect the existing printing system.

Integrate supported local printers through the Local Hub.

Support where technically possible:

- Network thermal printers
- USB printers
- Windows printers
- ESC/POS printers
- 58mm receipts
- 80mm receipts

Provide:

- Printer registration
- Printer configuration
- Kitchen station assignment
- Test print
- Print queue
- Failed print handling
- Authorized reprinting
- Print history
- Duplicate print protection

Automatically route kitchen tickets to the correct configured printer.

Provisional cash receipts must display:

OFFLINE RECEIPT — PENDING CLOUD SYNCHRONIZATION

Do not automatically print duplicate tickets when cloud synchronization completes.

If physical printing cannot be confirmed, mark the job as uncertain and allow authorized review.

Never claim physical printer testing without a real printer.


==================================================
15. AUTOMATIC CLOUD SYNCHRONIZATION
==================================================

Integrate the Phase 11 synchronization engine with Local Hub.

Preserve the same logical operation ID throughout:

Device
Local Hub
Cloud

Implement:

- Device-to-Hub synchronization
- Hub-to-cloud synchronization
- Cloud-to-Hub updates
- Hub-to-device updates
- Durable transaction queues
- Dependency ordering
- Idempotent processing
- Retry handling
- Exponential backoff
- Request timeouts
- Failed-operation recovery
- Conflict resolution
- Reconnection recovery

If an operation succeeds but acknowledgement is lost, retrying must return the original business result safely.

Prevent duplicate:

- Orders
- Order items
- Payments
- Receipts
- Kitchen tickets
- Inventory deductions
- Loyalty rewards
- Accounting entries
- Customer notifications

Do not independently repeat effects already processed by existing order and payment services.

Retain pending records until their durable destination has acknowledged them.

Automatically refresh connected restaurant screens after successful reconciliation.


==================================================
16. MULTIPLE DEVICE CONFLICT MANAGEMENT
==================================================

Implement a clearly defined authority model.

Handle situations where:

- The restaurant loses internet.
- A waiter switches to mobile data.
- An owner accesses the cloud remotely.
- A delivery order arrives online.
- One cashier remains online.
- Another cashier uses Local Hub.
- A device independently creates an offline order.
- Two Local Hub instances are started.
- Connectivity repeatedly changes.

Use appropriate:

- Stable operation IDs
- Entity versions
- Database transactions
- Serialized local writes
- Authorized Hub identity
- Conflict detection
- Controlled leadership
- Stale update protection

Only one designated Local Hub should coordinate local operations for a restaurant at a time.

Do not silently overwrite newer financial or operational information.

Provide an authorized conflict review interface.

Clearly identify operations requiring manual reconciliation.


==================================================
17. CUSTOMER QR ORDERING AND ONLINE DELIVERY
==================================================

Preserve all existing public QR codes and restaurant URLs.

Evaluate safe support for local guest ordering during internet interruption.

Consider:

- Previously loaded guest menus
- Saved customer carts
- Optional secure local guest endpoint
- Optional local QR fallback
- Local table session validation

Guest access must remain isolated from staff and management functionality.

Never expose confidential customer data, management APIs or device credentials.

Do not assume that a new customer's phone can open the existing public website without internet.

If secure guest ordering requires additional infrastructure, document the limitation and preserve existing cart functionality.

For online delivery orders placed during a restaurant outage:

- Do not falsely confirm kitchen acceptance.
- Recover missed cloud orders after reconnection.
- Identify delayed orders.
- Preserve original creation times.
- Prevent duplicate tickets.
- Flag orders requiring staff attention.

Provide an optional owner-controlled policy for temporarily pausing online ordering or accepting requests pending confirmation during prolonged outages.


==================================================
18. LOCAL NETWORK DASHBOARD
==================================================

Create a professional Local Network section inside existing Settings.

Avoid unnecessary top-level sidebar links.

Suggested tabs:

- Overview
- Local Hub
- Connected Devices
- Pair Device
- Synchronization
- Printers
- Activity Logs
- Diagnostics
- Security

Dashboard cards:

- Cloud connection
- Local Hub status
- Connected devices
- Active kitchen stations
- Pending cloud operations
- Failed synchronization
- Last successful synchronization
- Local database health
- Local network response time

Connected devices table:

- Device name
- Device type
- Assigned role
- Status
- Last activity
- Application version
- Actions

Supported actions:

- Rename device
- Approve device
- Assign authorized role
- Test connection
- Disconnect
- Revoke access
- View activity
- View synchronization status

All displayed values must come from real operational information.


==================================================
19. SMART CONNECTION INDICATOR
==================================================

Extend the existing Phase 11 connection indicator.

Use these visual states:

GREEN
Cloud Online

BLUE
Local Network Active

ORANGE
Device Offline

PURPLE
Synchronizing

RED
Action Required

Example messages:

"Internet unavailable. Restaurant devices are connected locally."

"Local Hub connected. Orders can reach the kitchen."

"Kitchen disconnected. Tickets are waiting for delivery."

"You are working on this device only."

"Internet restored. Synchronizing 12 operations."

"All pending operations synchronized."

Clicking the connection indicator should display:

- Cloud connection
- Local Hub connection
- Kitchen connectivity
- Operating mode
- Pending orders
- Pending cash
- Last synchronization
- Response time
- Retry connection
- Open Sync Center

Avoid repeated notifications and unnecessary large banners.

Preserve the existing interface.


==================================================
20. CRASH RECOVERY AND LOCAL BACKUPS
==================================================

Implement durable Local Hub storage.

Handle:

- Unexpected shutdown
- Application crash
- Windows restart
- Power interruption
- Router restart
- Disk storage shortage
- Database write failures
- Interrupted cloud synchronization
- Corrupted local database detection

Ensure acknowledged operations survive ordinary application and computer restarts.

Provide controlled local backup and restoration.

Protect sensitive backup information.

Prevent restored pending transactions from creating duplicate business effects.

Never silently reset the local database.

Warn administrators about unsynchronized records.

Document limitations involving permanent hardware failure and unavailable backups.


==================================================
21. SECURITY AND RESTAURANT ISOLATION
==================================================

Implement:

- Encrypted communication
- Authenticated devices
- Secure credential storage
- Restaurant-specific authorization
- Branch-ready data isolation
- Role-based permissions
- Input validation
- Pairing expiration
- Replay prevention
- Device revocation
- Security activity logs
- Appropriate origin validation
- Restricted CORS configuration
- WebSocket authorization

Never:

- Store plaintext staff passwords.
- Embed Neon credentials in client devices.
- Trust devices solely by IP address.
- Expose management functionality to guest Wi-Fi users.
- Automatically enable router port forwarding.
- Expose the Local Hub publicly.
- Disable operating system protections.
- Include private credentials in logs.

Preserve existing demo mode isolation.


==================================================
22. PERFORMANCE REQUIREMENTS
==================================================

Optimize for ordinary restaurant hardware.

Target near-instant local communication without manual refresh.

Under healthy LAN conditions, aim for less than 500 milliseconds p95 local event delivery.

Measure:

- Local Hub startup time
- Order creation latency
- POS-to-kitchen latency
- Kitchen-to-waiter latency
- Floor map update latency
- Reconnection time
- Cloud synchronization time
- CPU consumption
- Memory usage
- Local database growth

Test practical workloads involving:

- 2 devices
- 5 devices
- 10 devices
- 20 devices

Test pending queues containing:

- 10 operations
- 50 operations
- 100 operations
- 500 operations

Identify simulated devices separately from physical devices.

Do not load-test production infrastructure.

Preserve all existing Phase 09.5 performance improvements.


==================================================
23. MANDATORY PRACTICAL TESTING
==================================================

TEST 1

Disconnect external internet while preserving LAN connectivity.

Create a POS order and verify kitchen delivery.

TEST 2

Route one order to multiple kitchen stations.

Verify partial and complete readiness.

TEST 3

Mark food ready and verify waiter notifications.

TEST 4

Disconnect kitchen, create orders and reconnect kitchen.

Verify missed ticket recovery.

TEST 5

Restart Local Hub with pending transactions.

Verify persistence and recovery.

TEST 6

Restore cloud connectivity after creating multiple local orders and provisional cash payments.

Verify accurate synchronization.

TEST 7

Simulate successful server processing followed by a lost acknowledgement.

Retry and verify one business effect.

TEST 8

Use two separate cashier sessions.

Verify concurrent order creation and conflict handling.

TEST 9

Compare identical online and local financial scenarios.

Verify no duplicate payments, stock movements, loyalty points or accounting entries.

TEST 10

Test two independent restaurants.

Verify complete tenant isolation.

TEST 11

Test application and Local Hub upgrades with pending transactions.

TEST 12

Disconnect a device from both cloud and Local Hub.

Verify Phase 11 device-only fallback.

TEST 13

Reconnect the device and verify safe synchronization.

TEST 14

Test an actual Local Hub process with separate network clients where possible.

Ordinary browser offline simulation alone is insufficient for proving local network communication.


==================================================
24. DATABASE MIGRATION REQUIREMENTS
==================================================

Use the newly established database migration workflow.

Inspect existing migration history and scripts.

Create reviewed additive migrations where required for:

- Local Hub registration
- Device management
- Synchronization cursors
- Operation tracking
- Conflict records
- Hub health information

Reuse existing tables wherever appropriate.

Do not edit previously applied migrations.

Update database health verification tools to recognize all new required objects.

Test the new migrations against:

- Fresh isolated database
- Existing Phase 11 database structure
- Isolated database containing historical restaurant data

Provide:

- Migration files
- Verification checks
- Rollback or recovery plan
- Windows PowerShell commands
- Database deployment instructions

Do not execute production migrations.

Do not use destructive Prisma commands.

Do not modify the existing Neon backup branch.

Do not reset or reseed production data.

Do not repeat the earlier mistake of implementing features without a documented database migration.


==================================================
25. UI AND DESIGN REQUIREMENTS
==================================================

Preserve the existing:

- Digital Restaurant branding
- TableOS logo
- Typography
- Color combinations
- Rounded cards
- Dark and light modes
- Sidebar design
- Single-open accordion behavior
- Header layout
- Existing animations
- Skeleton loaders
- Mobile responsiveness
- Floating AI Assistant
- Sync Center
- Notification system

All new screens must look like native parts of the existing application.

Avoid unnecessary navigation links.

Support:

- Mobile
- Tablet
- Laptop
- Desktop
- Installed PWA

Preserve the existing Gemini-only AI integration.

Do not introduce OpenAI dependencies.

Do not introduce unnecessary paid infrastructure.


==================================================
26. FINAL VERIFICATION AND DOCUMENTATION
==================================================

Run:

- Prisma validation
- TypeScript checks
- ESLint
- Existing unit tests
- Integration tests
- Browser tests
- Production build
- Local Hub tests
- Synchronization tests
- Migration verification

Create appropriate documentation covering:

- Local Hub architecture
- Windows installation
- Device pairing
- Network configuration
- Router troubleshooting
- Browser compatibility
- Certificate requirements
- Local printer configuration
- Offline limitations
- Financial reconciliation
- Backup and recovery
- Application upgrades
- Practical testing

Follow the existing documentation structure.

Do not clutter the project root with unnecessary Markdown files.


==================================================
27. FINAL IMPLEMENTATION REPORT
==================================================

After completing the implementation, provide:

1. Architecture implemented.
2. Existing functionality reused.
3. New features implemented.
4. Files created and modified.
5. Dependencies added.
6. Local database structure.
7. Cloud database changes.
8. Required migration commands.
9. Windows installation instructions.
10. Device pairing instructions.
11. Supported browsers and devices.
12. Offline functionality matrix.
13. Security protections.
14. Duplicate prevention results.
15. Financial integrity results.
16. Printer compatibility.
17. Automated test results.
18. Actual network test results.
19. Performance measurements.
20. Known limitations.
21. Remaining physical-device testing.
22. Production preparation checklist.
23. Recommended Git commit message.

Clearly distinguish:

- Fully implemented and tested
- Implemented but unverified
- Tested with simulated devices
- Tested with real network clients
- Requires physical devices
- Requires external configuration
- Unsupported functionality


==================================================
28. FINAL NON-NEGOTIABLE INSTRUCTIONS
==================================================

- Implement real working functionality.
- Do not stop after producing a plan.
- Preserve the existing Phase 11 offline system.
- Preserve all previous development phases.
- Preserve all restaurant data.
- Preserve financial integrity.
- Prevent duplicate transactions.
- Preserve six-digit random order numbers.
- Preserve correct delivery and takeaway labels.
- Maintain restaurant and user isolation.
- Do not fabricate testing results.
- Do not fake successful synchronization.
- Do not fake printer connectivity.
- Do not disable browser security.
- Do not expose database credentials.
- Do not introduce unnecessary paid services.
- Do not modify the live production database.
- Do not automatically commit, push or deploy.
- Do not begin Phase 12.

Continue through implementation, integration, testing, bug fixing and final verification.

If a technical limitation prevents reliable implementation, explain it clearly and implement the safest feasible alternative.

Prioritize a working end-to-end POS, Local Hub, Kitchen and Waiter communication flow before optional enhancements.

The ultimate objective is to allow restaurants to continue essential business operations even when external internet connectivity is lost.

Begin Phase 11.5 implementation now.
