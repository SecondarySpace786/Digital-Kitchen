PHASE 06.5 — SMART CUSTOMER RECOGNITION,
COMPLAINT MANAGEMENT & SERVICE RECOVERY SYSTEM

PROJECT — TABLEOS SMART RESTAURANT MANAGEMENT SOFTWARE

Act as a senior full-stack software engineer, restaurant technology specialist, database architect and professional SaaS UI/UX designer.

I want you to implement a complete Smart Customer Recognition, Complaint Management and Service Recovery System inside my existing TableOS software.

This is an extension of Phase 06 — Advanced Customer Experience.

The primary objective is to help restaurant owners and authorized staff remember previous customer complaints, recognize returning customers automatically, prevent repeated service mistakes and improve customer satisfaction.

This system must work across the complete restaurant ecosystem.

Implement actual working frontend, backend, database integration, real-time synchronization, permissions, analytics, notifications, demo data and practical testing.

Do not stop after creating an implementation plan or UI mockups.

==================================================
01 — CORE BUSINESS REQUIREMENT
==================================================

Understand this requirement carefully.

Suppose a customer previously visited a restaurant and submitted a complaint regarding:

- Cold food
- Late service
- Incorrect order
- Poor food quality
- Missing items
- Incorrect billing
- Poor delivery experience
- Staff behaviour
- Any other restaurant-related issue

After several days or months, the same customer returns.

The customer might:

- Scan a table QR code and place an order
- Place an online delivery order
- Make a table reservation
- Join a waitlist
- Place a takeaway order
- Place an order through POS
- Check in at the restaurant
- Contact the restaurant through an existing supported channel

The system should automatically recognize the returning customer when a sufficiently reliable customer identity becomes available.

It should immediately check their previous complaint history and active service recovery requirements.

Relevant authorized restaurant staff should receive an internal notification so they can provide better service and avoid repeating previous mistakes.

The customer must never see internal service attention flags, confidential staff notes, internal classifications or management instructions.

The customer should continue receiving the normal professional customer-facing experience.

Customers may still access their own submitted complaints and appropriate public resolution updates.

The purpose is improved customer service, fair treatment and complaint resolution.

Do not create a customer punishment system or automatic blacklist.

==================================================
02 — AUDIT THE EXISTING SOFTWARE FIRST
==================================================

Before implementing anything, thoroughly inspect the existing project.

Review:

- Prisma database schema
- Existing Customer and CRM models
- Guest Reviews
- Existing complaint functionality
- Phase 06 customer experience implementation
- Customer profiles
- Customer identification
- Customer authentication
- QR ordering
- Table sessions
- Group ordering
- Online orders
- Delivery
- Takeaway
- Bookings
- Waitlist
- POS
- Payments
- Kitchen Display
- Live Floor Map
- Waiter workspace
- Staff and workforce management
- Role-based permissions
- Notifications
- Existing real-time synchronization
- Finance and accounting
- Inventory management
- Activity logs
- Backup and restore
- Demo and testing workspace

Identify what already exists.

Reuse and extend existing functionality.

Avoid creating duplicate complaint systems, customer profiles, notification services, database records or business logic.

If Phase 06 has already implemented basic complaints, upgrade that implementation into this complete system.

==================================================
03 — STRICT DESIGN REQUIREMENTS
==================================================

My existing application has an established TableOS design system.

All new functionality must follow my original software design.

Preserve:

- Original TableOS logo
- Original restaurant branding
- Existing typography
- Existing fonts
- Existing orange and golden accents
- Existing background colors
- Existing rounded cards
- Existing buttons
- Existing dark charcoal components
- Existing table designs
- Existing modal designs
- Existing input fields
- Existing icons
- Existing light and dark themes
- Existing animations
- Existing dashboard layout
- Existing header and footer
- Existing sidebar architecture

Use existing reusable components wherever possible.

Use professional Lucide icons.

Do not introduce unrelated dashboard layouts.

Do not create excessive colorful cards or unnecessary decorations.

Keep the interface clean, premium, responsive and easy to understand.

==================================================
04 — DEDICATED COMPLAINTS MANAGEMENT PAGE
==================================================

Create a dedicated Complaints navigation destination inside the existing Customers & CRM sidebar group.

Final structure:

Customers & CRM

- Customers
- Guest Reviews
- Complaints
- Loyalty & Rewards where available

Suggested route:

/dashboard/customers/complaints

Adapt the route to the existing application architecture.

The Complaints page must follow the existing TableOS page layout.

Include the following page-level tabs:

1. Overview
2. All Complaints
3. Returning Customers
4. Follow-ups
5. Service Recovery
6. Analytics

Include professional page actions:

- Add Complaint
- Refresh
- Export
- Filters

Use correct breadcrumbs.

Customers & CRM / Complaints

Preserve the current single-open sidebar accordion behaviour and original navigation link styling.

Do not add separate sidebar links for every complaint-related feature.

==================================================
05 — COMPLAINTS OVERVIEW DASHBOARD
==================================================

Create a professional complaint management dashboard.

Include dynamically calculated KPI cards:

- Total Complaints
- Open Complaints
- Pending Complaints
- Under Investigation
- Resolved Complaints
- Overdue Complaints
- Critical Complaints
- Returning Customers Requiring Attention
- Average Response Time
- Average Resolution Time
- Customer Recovery Rate
- Total Compensation Cost

Use existing animated counters and card styling.

Provide relevant comparison indicators against previous periods where sufficient information exists.

Include date filters:

- Today
- Yesterday
- Last 7 Days
- Last 30 Days
- This Month
- Last Month
- Custom Range

Include useful visualizations:

- Complaint trends
- Complaints by category
- Complaints by service channel
- Resolution performance
- Repeat complaint trends
- Most reported dishes
- Customer recovery performance

Display an actionable list of:

- Recent complaints
- Critical unresolved complaints
- Returning customers currently active
- Overdue follow-ups
- Complaints awaiting manager approval

All figures must come from actual restaurant data.

Do not use hardcoded statistics.

==================================================
06 — CREATE AND REGISTER COMPLAINTS
==================================================

Implement a professional Add Complaint form.

Allow authorized staff to register complaints received through:

- Customer-facing complaint form
- Guest Reviews
- In-person complaint
- Phone call
- WhatsApp
- Email
- Delivery complaint
- POS interaction
- Manager observation
- Other supported channels

External complaints received manually may be recorded by staff.

Do not claim automatic WhatsApp or email ingestion unless the existing integration actually supports it.

COMPLAINT INFORMATION

- Automatically generated complaint reference
- Customer name
- Customer phone
- Customer email
- Existing customer profile
- Related order
- Related reservation
- Related delivery
- Table number
- Restaurant zone
- Related dish
- Related kitchen station
- Relevant employee
- Complaint source
- Complaint category
- Complaint title
- Detailed description
- Priority
- Date and time
- Attachments
- Assigned staff member
- Internal notes

Allow searching existing customers by authorized identifiers.

Automatically retrieve relevant order information where available.

Support complaints from unidentified guests without creating false customer matches.

Allow authenticated staff to register complaints on behalf of customers.

Provide clear form validation.

Prevent accidental duplicate submissions.

Generate unique complaint references.

Example:

CMP-2026-0001

==================================================
07 — COMPLAINT CATEGORIES
==================================================

Support structured complaint categories.

FOOD QUALITY

- Cold food
- Overcooked food
- Undercooked food
- Incorrect taste
- Poor presentation
- Incorrect portion size
- Food freshness
- Food safety concern
- Allergy-related concern

SERVICE

- Slow service
- Waiter unavailable
- Staff behaviour
- Poor communication
- Incorrect service
- Delayed bill

ORDER ISSUES

- Incorrect dish
- Missing item
- Incorrect customization
- Duplicate item
- Cancelled order
- Delayed order

PAYMENT AND BILLING

- Incorrect bill
- Duplicate charge
- Incorrect discount
- Payment issue
- Refund delay

DELIVERY

- Late delivery
- Damaged packaging
- Missing delivery items
- Incorrect delivery
- Food temperature
- Delivery staff behaviour

RESTAURANT ENVIRONMENT

- Cleanliness
- Seating arrangement
- Noise
- Air conditioning
- Table condition
- Washroom cleanliness

BOOKINGS

- Incorrect booking
- Reservation delay
- Table unavailable
- Incorrect seating capacity

OTHER

- General feedback
- Suggestions
- Other complaints

Allow owners to create and manage custom complaint categories.

Preserve historical category references.

==================================================
08 — COMPLAINT PRIORITY AND STATUS MANAGEMENT
==================================================

Implement complaint priority levels:

- Low
- Medium
- High
- Critical

Implement complaint workflow statuses:

- New
- Acknowledged
- Assigned
- Under Investigation
- In Progress
- Awaiting Customer Response
- Awaiting Manager Approval
- Resolved
- Closed
- Reopened

Track:

- Creation time
- First response time
- Acknowledgement time
- Assignment time
- Resolution time
- Closure time
- Reopening time

Maintain complete status history.

Every status change must record:

- Previous status
- New status
- Authorized staff member
- Timestamp
- Relevant notes

Prevent unauthorized status changes.

Allow authorized managers to reopen complaints when an issue occurs again.

Do not allow routine deletion of complaint history.

Support authorized archival and appropriate data retention workflows.

==================================================
09 — AUTOMATIC CUSTOMER RECOGNITION ENGINE
==================================================

This is the most important feature of this phase.

Implement a centralized server-side customer recognition service.

The service must be reusable across all relevant restaurant modules.

Whenever a customer is identified, check for:

- Existing verified customer account
- Existing customer relationship
- Verified phone number
- Verified email address
- Authorized customer session
- Existing CRM customer identifier

Normalize phone numbers consistently.

Support Pakistani phone formats such as:

03001234567
+923001234567
00923001234567

Handle international phone numbers using appropriate country codes.

Normalize email addresses according to the existing authentication and customer identity rules.

CUSTOMER MATCHING RULES

High-confidence identification:

- Existing authenticated customer ID
- Verified customer account
- Verified phone number linked to one customer
- Verified email linked to one customer

Uncertain identification:

- Unverified guest email
- Unverified phone number
- Shared family contact information
- Multiple customer records using the same identifier

Uncertain matches should require an appropriate verification or authorized staff confirmation before associating private complaint history.

Never automatically match customers using only:

- Customer name
- Similar spelling
- Table number
- Delivery address
- IP address
- Device fingerprint

Never reveal private complaint details based on an unverified email or phone number entered into a public form.

Do not automatically merge uncertain customer profiles.

All matching must be restricted to the current restaurant workspace.

Never expose complaint history from another restaurant.

==================================================
10 — AUTOMATIC RECOGNITION ACROSS ALL CHANNELS
==================================================

Integrate the recognition engine with the following workflows.

A. QR TABLE ORDERING

When a previously identified customer joins a table session or submits an order:

- Check existing complaint history.
- Detect active service follow-ups.
- Notify authorized staff.
- Associate the service attention with the correct session.

B. ONLINE DELIVERY

When a recognized customer places a delivery order:

- Check previous relevant delivery complaints.
- Notify delivery management.
- Show relevant packing instructions.
- Show relevant service instructions.

C. TABLE BOOKINGS

When an identified customer creates a reservation:

- Check complaint history.
- Add an internal follow-up indicator.
- Notify authorized reservation staff.
- Provide relevant information before customer arrival.

D. WAITLIST

When a recognized customer joins a waitlist:

- Detect relevant service recovery requirements.
- Notify authorized reception staff.

E. POS

When a cashier or authorized employee selects an existing customer:

- Check customer service history.
- Display appropriate internal information.
- Show approved compensation where applicable.

F. TAKEAWAY

Check previous takeaway, food quality and packaging complaints.

G. CUSTOMER CHECK-IN

When a reservation customer arrives:

- Re-evaluate active service attention requirements.
- Notify the relevant waiter or manager.

H. CUSTOMER CRM

When an authorized employee opens a customer profile:

- Display appropriate complaint history.
- Display active follow-ups.
- Display previous resolutions.
- Display service recovery actions.

I. GROUP ORDERING

When multiple participants share a table:

- Associate complaints with the correct identified participant.
- Do not apply one participant's private complaint history to everyone.
- Do not reveal complaint information to other participants.

If a customer is anonymous, continue normal service until reliable identification becomes available.

==================================================
11 — SMART INTERNAL CUSTOMER ALERTS
==================================================

Create a professional real-time internal alert system.

Example alert:

Returning Customer — Service Attention Required

Customer:
Bilal Ahmed

Current Table:
T-08

Previous Complaints:
2

Last Complaint:
12 December 2026

Previous Issue:
Food was served cold and preparation was delayed.

Recommended Actions:

- Verify food temperature before serving.
- Monitor preparation time.
- Follow up after serving.

Available Actions:

- View History
- Acknowledge
- Assign Manager
- Add Internal Note
- Start Follow-up
- Mark Follow-up Completed

Display only the information appropriate to the current user's permissions.

ALERT BEHAVIOUR

- Immediately display relevant internal notifications.
- Use the existing notification center.
- Support appropriate optional notification sounds.
- Display timestamp.
- Link to the relevant complaint, order or booking.
- Record acknowledgement.
- Track assigned staff.
- Prevent duplicate alerts.
- Update acknowledgement status across staff devices.
- Escalate unacknowledged alerts according to configuration.

Avoid repeatedly displaying the same alert during every page refresh.

Create a single relevant service attention event per complaint, customer visit and applicable workflow.

A booking followed by check-in or ordering should update the related visit context instead of producing uncontrolled duplicate alerts.

==================================================
12 — CUSTOMER SERVICE ATTENTION INDICATORS
==================================================

Implement internal service attention states.

CRITICAL

For serious unresolved issues requiring immediate management attention.

ATTENTION REQUIRED

For relevant previous complaints that require service follow-up.

FOLLOW-UP PENDING

For resolved complaints requiring customer satisfaction follow-up during a subsequent visit.

RECOVERED

For successfully completed service recovery.

NORMAL

For customers without active service attention requirements.

Use existing design tokens.

Suggested indicators:

- Red for critical
- Orange for attention required
- Yellow for follow-up pending
- Green for recovered
- Neutral for normal

Use meaningful icons and readable labels in addition to colors.

Important rules:

- These states represent service requirements.
- Never label customers as bad, dangerous, difficult or problematic.
- Do not automatically increase prices or restrict customer access.
- Do not automatically reject bookings or orders.
- Do not permanently retain negative service indicators.
- Allow authorized managers to review and correct classifications.
- Separate historical complaints from current service attention.

The owner should be able to configure follow-up duration and reminder rules.

==================================================
13 — LIVE FLOOR MAP INTEGRATION
==================================================

Integrate relevant service attention indicators into the existing Live Floor Map.

Example:

Table T-08

Occupied
4 Guests
Service Attention Required

Display a compact internal icon or badge on relevant table cards.

When authorized staff select the indicator, show:

- Current service requirements
- Relevant customer information where permitted
- Related complaint category
- Assigned staff
- Follow-up instructions
- Acknowledgement status

Preserve existing:

- Table availability
- Occupancy
- Reservation state
- Cleaning state
- Table timers
- Order totals
- Waiter requests
- Floor map layout

Do not replace or interfere with the existing table status system.

Remove active table indicators when the associated visit ends.

Preserve the complaint history in the authorized customer profile.

==================================================
14 — ORDERS AND POS INTEGRATION
==================================================

Integrate service attention indicators into:

- Orders listing
- Order details
- POS customer selection
- POS order creation
- Held orders
- Takeaway orders
- Payment workspace where appropriate

Example:

Order ORD-45821
Returning Guest — Follow-up Required

Display relevant instructions such as:

- Confirm order customization.
- Verify final bill.
- Confirm all items before handover.
- Manager follow-up requested.

Only authorized employees should see these instructions.

Never include confidential internal notes in customer receipts, order confirmation emails or public order tracking.

==================================================
15 — KITCHEN DISPLAY INTEGRATION
==================================================

Integrate relevant food preparation instructions into the existing Kitchen Display.

Example:

Order ORD-45821

Service Quality Check

- Confirm correct spice level.
- Verify food temperature.
- Confirm selected add-ons.

Kitchen staff should only receive relevant operational instructions.

Do not display:

- Complete personal customer information
- Customer phone numbers
- Previous compensation amounts
- Confidential staff notes
- Complete complaint history
- Unrelated complaint details

Ensure allergy-related instructions remain clearly distinguishable from ordinary food preferences.

Do not treat historical complaints as confirmed current allergy information without appropriate customer disclosure or confirmation.

Preserve existing kitchen ticket functionality and status transitions.

==================================================
16 — DELIVERY MANAGEMENT INTEGRATION
==================================================

Display relevant service attention instructions inside existing delivery management.

Examples:

- Verify packaging before dispatch.
- Confirm all ordered items.
- Check drinks and sauces.
- Confirm delivery instructions.
- Monitor delivery time.

Allow authorized staff to complete a dispatch checklist.

Track checklist completion and responsible employee.

Keep delivery customer-facing tracking free from internal complaint classifications.

Do not start implementing the complete Phase 08 delivery roadmap.

Integrate with the existing delivery architecture only.

==================================================
17 — BOOKINGS AND RECEPTION INTEGRATION
==================================================

When a previously identified customer makes a booking, display an appropriate internal service indicator.

Example:

Bilal Ahmed
4 Guests
8:00 PM
Previous Service Follow-up Required

Allow authorized reception staff to:

- View relevant service instructions.
- Acknowledge the alert.
- Assign a manager.
- Add a booking-specific internal note.
- Schedule a follow-up.

Provide an optional reminder before arrival.

Allow management to configure the reminder timing.

Ensure the customer does not see confidential internal information on the public booking page or booking confirmation.

==================================================
18 — CUSTOMER PROFILE AND COMPLETE TIMELINE
==================================================

Extend the existing Customer CRM profile with relevant tabs.

Suggested tabs:

- Overview
- Order History
- Complaints
- Service Recovery
- Follow-ups
- Internal Notes
- Activity Timeline

Preserve existing customer profile functionality.

Display appropriate information:

- Total visits
- Total orders
- Last visit
- Total spending
- Total complaints
- Open complaints
- Resolved complaints
- Previous complaint categories
- Previous resolutions
- Compensation history
- Current follow-up status

Create a chronological customer activity timeline.

Example:

05 December
Customer placed first order.

12 December
Customer registered a cold food complaint.

12 December
Manager acknowledged complaint.

12 December
Replacement dish provided.

29 December
Customer returned through a table booking.

29 December
Staff received service attention notification.

29 December
Manager completed service follow-up.

29 December
Customer submitted a positive review.

29 December
Service recovery completed.

Allow authorized users to filter timeline events.

Ensure historical entries accurately reference the original records.

==================================================
19 — SMART SERVICE RECOVERY MANAGEMENT
==================================================

Create a Service Recovery workflow for authorized restaurant management.

Managers should be able to select appropriate actions:

- Apology
- Manager meeting
- Priority attention
- Complimentary drink
- Complimentary dessert
- Replacement dish
- Discount
- Discount voucher
- Partial refund
- Full refund
- Custom compensation
- Follow-up call
- Other recovery action

Each recovery record should include:

- Related complaint
- Related customer
- Related visit
- Related order
- Action type
- Reason
- Financial value
- Assigned staff
- Approval status
- Approved by
- Completion status
- Completion time
- Internal notes

Implement appropriate approval rules.

Example:

A waiter may request a complimentary dish.

An authorized manager approves or rejects the request.

The existing business workflow records the approved action.

Prevent unauthorized compensation.

Prevent duplicate redemption or duplicate refunds.

Do not automatically issue financial compensation simply because a customer has previous complaints.

==================================================
20 — FINANCE, INVENTORY AND POS INTEGRATION
==================================================

Integrate approved recovery actions with the existing financial and operational architecture.

COMPLIMENTARY DISH

- Record approved complimentary item.
- Deduct ingredients using existing inventory logic.
- Record the applicable cost.
- Preserve financial reporting accuracy.

REPLACEMENT DISH

- Reference the original order item.
- Record replacement reason.
- Record additional ingredient consumption where applicable.
- Avoid charging the customer twice.

DISCOUNT

- Apply authorized discount rules.
- Record the approval.
- Update the appropriate financial values.

REFUND

- Use existing refund functionality.
- Prevent refunds exceeding eligible paid amounts.
- Preserve original payment records.
- Maintain transaction history.
- Update financial reports correctly.

VOUCHER

- Use existing supported voucher functionality.
- Track issuance and redemption.
- Respect expiry and restaurant ownership.

All financial values must use the existing decimal and currency handling rules.

Use transactions and idempotency safeguards.

Never create duplicate finance entries, stock deductions or refunds.

Keep future Phase 07 loyalty automation compatible.

==================================================
21 — AUTOMATIC COMPLAINT ESCALATION
==================================================

Implement configurable complaint response and escalation rules.

Example default configuration:

Immediately:
Notify assigned employee.

After 5 minutes:
Notify supervisor if unacknowledged.

After 10 minutes:
Notify manager if unresolved or overdue according to policy.

After 20 minutes:
Notify owner for eligible unresolved cases.

Allow separate rules based on:

- Complaint category
- Priority
- Restaurant operating hours
- First response deadline
- Resolution deadline
- Staff assignment
- Complaint status

Critical food safety issues should support immediate escalation to authorized management.

Allow owners to customize these timings.

Avoid repeated notification spam.

Stop or update escalation appropriately after acknowledgement, resolution, closure or cancellation.

Use the existing scheduling architecture where available.

Ensure scheduling works correctly in the Vercel deployment environment.

Do not depend exclusively on persistent in-memory timers or an open browser window.

Handle application restarts and duplicate scheduler executions safely.

==================================================
22 — FOLLOW-UP MANAGEMENT
==================================================

Create a complete follow-up management interface.

Include:

- Scheduled follow-ups
- Today's follow-ups
- Overdue follow-ups
- Completed follow-ups
- Returning customer follow-ups
- Assigned employees
- Follow-up outcomes

Allow authorized staff to:

- Schedule a follow-up
- Assign responsibility
- Add a reminder
- Record customer response
- Record satisfaction
- Reschedule
- Complete follow-up
- Reopen the related complaint

Possible outcomes:

- Customer satisfied
- Customer partially satisfied
- Customer still dissatisfied
- Unable to contact
- Further investigation required
- Manager intervention required

Integrate with existing Workforce tasks and notifications where appropriate.

Customer contact through email or WhatsApp must follow existing communication permissions, customer preferences and restaurant configuration.

Do not automatically send real messages during testing.

==================================================
23 — RECURRING COMPLAINT DETECTION
==================================================

Implement data-driven detection of repeated restaurant service problems.

Analyze complaint patterns by:

- Dish
- Menu category
- Kitchen station
- Service channel
- Delivery process
- Time period
- Restaurant zone
- Complaint category
- Staff assignment where appropriate

Example:

Recurring Food Quality Issue

Chicken Burger received 8 complaints during the last 7 days.

- Cold food: 4
- Incorrect customization: 3
- Missing ingredient: 1

Actions:

- View Complaints
- Assign Investigation
- Create Corrective Task

Provide configurable thresholds.

Where possible, calculate complaint rates relative to actual order volume.

Example:

8 complaints from 1,000 orders should be interpreted differently from 8 complaints from 20 orders.

Avoid misleading conclusions based on small sample sizes.

Do not automatically penalize employees based on unverified complaints.

Allow managers to investigate supporting evidence.

Use deterministic analytics.

No paid AI API should be required.

==================================================
24 — COMPLAINT AND SERVICE RECOVERY ANALYTICS
==================================================

Implement comprehensive reporting.

Include:

- Total complaints
- Complaint rate per 100 eligible orders
- Complaint resolution rate
- Repeat complaint rate
- Average first response time
- Average resolution time
- Overdue complaint percentage
- Customer return rate after complaint
- Follow-up completion rate
- Customer satisfaction after resolution
- Total compensation cost
- Average compensation cost
- Most common complaints
- Most reported dishes
- Complaints by service channel
- Complaint trends
- Recovery outcomes

Provide transparent calculation definitions.

Distinguish:

- Customers who returned
- Customers who completed a follow-up
- Customers who confirmed satisfaction
- Customers whose current outcome is unknown

Do not automatically count a returning customer as satisfied.

Do not label customers as permanently lost without sufficient evidence.

Support:

- Date filters
- Category filters
- Priority filters
- Status filters
- Staff filters where authorized
- Export CSV
- Export PDF
- Print report

Reuse existing reporting and chart components.

Integrate appropriate reporting into Reports & Analytics without unnecessary sidebar links.

==================================================
25 — NOTIFICATION CENTER INTEGRATION
==================================================

Use the existing global notification infrastructure.

Support notifications for:

- New complaint
- Critical complaint
- Overdue complaint
- Complaint assignment
- Complaint escalation
- Returning customer detected
- Follow-up required
- Compensation approval requested
- Compensation approved
- Complaint resolved
- Complaint reopened
- Recurring service issue

Include:

- Relevant icon
- Priority
- Timestamp
- Read and unread status
- Direct navigation
- Acknowledgement where required

Add a dynamic badge beside the Complaints sidebar link showing actionable open complaints.

Hide the badge when the count is zero.

Avoid excessive notification duplication.

Respect assigned staff roles and permissions.

==================================================
26 — OWNER CONFIGURATION
==================================================

Inside the existing centralized Settings architecture, add:

Customer Experience → Complaints & Service Recovery

Provide configuration for:

- Enable complaint management
- Enable returning customer recognition
- Enable internal customer alerts
- Enable waiter notifications
- Enable kitchen instructions
- Enable delivery instructions
- Enable booking alerts
- Enable POS alerts
- Enable customer follow-ups
- Enable recurring complaint detection
- Enable escalation rules
- Notification sound
- Complaint categories
- Priority levels
- First response deadlines
- Resolution deadlines
- Follow-up reminder duration
- Service attention expiry
- Compensation approval limits
- Authorized compensation roles
- Complaint attachment settings
- Data retention preferences

Use sensible defaults.

All settings must be restaurant-specific.

Preserve existing settings permissions.

==================================================
27 — ROLE-BASED ACCESS CONTROL
==================================================

Implement appropriate permissions using the existing role-based access architecture.

OWNER

- Complete complaint access
- Complete customer service history
- Compensation approvals
- Analytics
- Settings
- Escalation configuration

MANAGER

- Authorized complaint management
- Investigation
- Assignment
- Resolution
- Approved compensation limits
- Follow-ups

WAITER

- Relevant assigned service instructions
- Acknowledge service requests
- Submit complaints
- Record relevant follow-up actions
- Request management assistance

KITCHEN

- Relevant preparation instructions
- Relevant food quality instructions
- Relevant allergy instructions

DELIVERY STAFF

- Relevant packaging instructions
- Relevant delivery quality checks

CASHIER

- Authorized billing instructions
- Approved compensation information
- Relevant payment resolution actions

RECEPTIONIST

- Relevant booking instructions
- Customer arrival follow-ups

ACCOUNTANT

- Authorized financial recovery records
- Compensation costs
- Refund reporting

CUSTOMER

- Submit their own complaint
- View authorized public complaint status
- View appropriate resolution messages

Customers must not have access to:

- Internal notes
- Staff-only alerts
- Internal service attention classifications
- Staff performance information
- Confidential investigation details
- Management decisions awaiting approval
- Other customers' complaints

Enforce permissions at the server, API, database query and user interface levels.

Do not rely exclusively on hiding frontend components.

==================================================
28 — REAL-TIME SYNCHRONIZATION
==================================================

Integrate with the existing application-wide real-time synchronization system.

When an identified customer returns:

- Evaluate active service requirements.
- Notify authorized staff.
- Update the relevant order or booking.
- Update the customer profile.
- Update the Live Floor Map where applicable.
- Update the relevant staff workspace.
- Update dashboard counts.
- Update the Complaints page.
- Update relevant notification badges.

When a complaint is resolved:

- Synchronize the updated status.
- Update relevant service attention indicators.
- Stop eligible escalation jobs.
- Update analytics.
- Schedule appropriate follow-up if required.

Reuse existing real-time infrastructure.

Avoid individual polling intervals for each component.

Ensure real-time events are properly scoped to authorized restaurant users.

Prevent internal alerts from reaching customer-facing subscriptions.

Measure actual synchronization latency using independent sessions.

Provide reconnection and stale-data recovery behaviour.

==================================================
29 — COMPLETE DEMO DATA AND SIMULATION
==================================================

This is a mandatory requirement.

Integrate the entire complaint management system with the existing Demo & Testing workspace.

Generate realistic, connected synthetic records.

Suggested demo dataset:

- 100 customer profiles
- 50 historical complaints
- 10 unresolved complaints
- 5 critical complaint scenarios
- 15 returning customer scenarios
- 10 scheduled follow-ups
- 10 completed recovery actions
- Multiple compensation types
- Multiple complaint categories
- Multiple customer service channels
- Different staff assignments
- Historical complaint timelines
- Recurring dish complaints
- Overdue complaints

Reuse existing compatible demo customers and orders where possible.

Maintain correct relationships with demo restaurant data.

DEMO CUSTOMER SCENARIOS

Scenario 1:

Bilal Ahmed previously complained about cold food.

He returns through QR ordering.

Authorized staff receive a service attention alert.

Kitchen receives relevant preparation instructions.

Scenario 2:

Ayesha previously complained about damaged packaging.

She places another delivery order.

Delivery management receives a packaging checklist.

Scenario 3:

Ahmed previously experienced a booking delay.

He makes another reservation.

Reception staff receive appropriate follow-up instructions.

Scenario 4:

A customer has an unresolved billing complaint.

The customer is selected through POS.

The authorized manager receives an internal notification.

Scenario 5:

Two customers have the same name.

Verify that the system does not incorrectly associate their complaint histories.

Scenario 6:

A customer uses a shared family phone number.

Verify that uncertain identity matching requires verification.

Scenario 7:

A customer received a replacement meal and confirmed satisfaction.

Verify that the active service attention status is cleared appropriately.

Scenario 8:

Multiple complaints are submitted about the same dish.

Verify recurring complaint detection.

LIVE DEMO SIMULATION

Extend existing demo simulation controls with:

- Create complaint
- Simulate returning customer
- Simulate returning customer delivery
- Simulate returning customer booking
- Simulate returning customer QR order
- Simulate complaint escalation
- Simulate manager acknowledgement
- Simulate compensation approval
- Simulate service recovery
- Simulate follow-up completion

Demo mode must never send real customer communications, process real payments, modify real inventory or access another restaurant's data.

==================================================
30 — BACKUP AND RESTORE INTEGRATION
==================================================

Update existing backup and restore functionality for new persistent business records.

Include relevant:

- Complaints
- Complaint categories
- Complaint status history
- Attachments
- Complaint assignments
- Complaint settings
- Historical service recovery records
- Follow-up records
- Compensation references
- Historical customer relationships
- Resolution records
- Authorized internal notes
- Relevant audit records

Respect sensitive information handling and retention rules.

Preserve existing supported restore modes:

- Merge
- Complete
- Selective
- Move to this account

Preserve existing restaurant ownership migration behaviour.

Do not automatically transfer previous owners' credentials or personal preferences.

Ensure sensitive complaint records remain restricted to authorized users.

Re-evaluate pending notifications and follow-up jobs after restore.

Do not automatically resend old complaint notifications or execute historical compensation transactions.

Support older backup files without complaint data.

==================================================
31 — SECURITY AND CUSTOMER PRIVACY
==================================================

This system contains confidential customer and restaurant information.

Implement strict protection.

- Restaurant tenant isolation
- Role-based authorization
- Verified customer identification
- Appropriate retention controls
- Restricted attachment access
- Server-side validation
- Appropriate rate limiting
- Secure complaint references
- Audit logging
- Controlled internal notes
- Safe error handling

Do not expose confidential information through:

- Customer-facing interfaces
- Public API responses
- Customer QR pages
- Public booking pages
- Receipt PDFs
- Customer emails
- Public order tracking
- Browser console logs
- Unrestricted real-time channels
- Public image or document links

Internal staff alerts must remain available exclusively within authorized staff interfaces.

Keep a clear distinction between private staff notes and customer-visible resolution messages.

Support authorized correction of inaccurate customer associations and complaint information.

==================================================
32 — DATABASE SAFETY AND TECHNICAL REQUIREMENTS
==================================================

Follow my existing technology stack:

- Next.js App Router
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- NextAuth
- Tailwind CSS
- Lucide React
- Cloudinary
- pnpm
- Vercel

Inspect existing installed versions and project conventions.

Reuse existing architecture.

Design appropriate database relationships and indexes for fast restaurant-scoped customer recognition.

Avoid unnecessary database queries.

Keep Prisma server-only.

Prevent browser bundling errors, hydration errors and missing database table errors.

My existing Neon database contains valuable restaurant data.

Before database changes:

- Inspect existing schema.
- Reuse existing models where possible.
- Use additive backward-compatible changes.
- Preserve existing records.
- Preserve existing relationships.
- Preserve financial and inventory integrity.

Provide exact Prisma schema changes and SQL differences.

Provide safe database synchronization commands.

Provide rollback instructions.

Test using an isolated development database.

Never reset my database.

Never drop existing tables.

Never use force-reset.

Never use accept-data-loss.

Do not modify my live Neon database without explicit authorization.

==================================================
33 — COMPLETE PRACTICAL TESTING
==================================================

Perform actual end-to-end testing, including:

1. Register a complaint.
2. Assign a complaint to a manager.
3. Acknowledge a complaint.
4. Resolve a complaint.
5. Reopen a complaint.
6. Detect a returning customer through QR ordering.
7. Detect a returning customer through delivery.
8. Detect a returning customer through booking.
9. Detect a returning customer through POS.
10. Detect a returning customer through takeaway.
11. Verify waiter instructions.
12. Verify kitchen instructions.
13. Verify delivery instructions.
14. Verify staff-only notifications.
15. Verify customer-facing privacy.
16. Verify shared table participant isolation.
17. Verify restaurant tenant isolation.
18. Verify uncertain customer matches.
19. Verify duplicate alert prevention.
20. Verify complaint escalation.
21. Verify follow-up scheduling.
22. Verify compensation approval.
23. Verify inventory integration.
24. Verify finance integration.
25. Verify refund duplication prevention.
26. Verify recurring complaint analytics.
27. Verify PDF and CSV exports.
28. Verify notification badges.
29. Verify backup and restore.
30. Verify demo simulations.
31. Verify real-time updates using independent sessions.
32. Verify mobile and desktop layouts.
33. Verify light and dark modes.
34. Verify existing application functionality.

Test the complete journey using separate authorized staff and customer browser sessions.

Confirm that customer-facing responses contain no confidential service attention information.

Run available project checks:

- Prisma validation
- TypeScript checking
- ESLint
- Unit tests
- Integration tests
- End-to-end tests
- Production build

Add relevant automated regression tests.

Do not claim any test passed unless it was actually executed.

==================================================
34 — FINAL IMPLEMENTATION REPORT
==================================================

After implementation, provide a complete report containing:

1. Existing functionality discovered.
2. Newly implemented functionality.
3. Existing features improved.
4. Customer recognition architecture.
5. Supported recognition channels.
6. Complaint management workflow.
7. Service recovery implementation.
8. Compensation approval implementation.
9. Role-based permission verification.
10. Customer privacy verification.
11. Real-time synchronization results.
12. Measured notification latency.
13. Database models and relationships.
14. Required database synchronization.
15. Finance and inventory integration.
16. Demo data and simulation.
17. Backup and restore compatibility.
18. Files created and modified.
19. Dependencies added.
20. Automated testing results.
21. Browser testing results.
22. Production build results.
23. Remaining issues.
24. Manual testing instructions.

Create a Phase 06.5 implementation document in the project for subsequent independent review by another developer.

For each major requirement, indicate:

- Already working
- Implemented
- Improved
- Tested
- Partially completed
- Blocked
- Not tested

Provide screenshots of implemented interfaces where available.

==================================================
FINAL IMPORTANT INSTRUCTIONS
==================================================

Implement this complete Phase 06.5 system in my existing TableOS project.

Preserve my original design.

Preserve my existing sidebar structure.

Preserve all existing business functionality.

Preserve existing customer-facing functionality.

Preserve existing authentication and permissions.

Preserve restaurant data isolation.

Preserve all financial and inventory calculations.

Preserve existing backup functionality.

Preserve demo workspace isolation.

Do not create unnecessary sidebar links.

Do not introduce paid AI dependencies.

Do not create fake functionality.

Do not hardcode customers, complaints or statistics outside demo mode.

Do not expose internal flags or staff instructions to customers.

Do not send real external messages during testing.

Do not process real refunds or payments during testing.

Do not begin Phase 07.

Do not commit, push or deploy without my explicit instruction.

Divide the implementation into manageable internal stages.

Maintain a progress checklist and continue through all independent implementation stages.

Do not stop after giving recommendations.

Implement, integrate, test and document the complete functionality.

The final experience should allow restaurant management to recognize returning customers with previous service concerns immediately, provide appropriate staff guidance and prevent previous service mistakes from happening again.