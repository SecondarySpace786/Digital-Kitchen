Act as a senior Next.js developer, software architect and professional SaaS UI/UX designer.

I want you to completely reorganize and improve the navigation system of my existing TableOS restaurant management software.

The application has grown significantly and currently contains approximately 51 navigation links across multiple modules. The sidebar has become too long, difficult to navigate and requires excessive scrolling.

Your responsibility is to implement a clean, scalable, professional, intelligent and well-organized navigation system while preserving my existing software design, functionality, database, business logic and permissions.

Complete the actual implementation, including frontend, backend integration where necessary, responsive behaviour and testing.

==================================================
01 — FIRST AUDIT THE EXISTING APPLICATION
==================================================

Before implementing anything, inspect the complete existing navigation architecture.

Review:

- Dashboard layout
- Sidebar components
- Header components
- Breadcrumb system
- Navigation configuration
- Existing routes and nested routes
- Mobile navigation
- Collapsed sidebar
- Global search and command palette
- Role-based permissions
- Authentication system
- Existing animations
- Real-time synchronization
- Dashboard page loaders
- Existing module tabs
- Demo workspace
- Settings architecture

Identify every existing navigation link and its destination.

Create an internal mapping of existing links to their new locations.

Check for duplicated functionality, route conflicts, incorrect active states and unnecessary navigation links.

Every existing functional page must remain accessible after restructuring.

Do not accidentally remove any existing feature.

==================================================
02 — STRICT DESIGN PRESERVATION
==================================================

This is extremely important.

My current working branch contains my original TableOS design.

Preserve the existing visual identity and design system throughout the application.

Keep:

- Original TableOS logo
- Restaurant OS subtitle
- Original restaurant logo
- Restaurant workspace card
- Animated green Live workspace indicator
- Existing typography and fonts
- Existing color palette
- Existing orange and golden accents
- Existing dark active navigation background
- Existing orange active link indicator
- Existing rounded corners
- Existing spacing system
- Existing icons and icon library
- Existing header design
- Existing footer design
- Existing AI Assistant
- Existing sidebar collapse button at the top
- Existing light and dark themes
- Existing page layouts and design language

Improve the organization, usability and interaction of the sidebar.

Do not introduce a completely different dashboard theme.

Do not replace my logo with a letter or placeholder.

Do not add another collapse button at the bottom.

Do not introduce unnecessary decorative elements.

Use professional Lucide icons consistent with the existing application.

Do not use emojis as production navigation icons.

==================================================
03 — FINAL SIDEBAR STRUCTURE
==================================================

Implement the following navigation hierarchy.

The sidebar should have a fixed branding area, a scrollable navigation area and a compact bottom utility area.

------------------------------
TOP BRANDING AREA
------------------------------

- Original TableOS logo
- TableOS
- Restaurant OS
- Existing collapse/expand button

Restaurant workspace card:

- Restaurant logo
- Dynamic restaurant name
- Animated green Live workspace indicator

Below the restaurant workspace card, add a compact sidebar search field.

Placeholder:

Search menu...

Display Ctrl + K where appropriate and integrate it with the existing command palette.

------------------------------
QUICK ACCESS
------------------------------

These links should remain directly accessible without opening an accordion.

1. Overview
2. Point of Sale
3. Orders

Use the existing routes, icons and functionality.

Display relevant live notification badges where applicable.

------------------------------
FAVOURITES
------------------------------

Display this section only when the current user has pinned at least one page.

Allow a maximum of five favourites.

Detailed requirements are provided below.

------------------------------
MAIN COLLAPSIBLE MODULES
------------------------------

Create the following groups in this exact order.

1. Service & Operations
2. Menu & Restaurant
3. Customers & CRM
4. Inventory & Suppliers
5. Finance & Accounting
6. Team & Workforce
7. Marketing
8. Reports & Analytics

------------------------------
BOTTOM UTILITIES
------------------------------

- Settings
- Help & Support
- Open online store

Preserve the existing functionality of Open online store.

Keep the bottom utility area compact and accessible without excessive scrolling.

==================================================
04 — SERVICE & OPERATIONS
==================================================

Create a collapsible group named:

Service & Operations

Include:

- Live Floor Map
- Kitchen Display
- Delivery
- Payments
- Bookings & Waitlist

Move Bookings & Waitlist from the existing Guests group into this group.

Payments should remain related to customer billing and payment collection.

Preserve all existing functionality including:

- Live table statuses
- Waiter requests
- Order preparation
- Kitchen tickets
- Delivery tracking
- Bill payments
- Split payments
- Tips
- Digital receipts
- Reservations
- Waitlist management

Overview, POS and Orders are already available in Quick Access, so avoid duplicating them here.

==================================================
05 — MENU & RESTAURANT
==================================================

Create a collapsible group named:

Menu & Restaurant

Include:

- Menu & Combos
- Tables & QR
- Kitchen Stations

If Kitchen Stations currently exists inside another settings or management page, expose its existing functionality through a dedicated navigation destination.

Reuse the existing implementation and database records.

Preserve:

- Menu categories
- Dishes
- Dish sizes and variations
- Add-ons
- Combo deals
- Dish availability
- Menu images
- Pricing
- Kitchen station assignments
- Restaurant zones
- Tables
- Seating capacities
- QR codes
- Floor configuration

Move Team & Roles out of the Restaurant group and place it inside Team & Workforce.

Move general Settings and Security into the central Settings area.

==================================================
06 — CUSTOMERS & CRM
==================================================

Create a collapsible group named:

Customers & CRM

Include:

- Customers
- Guest Reviews
- Loyalty & Rewards

Inspect the existing loyalty and rewards functionality.

If loyalty management already exists inside another page, provide a direct destination to that existing functionality.

Preserve:

- Customer profiles
- Customer order history
- Contact details
- Loyalty points
- Rewards
- Redemption history
- Guest feedback
- Ratings
- Reviews
- Customer spending information

Do not add empty or non-functional navigation links.

If a requested management feature does not exist, document it clearly for future implementation.

==================================================
07 — INVENTORY & SUPPLIERS
==================================================

The existing Inventory group contains too many individual links.

Consolidate the existing inventory navigation into six main destinations.

Group name:

Inventory & Suppliers

Main links:

1. Inventory Overview
2. Ingredients
3. Recipes & Costing
4. Stock Management
5. Suppliers & Purchases
6. Waste & Expiry

Organize related functionality using page-level tabs.

------------------------------
Inventory Overview
------------------------------

Include existing dashboard functionality and available stock alerts.

- Inventory dashboard
- Stock summary
- Low stock alerts
- Out-of-stock alerts
- Expiring stock
- Existing inventory KPIs

------------------------------
Ingredients
------------------------------

Page tabs:

- Ingredients
- Categories & Storage

------------------------------
Recipes & Costing
------------------------------

Page tabs where supported:

- Recipes
- Food Costing

Preserve existing recipe mapping, ingredient consumption and costing functionality.

------------------------------
Stock Management
------------------------------

Page tabs:

- Stock Movements
- Stock Adjustments
- Stocktaking

------------------------------
Suppliers & Purchases
------------------------------

Page tabs:

- Suppliers
- Purchase Orders

------------------------------
Waste & Expiry
------------------------------

Page tabs:

- Food Wastage
- Expiry Management

------------------------------
Additional relocation
------------------------------

Move:

- Inventory Reports → Reports & Analytics
- Inventory Settings → Settings → Inventory Settings

Preserve all existing inventory features, APIs, calculations, automated deductions and relationships.

Do not duplicate inventory transactions.

==================================================
08 — FINANCE & ACCOUNTING
==================================================

Create a collapsible group named:

Finance & Accounting

Include:

- Financial Overview
- Expenses
- Cash & Banking
- Money Owed

Preserve all current functionality including:

- Financial dashboard
- Expenses
- Expense categories
- Cash accounts
- Bank accounts
- Cash flow
- Income
- Receivables
- Payables
- Supplier balances
- Customer outstanding balances
- Existing financial transactions

Move:

- Profit & Reports → Reports & Analytics
- Financial Settings → Settings → Financial Settings

Maintain all existing integrations with:

- POS
- Orders
- Payments
- Inventory
- Suppliers
- Payroll
- Expenses

Do not modify financial calculations as part of navigation restructuring.

==================================================
09 — TEAM & WORKFORCE
==================================================

Currently Team & Roles and Workforce are separated.

Combine them into one organized collapsible group.

Group name:

Team & Workforce

Main links:

1. Workforce Overview
2. Team & Roles
3. Attendance & Shifts
4. Payroll
5. Leave Management
6. Tasks & Announcements
7. HR Documents

------------------------------
Workforce Overview
------------------------------

Preserve existing workforce dashboard information.

- Total employees
- Active employees
- Employees on shift
- Attendance summary
- Pending leave requests
- Payroll summary
- Existing workforce statistics

------------------------------
Team & Roles
------------------------------

Preserve existing functionality and relevant tabs.

- Employees
- Live Team
- Assignments
- Roles & Permissions
- Preview as Role
- Activity

Preserve:

- Add Team Member wizard
- Employee ID generation
- Profile pictures
- CV uploads
- Employee documents
- Staff PIN login
- Password login
- Secure setup links
- Staff login QR codes
- Staff portal
- Kitchen station assignments
- Role permissions
- Employee activation and deactivation

Review existing attendance-related tabs and consolidate duplicate functionality with Attendance & Shifts.

------------------------------
Attendance & Shifts
------------------------------

Page tabs:

- Attendance
- Duty Schedule
- Shift History

Reuse existing attendance, clock-in, clock-out and scheduling logic.

------------------------------
Payroll
------------------------------

Organize existing functionality into appropriate tabs.

- Payroll
- Salaries
- Advances
- Deductions
- Payment History

Only display tabs supported by existing functionality.

Preserve Finance integration.

------------------------------
Leave Management
------------------------------

Preserve leave requests, approvals and existing leave management functionality.

------------------------------
Tasks & Announcements
------------------------------

Page tabs:

- Tasks
- Announcements

------------------------------
HR Documents
------------------------------

Include existing employee document management.

- CVs
- Contracts
- Employee files
- Other supported documents

Respect existing document access permissions.

Move Workforce Settings into the central Settings area where applicable.

==================================================
10 — MARKETING
==================================================

Reduce the existing Marketing navigation from seven individual links to three main destinations.

Group name:

Marketing

Main links:

1. Marketing Studio
2. Campaigns
3. Brand Kit

------------------------------
Marketing Studio
------------------------------

Create page-level tabs:

- Create Post
- My Designs
- Templates

Preserve:

- Existing poster editor
- Dish and combo selection
- Visual styles
- Poster preview
- Gemini caption generation
- Existing image options
- Saved designs
- Templates
- Export PNG
- Export PDF
- Existing branding functionality

------------------------------
Campaigns
------------------------------

Preserve the existing campaign management page and functionality.

------------------------------
Brand Kit
------------------------------

Preserve restaurant branding settings, colors, logos and existing assets.

------------------------------
Additional relocation
------------------------------

Move:

- AI Usage → Settings → Marketing → AI Usage
- Marketing Settings → Settings → Marketing → Gemini Integration

Preserve the current Gemini-only integration.

Do not reintroduce OpenAI.

Do not make caption generation dependent on paid image generation.

Do not make any paid AI requests during navigation testing.

==================================================
11 — REPORTS & ANALYTICS
==================================================

Create a dedicated collapsible group named:

Reports & Analytics

Centralize existing reporting functionality.

Organize available reports under:

- Sales Reports
- Profit & Loss
- Inventory Reports
- Workforce Reports
- Customer Analytics
- Marketing Analytics
- Daily Z-Report

Move existing Profit & Reports and Inventory Reports into this group.

Reuse existing reporting components and calculations.

Preserve existing Daily Z-Report functionality on the Overview page as well.

The Overview report and dedicated report destination should share the same underlying data and reporting logic.

Preserve existing:

- Date filters
- Date range selection
- Financial calculations
- Export functionality
- PDF export
- CSV export
- Print functionality
- Charts
- Tables
- Existing analytics

Only expose report destinations that have working functionality.

Do not create fake reports, static statistics, placeholder dashboards or fabricated calculations.

List missing reporting modules separately in the final implementation report.

==================================================
12 — CENTRALIZED SETTINGS
==================================================

Create one main Settings destination in the bottom utility area of the sidebar.

Avoid displaying separate settings links throughout every module.

Inside Settings, create an organized settings navigation system using the existing design language.

Organize existing settings into these categories:

1. General & Restaurant Profile

- Restaurant information
- Restaurant logo
- Contact information
- Address
- Currency
- Timezone
- Business hours
- Existing restaurant preferences

2. Orders & Service

- Ordering configuration
- Table service
- Delivery settings
- Booking settings
- Existing order preferences

3. Payments & Receipts

- Payment methods
- Bank details
- Easypaisa
- JazzCash
- Taxes
- Service charges
- Tips
- Receipt preferences

4. POS Settings

- Receipt width
- Maximum discounts
- Cash drawer
- Default order type
- Barcode configuration
- Existing POS preferences

5. Inventory Settings

- Existing stock configuration
- Inventory preferences
- Existing stock alert configuration

6. Financial Settings

- Existing accounting preferences
- Existing financial configuration

7. Workforce Settings

- Existing attendance preferences
- Shift configuration
- Payroll preferences
- Existing workforce settings

8. Marketing & AI

Internal tabs:

- Gemini Integration
- AI Usage
- Existing marketing preferences

9. Notifications & Integrations

- Email configuration
- WhatsApp configuration
- Existing notification settings
- Existing integrations

10. Security

- Account security
- Password management
- Active sessions
- Existing security preferences

11. Backup & Restore

- Complete backup
- Selective backup
- Existing cloud backups
- Restore
- Migration
- Backup history

12. Demo & Testing

- Demo workspace
- Demo data
- Demo simulation
- Existing testing tools

Use only existing settings and functionality where available.

Do not duplicate database records or create redundant settings sources.

Add a settings search field to quickly locate an existing setting.

Allow users to deep-link directly to individual settings categories.

When a user refreshes the browser, preserve the currently selected settings category.

==================================================
13 — HELP & SUPPORT
==================================================

Create a collapsible Help & Support section near the bottom.

Include:

- FAQ & Help
- About TableOS

Preserve existing functionality and content.

Keep Open online store as a separate bottom action.

==================================================
14 — PROFESSIONAL ACCORDION NAVIGATION
==================================================

Convert all main navigation groups into professional collapsible accordions.

Requirements:

- Each group must have a relevant icon.
- Each group must have a chevron indicator.
- Clicking the group should expand its children.
- Clicking an expanded group should collapse it.
- Opening another group should automatically close the previously opened group.
- Only one main accordion should normally remain expanded at a time.
- Quick Access must remain independent.
- Automatically expand the group containing the current route when navigating.
- Allow the user to manually collapse the active group.
- Preserve sidebar scroll position where appropriate.
- Automatically bring the selected link into view when necessary.

Use a subtle vertical connecting line or indentation for child links.

Maintain the original TableOS visual style.

Do not create deeply nested accordions.

Use a maximum of two sidebar navigation levels.

Additional related functionality should be organized inside page-level tabs.

==================================================
15 — FAVOURITES AND PINNED PAGES
==================================================

Implement a personal favourites system.

Users should be able to pin frequently accessed pages.

Requirements:

- Show a small pin or star action on hover and keyboard focus.
- Allow pinning from the sidebar.
- Allow pinning from page headers where appropriate.
- Allow pinning individual page tabs.
- Allow unpinning.
- Allow reordering favourite links.
- Maximum five favourites per user per restaurant.
- Prevent duplicate favourites.
- Hide the entire section when empty.
- Support mobile interactions.
- Preserve favourites after logout and login.
- Synchronize favourites across devices.

Store favourites per authenticated user and restaurant workspace.

Do not share favourites between different accounts or restaurants.

If a user's role or permissions change, automatically hide favourites they are no longer authorized to access.

A favourite destination must never bypass authorization.

Use an existing user preference system if available.

==================================================
16 — SMART SIDEBAR SEARCH
==================================================

Add a compact search input below the restaurant workspace card.

Placeholder:

Search menu...

Integrate it with the existing global search and Ctrl + K command palette.

Avoid implementing two conflicting search systems.

Search should include:

- Main navigation groups
- Navigation links
- Page-level tabs
- Settings categories
- Reports
- Existing searchable navigation destinations
- Relevant alternative keywords

Examples:

Searching "Stock" should return:

- Inventory Overview
- Stock Management
- Stock Movements
- Stock Adjustments
- Stocktaking

Searching "Salary" should return:

- Payroll
- Salaries
- Advances
- Deductions

Searching "AI" should return:

- Marketing Studio
- AI Usage
- Gemini Integration

Searching "Backup" should return:

- Backup & Restore

Searching "Staff" should return:

- Team & Roles
- Workforce Overview
- Attendance & Shifts

Support:

- Instant filtering
- Keyboard navigation
- Arrow keys
- Enter to navigate
- Escape to clear or close
- Search result highlighting
- Clear search button
- Empty results message
- Permission-aware results

Show the parent group or page name with each result to help users understand its location.

Search must never expose unauthorized pages or restricted information.

==================================================
17 — REAL-TIME NAVIGATION BADGES
==================================================

Integrate dynamic navigation badges with the existing real-time synchronization system.

Examples:

Orders:
Pending or awaiting approval orders.

Kitchen Display:
Active preparation tickets.

Delivery:
Active deliveries.

Bookings & Waitlist:
Upcoming or pending reservations requiring attention.

Inventory & Suppliers:
Low-stock and out-of-stock alerts.

Leave Management:
Pending leave requests.

Tasks & Announcements:
Pending tasks or unread announcements.

Payments:
Outstanding payments requiring action.

Requirements:

- Use real database information.
- Update badges automatically when relevant data changes.
- Hide zero-value badges.
- Use compact badges.
- Display 99+ for large counts.
- Avoid duplicate counting.
- Respect restaurant timezone.
- Respect user roles and permissions.
- Prevent confidential counts from being exposed.
- Avoid layout shifts when counts change.

When a group is collapsed, show a compact summary indicator where relevant.

When expanded, show the detailed badges on child links.

Reuse existing real-time infrastructure.

Avoid creating an individual polling interval for every sidebar link.

Do not introduce excessive database queries or API calls.

==================================================
18 — CORRECT ACTIVE LINK DETECTION
==================================================

Fix all existing navigation active-state problems across the entire application.

I previously experienced an issue where Marketing Studio remained highlighted even when I opened My Designs, Templates or Marketing Settings.

The selected page text also became white on a white background.

Correct this throughout the application.

Requirements:

- Only the correct primary navigation destination should be active.
- Use accurate pathname and route matching.
- Resolve nested routes using the most specific matching destination.
- Do not rely only on startsWith matching.
- Handle query parameters and tab-specific routes correctly.
- Preserve active state after refresh.
- Preserve active state after browser back and forward.
- Support dynamic routes.
- Keep active text readable in light and dark mode.
- Distinguish between hover, focus and active states.
- Use the existing dark active background.
- Use the existing golden/orange icon.
- Preserve the left-side active indicator.

The parent accordion may have a subtle active indication when one of its children is selected.

Avoid showing multiple selected navigation backgrounds for the same destination.

==================================================
19 — DYNAMIC BREADCRUMBS
==================================================

Update the existing breadcrumb system according to the new navigation hierarchy.

Examples:

Service & Operations / Live Floor Map

Inventory & Suppliers / Stock Management / Stocktaking

Inventory & Suppliers / Suppliers & Purchases / Purchase Orders

Team & Workforce / Attendance & Shifts / Duty Schedule

Marketing / Marketing Studio / My Designs

Settings / Marketing & AI / Gemini Integration

Reports & Analytics / Profit & Loss

Requirements:

- Always display the correct current page.
- Update when switching page tabs.
- Support clickable parent destinations where available.
- Preserve browser navigation.
- Support dynamic routes.
- Avoid hardcoded incorrect titles.
- Use consistent page titles across the header, sidebar and browser title.

Use a shared navigation configuration as the source of truth for route names, breadcrumbs, permissions, icons and search destinations.

==================================================
20 — REUSABLE PAGE-LEVEL TABS
==================================================

Create or improve a reusable page-level tab component.

Use it for consolidated pages throughout the application.

Requirements:

- Match existing TableOS tabs.
- Preserve current active tab styling.
- Smooth tab transitions.
- Relevant icons where appropriate.
- Responsive layout.
- Horizontal scrolling on small screens.
- Keyboard accessibility.
- URL-based active tab state.
- Browser back and forward support.
- Direct URL sharing.
- Preserve selected tab after refresh.
- Permission-aware visibility.
- Avoid unnecessary full page reloads.
- Preserve filters and pagination wherever practical.
- Protect unsaved form changes.
- Avoid unnecessarily loading all tab content simultaneously.

Example:

Stock Management

[Stock Movements] [Stock Adjustments] [Stocktaking]

Each tab must open its actual existing functionality.

Old bookmarks and existing routes must continue working through route compatibility or appropriate redirects.

==================================================
21 — COLLAPSED SIDEBAR EXPERIENCE
==================================================

Preserve the existing sidebar collapse button at the top.

When the sidebar is collapsed:

- Display compact navigation icons.
- Preserve the restaurant branding.
- Display accessible tooltips.
- Show active module indicators.
- Show compact notification indicators.
- Allow users to open module flyout menus.
- Display child navigation links inside the flyout.
- Support mouse, keyboard and touch.
- Close flyouts on outside click or Escape.
- Prevent flyouts from being clipped by scroll containers.
- Prevent flyouts from overlapping incorrectly with the header.
- Automatically reposition flyouts when near viewport edges.

Remember the user's preferred sidebar collapsed state.

Avoid layout flickering during initial page loading.

==================================================
22 — PROFESSIONAL ANIMATIONS
==================================================

Use the existing animation system wherever possible.

Maintain my previous animation requirements.

Implement:

- Smooth sidebar expand and collapse.
- Smooth accordion opening and closing.
- Chevron rotation.
- Subtle group hover transitions.
- Child links entering from the left one by one.
- Smooth active indicator transitions.
- Favourite pin and unpin animation.
- Subtle badge update animations.
- Smooth flyout transitions.
- Search result animations.
- Page-level tab transitions.

Recommended animation timing:

- Hover transitions: 150–200ms
- Accordion transitions: 220–300ms
- Sidebar transitions: 250–350ms
- Child link stagger: 30–45ms

Preserve existing:

- Animated KPI counters
- Card entrance animations
- Button interactions
- Page loading skeletons
- Page-specific icon loaders
- Live workspace pulsing indicator

Do not unnecessarily replay sidebar entrance animations on every real-time data update.

Respect prefers-reduced-motion.

Animations should feel smooth, professional and responsive.

==================================================
23 — ROLE-BASED NAVIGATION
==================================================

Integrate the complete navigation system with the existing role and permission architecture.

Examples of expected navigation visibility:

OWNER
- Complete authorized restaurant functionality.

MANAGER
- Assigned management modules.

WAITER
- Live Floor Map
- Orders
- Relevant bookings
- Assigned tasks
- Personal attendance and shifts

KITCHEN
- Kitchen Display
- Assigned kitchen stations
- Authorized stock information
- Personal tasks and shifts

CASHIER
- Point of Sale
- Orders
- Payments
- Authorized cash drawer functionality

ACCOUNTANT
- Finance & Accounting
- Authorized reports
- Expenses
- Relevant financial information

HR MANAGER
- Authorized Team & Workforce functionality

MARKETING STAFF
- Marketing Studio
- Campaigns
- Brand Kit
- Authorized marketing settings

Use existing role definitions and permission records.

Do not invent new roles automatically or grant additional permissions.

Hide empty navigation groups automatically.

Hide unauthorized:

- Links
- Tabs
- Search results
- Favourites
- Badges
- Settings categories
- Reports

Continue enforcing authorization on the server, API routes, server actions and database queries.

A user must never gain access simply by manually entering a restricted URL.

==================================================
24 — RESPONSIVE MOBILE AND TABLET DESIGN
==================================================

Optimize the new navigation system for:

- Desktop
- Laptop
- Tablet
- Mobile
- Touchscreen POS devices
- Small-height displays

On mobile:

- Use the existing mobile drawer architecture.
- Display expandable navigation groups.
- Provide touch-friendly navigation links.
- Automatically close the drawer after successful navigation.
- Keep search easily accessible.
- Support favourites.
- Prevent background scrolling while the drawer is open.
- Ensure the bottom actions remain accessible.
- Prevent horizontal overflow.
- Ensure tabs work correctly on small screens.
- Preserve the selected page and group.

Test at minimum:

- 320px
- 375px
- 390px
- 768px
- 1024px
- 1366px
- 1440px
- 1920px

==================================================
25 — TECHNICAL REQUIREMENTS
==================================================

Follow the existing project architecture.

Current technology stack includes:

- Next.js App Router
- React
- TypeScript
- Prisma
- PostgreSQL / Neon
- NextAuth
- Tailwind CSS
- Lucide React
- pnpm
- Vercel

Inspect the actual installed versions and existing conventions.

Implement a centralized, strongly typed navigation configuration.

It should support:

- Unique navigation IDs
- Labels
- Icons
- Routes
- Parent groups
- Child destinations
- Permission requirements
- Search keywords
- Breadcrumbs
- Badge definitions
- Tab destinations
- Favourite eligibility
- Active route matching

Avoid scattering duplicate navigation definitions throughout the project.

Keep components modular and reusable.

Avoid unnecessary dependencies.

Avoid unnecessary client-side JavaScript.

Keep Prisma and database-related imports server-only.

Do not introduce:

- Prisma browser bundling errors
- Hydration errors
- Next.js prerendering errors
- Circular imports
- Broken server/client boundaries
- Excessive API requests
- Duplicate real-time subscriptions
- Memory leaks
- Stale navigation states
- Unnecessary database queries

Maintain compatibility with the existing Vercel deployment.

==================================================
26 — DATABASE SAFETY
==================================================

The existing application uses a Neon PostgreSQL database with valuable restaurant records.

Navigation restructuring should require minimal database changes.

If favourites or navigation preferences require database persistence, inspect existing preference models first.

If schema changes are necessary:

- Use additive, backward-compatible changes.
- Preserve existing data.
- Preserve existing foreign keys.
- Preserve existing relationships.
- Preserve tenant isolation.
- Provide the exact schema changes.
- Provide SQL or Prisma migration instructions.
- Provide rollback instructions.
- Test using an isolated database or safe development database.

Do not execute destructive database operations.

Do not reset the database.

Do not drop existing tables or columns.

Do not use Prisma force-reset.

Do not use accept-data-loss.

Do not overwrite production data.

Do not apply changes to the live Neon database without explicit authorization.

Prevent missing-table runtime errors when introducing new Prisma models.

Clearly report any required database synchronization before deployment.

==================================================
27 — DEMO WORKSPACE AND BACKUP COMPATIBILITY
==================================================

Ensure the new navigation works correctly in both:

- Real restaurant workspaces
- Demo restaurant workspaces

Verify all navigation destinations against existing demo data.

Ensure demo navigation does not expose real restaurant information.

If new database-backed preferences are introduced, review their compatibility with backup and restore.

Personal favourites must remain associated with the correct user and workspace.

During restaurant ownership migration, do not automatically transfer the previous owner's personal navigation preferences to the new owner.

Preserve the existing backup, migration and demo isolation systems.

==================================================
28 — PERFORMANCE AND USER EXPERIENCE
==================================================

The main goal is to reduce navigation complexity and excessive scrolling.

The final default desktop sidebar should approximately contain:

QUICK ACCESS

- Overview
- Point of Sale
- Orders

MAIN MODULES

- Service & Operations
- Menu & Restaurant
- Customers & CRM
- Inventory & Suppliers
- Finance & Accounting
- Team & Workforce
- Marketing
- Reports & Analytics

BOTTOM UTILITIES

- Settings
- Help & Support
- Open online store

Favourites should appear only when configured.

The sidebar should remain compact when all accordions are closed.

Avoid excessive empty spacing.

Ensure important daily operations are accessible within one or two clicks wherever possible.

Keep module headings easy to scan.

Avoid unnecessary scrollbars.

Use the available screen height intelligently.

==================================================
29 — COMPLETE TESTING
==================================================

After implementation, perform actual functional testing.

Do not stop after writing code.

Test:

1. Every existing navigation link.
2. Every new navigation group.
3. Accordion opening and closing.
4. Automatic active group expansion.
5. Active link highlighting.
6. Nested route matching.
7. Breadcrumb updates.
8. Search functionality.
9. Keyboard navigation.
10. Favourites persistence.
11. Favourite removal and reordering.
12. Favourite permission restrictions.
13. Page-level tabs.
14. Direct URL navigation.
15. Existing bookmarks.
16. Browser back and forward.
17. Browser refresh.
18. Collapsed sidebar.
19. Sidebar flyout menus.
20. Mobile drawer.
21. Light mode.
22. Dark mode.
23. Notification badges.
24. Real-time badge updates.
25. Owner account.
26. Manager account.
27. Waiter account.
28. Kitchen account.
29. Cashier account.
30. Other supported roles.
31. Demo workspace.
32. Restaurant workspace isolation.
33. Settings navigation.
34. Reports navigation.
35. Financial functionality.
36. Inventory functionality.
37. Workforce functionality.
38. Marketing functionality.
39. Existing animations.
40. Page loading behaviour.

Perform practical browser testing using the available browser tools.

Verify that every original page is still reachable.

Test multiple viewport sizes.

Run the project's available:

- TypeScript checks
- ESLint checks
- Prisma validation
- Unit tests
- Integration tests
- Navigation tests
- Production build

Use pnpm and the existing project scripts.

Fix errors introduced by this implementation.

Clearly distinguish pre-existing issues from newly introduced issues.

Never claim that a test passed if it was not actually executed.

==================================================
30 — FINAL IMPLEMENTATION REPORT
==================================================

After completing the implementation, provide a detailed report containing:

1. Original navigation structure.
2. Final navigation structure.
3. Original navigation link count.
4. Final default visible navigation entry count.
5. Complete old-to-new route mapping.
6. Links moved into page-level tabs.
7. Links moved into centralized Settings.
8. Reports moved into Reports & Analytics.
9. Duplicate navigation removed.
10. New reusable components.
11. Files created and modified.
12. Database changes, if any.
13. Permission verification results.
14. Real-time synchronization results.
15. Mobile responsiveness results.
16. Light and dark mode results.
17. Browser testing results.
18. TypeScript and build results.
19. Remaining issues.
20. Missing functionality requiring future implementation.

Provide screenshots of the updated sidebar where browser tools are available.

Include screenshots showing:

- Default sidebar
- Expanded Inventory group
- Expanded Workforce group
- Collapsed sidebar
- Sidebar flyout
- Favourites
- Search results
- Centralized Settings
- Page-level tabs
- Mobile navigation
- Dark mode

Create a navigation audit document in the project containing the complete route mapping and testing results for a subsequent independent code review.

==================================================
FINAL IMPORTANT INSTRUCTIONS
==================================================

Implement this feature completely in my existing project.

Preserve my original TableOS design.

Preserve all existing business functionality.

Preserve existing database records.

Preserve all existing roles and permissions.

Preserve real-time synchronization.

Preserve existing animations.

Preserve existing URLs and bookmarks.

Preserve existing financial and inventory calculations.

Preserve existing backup and demo functionality.

Do not rebuild the entire software.

Do not create a separate application.

Do not generate placeholder pages.

Do not introduce fake functionality.

Do not remove working features simply to reduce the navigation count.

Do not modify unrelated modules unnecessarily.

Do not start implementing another project phase.

Do not commit, push or deploy changes unless I explicitly request it.

First inspect the actual codebase, then implement the restructuring, test everything thoroughly and provide the final implementation report.

The final result should feel like a mature, professional, scalable restaurant management SaaS application while maintaining the original identity of TableOS.