Final Master Prompt for Claude Code

PHASE 09.5 — COMPLETE SYSTEM PERFORMANCE, SECURITY,
SCALABILITY & PRODUCTION READINESS

Act as a Senior Software Architect, Performance Engineer,
Database Engineer, Security Engineer and QA Engineer.

You are working on my existing restaurant management
software called TableOS / Digital Restaurant.

The application has grown significantly through multiple
development phases. I now want a complete production
readiness audit, optimization and practical testing of
the entire application.

Your responsibility is to inspect the existing codebase,
identify weaknesses, implement appropriate improvements,
fix discovered issues and verify the results.

Do not stop after providing recommendations or an audit
report. Complete the safe implementation and testing work.

==================================================
01. UNDERSTAND THE EXISTING PROJECT
==================================================

First inspect the actual project architecture, dependencies,
database schema, API routes, components, authentication,
business logic and deployment configuration.

The existing technology stack includes:

- Next.js App Router
- React
- TypeScript
- Prisma ORM
- Neon PostgreSQL
- NextAuth
- Vercel deployment
- Cloudinary storage
- Gmail SMTP
- WhatsApp integration
- Google Gemini integration
- Real-time synchronization
- Role-based access control
- Demo and testing sandbox

Verify the actual installed versions and implementation
before making changes.

Audit every existing module, including:

- Owner Dashboard
- Staff Dashboards
- Customer QR Ordering
- Point of Sale
- Orders Management
- Kitchen Display System
- Live Floor Map
- Tables and QR Codes
- Reservations and Waitlist
- Delivery Management
- Rider Management
- Payments and Split Billing
- Digital Receipts
- Customer Management
- Reviews and Complaints
- Loyalty and Rewards
- Marketing Automation
- AI Marketing Studio
- Inventory and Suppliers
- Recipes and Food Costing
- Finance and Accounting
- Expenses and Profit Reports
- Staff, HR and Payroll
- Business Intelligence and Analytics
- Notifications
- Backup and Restore
- Demo Workspace
- Authentication and Security
- All remaining existing modules

Automatically discover any additional modules in the
codebase and include them in the audit.

==================================================
02. IMPORTANT PROJECT PROTECTION RULES
==================================================

- Preserve my existing UI design and design system.
- Preserve the original colors, typography, spacing,
  layouts, cards, buttons and sidebar design.
- Preserve existing working functionality.
- Preserve business rules and financial calculations.
- Preserve all existing data and relationships.
- Respect existing uncommitted changes.
- Avoid unrelated refactoring.
- Do not introduce duplicate systems.
- Never reset or delete the production database.
- Never use destructive Prisma commands.
- Never expose environment variables or secrets.
- Do not automatically purchase paid services.
- Do not deploy to production without approval.

If database changes are necessary, prepare a reviewed,
non-destructive migration and rollback strategy.

Check the actual database migration history before
choosing a migration method.

Perform all load testing and destructive test scenarios
in an isolated testing environment with synthetic data.

==================================================
03. REDIS AND SMART CACHING
==================================================

Audit the existing caching architecture.

Identify:

- Repeated database queries
- Frequently requested identical data
- Expensive calculations
- Unnecessary API calls
- Repeated dashboard aggregations

Implement appropriate caching for suitable data such as:

- Menu categories
- Restaurant public information
- Menu items
- Frequently accessed configuration
- Historical reports
- Public restaurant content

Evaluate existing Next.js caching capabilities before
introducing Redis or another external service.

If Redis is beneficial, implement a compatible optional
integration with graceful fallback and document the
required environment variables and possible costs.

Implement proper cache invalidation whenever relevant
data changes.

Financial balances, active payments, stock availability,
live orders, kitchen tickets and table statuses must
remain accurate and fresh.

Ensure cache keys are isolated by restaurant, workspace
and permissions wherever necessary.

Never allow cached data from one restaurant or account
to appear in another restaurant or account.

==================================================
04. DEBOUNCE AND SEARCH OPTIMIZATION
==================================================

Audit every search input throughout the application.

Implement appropriate debouncing for:

- Customer search
- Menu search
- Inventory search
- Staff search
- Order search
- Supplier search
- Global dashboard search
- Delivery search
- Reports and filters

Use approximately 250–400ms where appropriate.

Cancel obsolete requests.
Prevent duplicate API calls.
Prevent older responses from replacing newer results.
Support instant local filtering where data is already
available in memory.

==================================================
05. IMAGE AND FRONTEND OPTIMIZATION
==================================================

Audit and optimize:

- Lazy loading
- Next.js Image usage
- Cloudinary image transformations
- Image dimensions
- Responsive images
- Image compression
- Unnecessary large image downloads
- JavaScript bundle size
- Dynamic imports
- Code splitting
- Unnecessary component re-renders
- Heavy chart libraries
- Unused dependencies
- Font loading
- Layout shifts

Prioritize important visible images and defer
off-screen images appropriately.

Maintain image quality and existing visual appearance.

==================================================
06. PAGINATION AND LARGE DATA HANDLING
==================================================

Audit all pages displaying large datasets.

Implement appropriate server-side pagination,
filtering and sorting for:

- Orders
- Customers
- Payments
- Transactions
- Inventory movements
- Audit logs
- Reviews
- Complaints
- Staff attendance
- Delivery history
- Financial reports
- Notifications

Prevent unnecessary loading of entire database tables.

Use cursor-based pagination where appropriate.

Ensure filters, totals, summaries and exports remain
accurate across the complete matching dataset.

Test using realistic large datasets.

==================================================
07. USER EXPERIENCE AND LOADING STATES
==================================================

Review and improve the existing:

- Skeleton loaders
- Loading indicators
- Empty states
- Error states
- Retry buttons
- Optimistic UI
- Responsive layouts
- Form submission states
- Button loading states
- Navigation transitions

Prevent:

- Blank screens
- Layout jumping
- Unnecessary full-page reloads
- Duplicate submissions
- Frozen buttons
- Infinite loading states
- Artificial delays that block functionality

Use optimistic UI only where safe and provide proper
rollback when a request fails.

Payment confirmations and other sensitive operations
must reflect confirmed server-side results.

Maintain compatibility with desktop, tablet, mobile
and touchscreen POS devices.

==================================================
08. COMPLETE AUTHENTICATION AND SECURITY AUDIT
==================================================

Review all existing security implementations.

Verify and improve:

- Secure password hashing
- Staff PIN protection
- Password reset flow
- Session expiration
- Session invalidation
- Secure cookies
- Authentication middleware
- Server-side authorization
- Role-based access control
- Input validation
- SQL injection prevention
- XSS prevention
- CSRF protection where applicable
- Safe file uploads
- Secure API routes
- Sensitive data protection
- Rate limiting
- Brute-force protection
- Server-side secret management
- Safe error messages
- Security headers

Ensure private API keys remain server-side.

Prevent Prisma and other server-only modules from
being bundled into browser components.

Check every role, including:

- Owner
- Manager
- Cashier
- Waiter
- Kitchen Staff
- Delivery Rider
- Customer
- Other existing roles

Verify permissions at the server and database-access
layers, including direct API requests.

Hiding sidebar links alone is insufficient.

==================================================
09. MULTI-RESTAURANT DATA ISOLATION
==================================================

This is extremely important because the software is
intended to support multiple restaurant owners.

Verify that Restaurant A cannot access Restaurant B's:

- Orders
- Customers
- Payments
- Staff records
- Inventory
- Financial data
- Reports
- Delivery information
- Documents
- Backups
- Settings
- Marketing content
- Notifications

Audit restaurantId, ownerId and workspace scoping
throughout the application.

Check isolation across:

- API routes
- Server actions
- Database queries
- Cache entries
- Real-time subscriptions
- File storage
- Background jobs
- Exports
- Backup and restore
- Browser storage

Verify that switching accounts completely clears or
isolates previous account data.

Test using multiple independent test restaurants.

==================================================
10. DATABASE AND PRISMA OPTIMIZATION
==================================================

Perform a complete Prisma and PostgreSQL performance
audit.

Identify and fix:

- N+1 query problems
- Missing database indexes
- Duplicate queries
- Unnecessary joins
- Excessive include statements
- Unnecessary field selection
- Slow aggregate calculations
- Full table scans where avoidable
- Inefficient filtering
- Long-running transactions
- Connection leaks
- Excessive Prisma Client instances
- Database connection exhaustion
- Race conditions

Review frequently queried fields and create appropriate
indexes based on actual query patterns and measurements.

Review Neon PostgreSQL connection pooling and Prisma
connection management for Vercel deployment.

Preserve direct connections wherever persistent database
sessions or PostgreSQL notification listeners require them.

Use database transactions for related operations that
must succeed or fail together.

Verify database schema consistency and identify missing
tables, columns, relationships or unapplied schema changes.

==================================================
11. REAL-TIME SYNCHRONIZATION OPTIMIZATION
==================================================

Real-time updates are one of my highest priorities.

Audit the complete live synchronization system.

When any relevant change occurs, all authorized screens
should update automatically as quickly as possible.

Cover:

- New orders
- Order status changes
- Kitchen tickets
- Order counts
- Table availability
- Occupied tables
- Reserved tables
- Cleaning status
- Payments
- Pending bills
- Revenue
- Inventory deductions
- Stock availability
- Customer loyalty points
- Reservations
- Delivery updates
- Rider assignments
- Notifications
- Dashboard counters

Identify and eliminate unnecessary aggressive polling,
duplicate subscriptions and repeated API requests.

Review:

- Event-driven updates
- Subscription cleanup
- Automatic reconnection
- Missed event recovery
- Duplicate event handling
- Stale data handling
- Browser tab visibility
- Network interruption recovery
- Cross-device synchronization
- Vercel compatibility

Use safe fallback synchronization when live connections
are unavailable.

Target sub-second synchronization under normal operating
conditions wherever technically achievable.

Measure actual end-to-end synchronization latency using
independent browser sessions.

Report real measured results in milliseconds.

==================================================
12. BACKGROUND JOBS AND QUEUES
==================================================

Move suitable time-consuming work into reliable
background processing where appropriate.

Evaluate:

- Email receipts
- WhatsApp notifications
- Marketing campaigns
- Report generation
- Backup generation
- Large exports
- Image processing
- Scheduled tasks

Implement appropriate:

- Retry mechanisms
- Exponential backoff
- Job deduplication
- Failure tracking
- Delivery status tracking
- Safe recovery
- Persistent job storage where required

Ensure compatibility with Vercel's execution environment.

An email or WhatsApp failure must not reverse a
successfully completed payment.

Prevent duplicate messages during retries.

==================================================
13. RATE LIMITING AND TRAFFIC MANAGEMENT
==================================================

Implement appropriate rate limiting for:

- Login
- Staff PIN login
- Password reset
- OTP requests
- Public APIs
- Customer ordering
- Review submission
- Contact forms
- AI generation
- File uploads
- Expensive report generation

Ensure legitimate restaurant users sharing the same
Wi-Fi network can continue using the application.

Review Vercel scaling capabilities before introducing
additional load balancing infrastructure.

Use shared rate-limit storage where distributed server
instances require it.

==================================================
14. IDEMPOTENCY AND DUPLICATE PREVENTION
==================================================

This is critical for restaurant operations and financial
accuracy.

Implement reliable duplicate prevention for:

- Placing orders
- POS checkout
- Online payments
- Cash payments
- Split payments
- Refunds
- Inventory deductions
- Loyalty point transactions
- Expense entries
- Supplier payments
- Delivery COD settlements
- Payment webhooks

Handle scenarios involving:

- Double-clicking buttons
- Slow internet
- Browser refresh
- Repeated API requests
- Network retries
- Multiple devices
- Simultaneous staff actions

Use persistent idempotency keys, database constraints,
atomic operations and transactions where appropriate.

A repeated request must never accidentally create a
duplicate financial transaction.

Test concurrent operations against the same order,
payment, table and inventory item.

==================================================
15. API TIMEOUTS AND CIRCUIT BREAKERS
==================================================

Audit external service integrations, including:

- Gmail SMTP
- WhatsApp
- Cloudinary
- Google Gemini
- Payment providers
- Maps and location services
- Other external services

Implement appropriate:

- Request timeouts
- Cancellation
- Limited retries
- Exponential backoff
- Circuit breakers where justified
- Graceful fallback
- User-friendly error handling

If an external service becomes unavailable, preserve
the availability of unrelated restaurant operations.

Prevent infinite retries and retry storms.

==================================================
16. BACKUP, RECOVERY AND ROLLBACK
==================================================

Review the entire existing backup and restore system.

Verify:

- Automatic backup capability
- Manual backups
- Complete data coverage
- Encrypted backups
- Cloudinary storage
- Backup integrity
- Backup retention
- Restore validation
- Owner migration
- Selective restore
- Conflict resolution
- Recovery from failed restoration

Perform a practical backup and restore test using an
isolated temporary restaurant.

Compare original and restored record counts,
relationships and important financial totals.

Review deployment rollback procedures and database
migration compatibility.

Prepare a safe recovery strategy for failed deployments
and schema changes.

==================================================
17. MEMORY LEAKS AND RESOURCE MANAGEMENT
==================================================

Inspect the entire application for:

- Memory leaks
- Unclosed database connections
- Unnecessary timers
- Duplicate intervals
- Unremoved event listeners
- Unclosed subscriptions
- Repeated API calls
- Infinite React effects
- Excessive state updates
- Unbounded caches
- Large retained objects
- Background activity in inactive tabs

Test long-running dashboard sessions.

Restaurant staff may keep kitchen displays, POS screens
and dashboards open for many hours continuously.

Verify that performance remains stable over time.

==================================================
18. ERROR MONITORING AND OBSERVABILITY
==================================================

Improve the existing logging and monitoring system.

Track appropriate metrics for:

- API response times
- Failed requests
- Database query duration
- Slow endpoints
- Authentication failures
- Background job failures
- Real-time connection status
- Synchronization latency
- External service failures
- Payment processing errors
- Unexpected application errors

Use structured logs with sensitive information redacted.

Never log passwords, PINs, API keys, authentication
tokens or unnecessary customer information.

Reuse existing monitoring capabilities wherever possible.

==================================================
19. REALISTIC LOAD AND STRESS TESTING
==================================================

Create a repeatable automated performance testing suite
using k6, Artillery or another suitable testing tool.

Run tests against an isolated production-mode build with
a separate test database and synthetic restaurant data.

Do not use the development server as the final
performance benchmark.

Prepare realistic datasets containing approximately:

- 10 test restaurants
- 100 staff members
- 10,000 customers
- 50,000 historical orders
- 100,000 order items
- 30,000 payment records
- Inventory movements
- Financial transactions
- Reviews and complaints
- Reservations and deliveries

Adjust dataset size if required by available test
resources and report the actual dataset used.

Run progressive load tests at:

- 10 concurrent users
- 25 concurrent users
- 50 concurrent users
- 100 concurrent users
- 250 concurrent users
- 500 concurrent users
- 1,000 concurrent users where safely supported

Simulate realistic user behavior, including normal
thinking time between actions.

Test a combination of customers and restaurant staff.

Include realistic scenarios such as:

- Customers scanning QR codes
- Customers browsing menus
- Customers placing orders
- Waiters updating tables
- Kitchen staff updating tickets
- Cashiers processing simulated payments
- Customers making reservations
- Delivery riders updating statuses
- Managers checking reports
- Owners viewing live dashboards

Also perform controlled spike, sustained-load and
recovery tests.

Use mocked external services to prevent real charges,
emails, WhatsApp messages or customer notifications.

Increase load gradually and stop escalating when
resource limits, excessive errors or instability occur.

Record the actual reason for stopping.

==================================================
20. REAL RESTAURANT BUSINESS SCENARIOS
==================================================

Practically test the following scenarios.

Scenario 1 — Restaurant Rush Hour

Multiple customers place orders simultaneously while
kitchen staff, waiters and cashiers use their dashboards.

Scenario 2 — Last Available Stock

Multiple customers attempt to order the final available
quantity of the same dish.

Verify stock accuracy and overselling prevention.

Scenario 3 — Simultaneous Table Booking

Two customers attempt to reserve the same table for
the same time.

Verify existing booking conflict rules.

Scenario 4 — Duplicate Payment

A customer submits payment multiple times because of
slow internet.

Verify only one payment is recorded for the same
payment attempt.

Scenario 5 — Network Interruption

Disconnect and reconnect customer and staff sessions.

Verify synchronization recovery and data consistency.

Scenario 6 — External Service Failure

Simulate email, WhatsApp, Cloudinary and AI service
failures.

Verify restaurant operations continue safely.

Scenario 7 — Multiple Restaurant Owners

Simulate multiple owners and staff members working
simultaneously in separate restaurant workspaces.

Verify complete data isolation.

Scenario 8 — Financial Consistency

Complete orders, cancellations, refunds, discounts,
split payments, inventory deductions and settlements.

Verify all related accounting and reporting totals.

Scenario 9 — Demo Workspace

Verify all demo operations remain isolated and no real
payments, messages or external notifications occur.

Scenario 10 — Long-Running Operations

Keep simulated POS, kitchen and owner dashboards active
for a sustained period.

Measure resource usage and performance degradation.

==================================================
21. PERFORMANCE TARGETS
==================================================

Use the following as initial engineering targets.

- Common API response time p95 below 500ms
- Common write operations p95 below 1 second
- Real-time synchronization p95 below 1 second
- Unexpected request failure rate below 1%
- Zero duplicate financial transactions
- Zero unauthorized cross-restaurant data access
- Zero unintended data loss
- Zero unresolved critical runtime errors

Measure heavier reports and exports separately.

If a target cannot be achieved, identify the exact
bottleneck, optimize it where possible and report the
remaining limitation.

Do not fabricate results or claim untested capacity.

==================================================
22. VERCEL PRODUCTION COMPATIBILITY
==================================================

Review production compatibility with:

- Vercel Functions
- Serverless execution
- Database connection limits
- Function execution timeouts
- Cold starts
- Deployment regions
- Neon PostgreSQL
- Environment variables
- Real-time synchronization
- Background jobs
- File uploads
- Scheduled tasks
- Storage limits
- Cache behavior

Check current official documentation where necessary.

Identify potential hosting costs and plan limitations.

Prioritize improvements compatible with the existing
hosting setup.

Explain any paid infrastructure requirements before
introducing them.

==================================================
23. FINAL VALIDATION
==================================================

Run all applicable existing and newly required checks.

Including:

- Prisma schema validation
- Prisma Client generation
- TypeScript checking
- ESLint
- Unit tests
- Integration tests
- End-to-end tests
- Production build
- Browser runtime testing
- Mobile responsiveness testing
- Multi-session testing
- Load testing
- Database consistency checks

Fix discovered regressions and repeat affected tests.

Verify there are no new hydration errors, server-only
module leaks, missing database tables, broken routes
or unexpected browser console errors.

==================================================
24. REQUIRED FINAL REPORT
==================================================

Provide a detailed final report containing:

1. Executive summary
2. Existing architecture assessment
3. Issues discovered with file locations
4. Critical issues fixed
5. Performance improvements implemented
6. Security improvements implemented
7. Database optimizations
8. Real-time synchronization results
9. Load testing results
10. Before and after performance comparison
11. Remaining limitations
12. Hosting and infrastructure recommendations
13. Required environment variables
14. Database migration instructions
15. Rollback instructions
16. Files modified
17. Tests performed
18. Tests that could not be performed
19. Remaining production blockers
20. Recommended Git commit message

Include a performance results table containing:

Concurrent Users
Requests Per Second
Average Response Time
P95 Response Time
P99 Response Time
Error Rate
Database Connections
Real-Time Sync Latency
CPU Usage Where Available
Memory Usage Where Available
Pass / Fail

Report the highest successfully tested stable load.

Clearly identify whether results were measured locally,
in staging or on Vercel.

Provide a final readiness assessment using:

- READY
- READY WITH LIMITATIONS
- NEEDS IMPROVEMENT
- CRITICAL ISSUES REMAIN

==================================================
25. EXECUTION INSTRUCTIONS
==================================================

Work through this phase systematically.

Step 1 — Inspect the complete existing application.
Step 2 — Establish baseline performance measurements.
Step 3 — Identify issues and prioritize them.
Step 4 — Implement safe improvements.
Step 5 — Test each improvement.
Step 6 — Perform integration and regression testing.
Step 7 — Perform realistic load testing.
Step 8 — Fix remaining issues.
Step 9 — Repeat measurements.
Step 10 — Deliver the final report.

Maintain a checklist of all requirements during execution.

Do not mark a requirement complete without evidence.

Do not introduce unnecessary infrastructure simply
because it appears in this prompt.

Make architecture decisions based on the actual
application, measured bottlenecks and production needs.

Preserve the existing TableOS design language and
all working restaurant functionality.

My goal is to make this software fast, reliable,
secure, scalable and suitable for real restaurant
businesses with multiple simultaneous users.

Begin by inspecting the existing codebase and continue
through implementation, optimization and verification.