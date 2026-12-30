PHASE 08 — ADVANCED DELIVERY MANAGEMENT,
RIDER MANAGEMENT & LIVE DELIVERY TRACKING

PROJECT — TABLEOS SMART RESTAURANT MANAGEMENT SOFTWARE

Act as a senior full-stack software engineer, restaurant
technology specialist, delivery logistics architect,
database engineer and professional SaaS UI/UX designer.

I want you to implement Phase 08 of my existing TableOS
restaurant management software.

The objective is to transform the existing Delivery module
into a complete, professional, reliable and scalable delivery
management ecosystem.

This phase must cover restaurant delivery operations, rider
management, rider assignment, customer tracking, delivery
zones, distance-based pricing, rider earnings, cash collection,
settlements and delivery analytics.

Implement complete working frontend, backend, database
integration, permissions, notifications, real-time updates,
demo data, backup support and practical testing.

Do not stop after providing an implementation plan or UI
mockups.

==================================================
01 — PROJECT CONTEXT AND DEVELOPMENT ROADMAP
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
Phase 07 — Loyalty & Marketing Automation

Current phase:

Phase 08 — Advanced Delivery Management

Future phases:

Phase 09 — Business Intelligence & Analytics
Phase 10 — Advanced AI Assistant
Phase 11 — PWA & Offline Management
Phase 12 — Multi-Branch Management
Phase 13 — Menu & QR Customization
Phase 14 — SaaS & Super Admin

Implement Phase 08 only.

Preserve compatibility with previous and future phases.

Do not independently change this roadmap.

==================================================
02 — COMPLETE EXISTING DELIVERY SYSTEM AUDIT
==================================================

Before implementing anything, inspect the complete project.

Review:

- Existing delivery management pages
- Existing online ordering website
- Public restaurant delivery routes
- Customer delivery checkout
- Existing delivery database models
- Order management
- Order statuses
- Kitchen Display
- POS
- Payments
- Customer CRM
- Customer identity verification
- Customer complaint recognition
- Loyalty and marketing automation
- Delivery discounts
- Finance and accounting
- Inventory
- Staff and workforce management
- Authentication
- Role-based permissions
- Existing notifications
- WhatsApp integration
- Gmail SMTP integration
- Real-time synchronization
- Backup and restore
- Demo workspace
- Existing map integrations

Identify existing delivery features.

Reuse and improve existing architecture.

Do not create duplicate delivery order systems, payment
services, customer profiles, staff accounts or financial
records.

Preserve all existing delivery orders and historical records.

==================================================
03 — STRICT ORIGINAL DESIGN PRESERVATION
==================================================

This is extremely important.

My existing TableOS software has an established original
design system.

Every new feature must follow the same visual identity.

Preserve:

- Original TableOS branding
- Restaurant logo
- Existing workspace card
- Original typography
- Existing font family
- Existing color palette
- Orange and golden accents
- Existing dark charcoal buttons
- Existing card styling
- Existing rounded corners
- Existing input fields
- Existing tables
- Existing modals
- Existing icons
- Existing header and footer
- Existing sidebar architecture
- Existing light and dark modes
- Existing animation system
- Existing AI Assistant

Use professional Lucide icons.

Reuse existing components and design tokens.

Improve spacing, alignment, hierarchy and responsiveness
where appropriate.

The delivery dashboard, rider workspace and customer
tracking experience must feel like native TableOS modules.

Do not introduce a completely different design system.

==================================================
04 — SIDEBAR AND NAVIGATION STRUCTURE
==================================================

My sidebar has recently been reorganized to reduce
unnecessary navigation clutter.

Preserve the existing structure.

Service & Operations

- Live Floor Map
- Kitchen Display
- Delivery
- Payments
- Bookings & Waitlist

Keep Delivery as the primary sidebar destination.

Do not create separate sidebar links for every delivery
feature.

Inside the existing Delivery page, implement organized
page-level navigation.

Recommended tabs:

1. Overview
2. Delivery Orders
3. Live Map
4. Riders
5. Delivery Zones
6. Settlements
7. Delivery History
8. Analytics

Organize secondary features inside their relevant tabs.

Place delivery configuration inside centralized Settings.

Preserve:

- Single-open sidebar accordion
- Original navigation link alignment
- Existing active navigation background
- Orange left-side indicator
- Existing sidebar animations
- Search
- Favourites
- Role-based permissions
- Mobile navigation
- Dynamic breadcrumbs
- URL-based selected tabs
- Browser refresh and back navigation

Example breadcrumb:

Service & Operations / Delivery / Live Map

==================================================
05 — PROFESSIONAL DELIVERY DASHBOARD
==================================================

Create a complete delivery overview dashboard.

Include dynamically calculated KPI cards:

- Total Delivery Orders
- New Delivery Orders
- Awaiting Approval
- Preparing Orders
- Ready for Pickup
- Awaiting Rider
- Assigned Deliveries
- Out for Delivery
- Delivered Today
- Failed Deliveries
- Cancelled Deliveries
- Scheduled Deliveries
- Online Riders
- Available Riders
- Busy Riders
- Average Delivery Time
- On-Time Delivery Rate
- Delivery Revenue
- Total Delivery Charges
- Outstanding Rider Cash
- Pending Rider Settlements

Organize these metrics into meaningful primary and secondary
sections without overcrowding the page.

Include:

- Live delivery map preview
- Active riders
- Orders waiting for assignment
- Delayed deliveries
- Recent delivery activity
- Outstanding cash alerts
- Upcoming scheduled deliveries
- Delivery performance charts

Date filters:

- Today
- Yesterday
- Last 7 Days
- Last 30 Days
- This Month
- Last Month
- Custom Range

Use actual database information.

Provide manual Refresh and automatic live synchronization.

==================================================
06 — PROFESSIONAL DELIVERY ORDER MANAGEMENT
==================================================

Improve the existing delivery order management page.

Provide:

- Card view
- Table view
- Status-based board view where appropriate
- Search
- Filters
- Sorting
- Pagination
- Refresh
- Date range
- Export

Order cards should display:

- Order number
- Customer name
- Customer phone
- Delivery address
- Delivery zone
- Order items
- Order value
- Delivery fee
- Payment method
- Payment status
- Assigned rider
- Order creation time
- Estimated preparation time
- Estimated delivery time
- Distance
- Current order status
- Applicable service attention indicator

Available authorized actions:

- View Details
- Approve Order
- Reject Order
- Assign Rider
- Change Rider
- Mark Ready for Pickup
- Contact Customer
- Contact Rider
- View Map
- Print Delivery Slip
- Update Delivery Status
- Report Issue
- Cancel Order
- Initiate Authorized Refund

Preserve existing order identifiers and relationships.

==================================================
07 — DELIVERY STATUS LIFECYCLE
==================================================

Create a consistent delivery workflow.

Map the following lifecycle to existing application statuses:

- Order Received
- Awaiting Approval
- Confirmed
- Preparing
- Ready for Pickup
- Awaiting Rider
- Rider Assigned
- Rider Accepted
- Rider Arrived at Restaurant
- Picked Up
- Out for Delivery
- Arriving Soon
- Delivered
- Delivery Failed
- Returning to Restaurant
- Returned
- Cancelled

Keep preparation, dispatch, rider assignment and payment
states separate where necessary.

For example, a rider can be assigned while food is still
being prepared.

Every important transition should record:

- Previous status
- Updated status
- Timestamp
- Responsible employee or rider
- Relevant reason
- Expected arrival information
- Related order

Prevent invalid status transitions.

Do not allow an unauthorized rider to mark another rider's
order as delivered.

Support manager intervention with an audit history.

Do not automatically treat delivery completion as payment
confirmation when payment remains unverified.

==================================================
08 — COMPLETE RIDER MANAGEMENT
==================================================

Create a professional rider management system integrated
with existing Team & Workforce functionality.

Add RIDER role support if it does not already exist.

Reuse existing employee accounts and authentication.

Provide Add Rider and Edit Rider functionality.

RIDER PERSONAL INFORMATION

- Profile picture
- Full name
- Automatic employee ID
- Rider ID
- Phone number
- WhatsApp number
- Optional email
- Joining date
- Emergency contact
- Address where necessary

VEHICLE INFORMATION

- Vehicle type
- Motorcycle
- Bicycle
- Car
- Other
- Vehicle registration number
- Vehicle model
- Vehicle color
- Driving licence information where required
- Document expiry dates where applicable

DOCUMENT MANAGEMENT

- Identification documents where required
- Driving licence
- Vehicle registration
- Other authorized documents

Reuse the existing staff document infrastructure.

Protect sensitive documents through private authorized access.

Do not store private documents using unrestricted public URLs.

EMPLOYMENT INFORMATION

- Full-time
- Part-time
- Contract
- Per-delivery arrangement

PAYMENT CONFIGURATION

- Monthly salary
- Per-delivery earning
- Distance-based earning
- Percentage-based earning
- Hybrid earning model
- Bonus configuration
- Cash collection limits

Preserve existing Workforce, attendance and payroll logic.

Avoid duplicate employee and rider records.

==================================================
09 — RIDER STATUS AND AVAILABILITY
==================================================

Support rider availability states:

- Offline
- Online
- Available
- Busy
- Picking Up
- Out for Delivery
- Returning
- On Break
- Unavailable

Display:

- Current shift
- Assigned deliveries
- Completed deliveries
- Last location update
- Current operational status
- Availability
- Outstanding COD balance
- Today's earnings
- Performance summary

Integrate availability with existing workforce shifts where
configured.

Prevent automatic assignment to:

- Offline riders
- Disabled riders
- Unavailable riders
- Riders exceeding configured capacity
- Riders outside permitted operational conditions

A rider's location being stale or unavailable must be clearly
distinguished from current live location.

==================================================
10 — DEDICATED RIDER LOGIN AND MOBILE WORKSPACE
==================================================

Integrate the RIDER role into the existing staff login portal.

Reuse existing:

- Restaurant-specific staff URL
- Staff QR login
- Employee ID
- Work email
- Staff PIN
- Password authentication
- Existing first-login requirements

After authentication, automatically determine the rider's role
and open the authorized Rider Workspace.

Do not require a separate unrelated login system.

Create a professional mobile-first rider interface.

Recommended rider navigation:

- Home
- Deliveries
- Map
- Earnings
- Profile

Additional accessible sections:

- Delivery History
- Cash Collection
- Notifications
- Shift Information
- Help and Support

RIDER HOME SCREEN

Display:

- Rider name
- Online/offline control
- Current shift
- Today's assigned orders
- Completed deliveries
- Active deliveries
- Pending COD
- Today's earnings
- Next delivery
- Location sharing status

Provide large, touch-friendly actions.

Riders should only access their authorized operational data.

Do not expose unrelated restaurant revenue, customer histories,
marketing data or other employees' confidential information.

==================================================
11 — RIDER ORDER ACCEPTANCE
==================================================

When a delivery is assigned, show a real-time rider notification.

Display appropriate information:

- Order number
- Pickup location
- Delivery area
- Estimated distance
- Estimated travel time
- Payment type
- Cash collection requirement
- Estimated rider earning where appropriate

Actions:

- Accept Delivery
- Decline Delivery
- View Assignment

Provide owner-configurable acceptance timeout.

If a rider declines or the assignment expires:

- Record the reason where applicable.
- Release the assignment.
- Notify the dispatcher.
- Offer reassignment according to configured rules.

Prevent multiple riders from accepting the same exclusive
assignment.

Use transaction-safe conditional updates.

Avoid repeatedly notifying the same rider about an assignment
they already rejected unless management explicitly reassigns it.

==================================================
12 — AUTOMATIC RIDER ASSIGNMENT ENGINE
==================================================

Implement an intelligent rider assignment service.

Support:

- Manual assignment
- Automatic assignment
- Suggested assignment

Allow restaurant owners to configure assignment mode.

Consider:

- Rider availability
- Current workload
- Current assignment count
- Last reliable rider location
- Distance from restaurant
- Delivery zone compatibility
- Vehicle type where relevant
- Order preparation status
- Existing delivery routes
- Maximum simultaneous deliveries
- Fair workload distribution

Example:

Rider A:
Available, 1.2 km away

Rider B:
Available, 500 meters away

Rider C:
Busy with two deliveries

Recommend Rider B when appropriate.

Explain the assignment recommendation to authorized staff.

Do not use unreliable location data as an exact distance.

Provide fallback selection using workload and availability
when location is unavailable.

Allow authorized managers to override recommendations.

Record assignment decisions and reassignment history.

Avoid penalizing riders automatically for connectivity or
location failures.

==================================================
13 — INTERACTIVE DELIVERY MAP
==================================================

Implement a professional interactive delivery map.

First inspect existing mapping libraries and services.

Prefer a practical mapping architecture that avoids mandatory
paid services where possible.

Consider:

- Leaflet
- OpenStreetMap-based mapping
- MapLibre
- Configurable routing services
- Existing map providers

Verify current provider terms, attribution requirements,
commercial usage, quotas and production suitability before
selecting the implementation.

Do not assume public map tile or routing services provide
unlimited production capacity.

Use configurable map and routing providers.

MAP FEATURES

- Restaurant location
- Active delivery orders
- Available riders
- Busy riders
- Delivery destinations
- Delivery zones
- Selected delivery route
- Pickup markers
- Destination markers
- Rider status indicators
- Zoom controls
- Fit all active deliveries
- Fullscreen mode
- Map legend
- Order filters
- Rider filters
- Recenter controls

When selecting an order marker, display a relevant delivery
summary.

When selecting a rider marker, display authorized rider status
and active assignment information.

Use the existing TableOS visual identity for map controls,
cards and panels.

==================================================
14 — LIVE RIDER GPS TRACKING
==================================================

Implement real-time rider location tracking using supported
device location APIs.

Requirements:

- Explicit rider location permission
- Visible tracking status
- Start tracking when appropriate
- Stop tracking after the applicable shift or delivery ends
- Configurable location update frequency
- Accuracy information
- Last update timestamp
- Connection status
- Stale location detection
- Reconnection handling
- Battery-conscious updates

Use real device location information.

Do not simulate live location in production.

Handle:

- Permission denied
- GPS unavailable
- Inaccurate location
- Slow network
- Disconnected rider
- Browser suspension
- Background tab limitations
- Location service disabled

Browser-based background GPS tracking may have device and
operating-system limitations.

Do not falsely claim reliable continuous background tracking
when unsupported.

Implement the best supported browser experience and document
any limitations requiring future PWA or native application work.

Provide route-based navigation options using installed map
applications where supported.

LOCATION PRIVACY

- Track only during authorized operational periods.
- Clearly inform riders when tracking is active.
- Limit access to authorized restaurant management.
- Expose only necessary delivery-specific tracking information
  to the correct customer.
- Stop customer access to tracking after delivery completion,
  cancellation or expiry.
- Apply appropriate location history retention rules.
- Never reveal a rider's unrelated travel history.

==================================================
15 — DELIVERY ZONE MANAGEMENT
==================================================

Create a dedicated Delivery Zones tab.

Allow owners to create and manage delivery service areas.

Support:

- Radius-based zones
- Polygon-based zones
- Area or locality-based zones
- Configured delivery boundaries

Provide an interactive zone editor.

ZONE CONFIGURATION

- Zone name
- Description
- Active status
- Restaurant pickup location
- Delivery boundary
- Minimum order value
- Base delivery charge
- Included distance
- Additional charge per kilometer
- Maximum delivery distance
- Estimated delivery time
- Available delivery days
- Opening and closing times
- Free delivery threshold
- Eligible payment methods
- Cash on delivery availability

Example:

Zone A
0–3 km
PKR 100 delivery charge

Zone B
3–6 km
PKR 180 delivery charge

Zone C
6–10 km
PKR 250 delivery charge

Allow restaurant-specific zone configuration.

Handle overlapping zones with explicit priority rules.

Validate invalid boundaries.

When an address is outside the supported delivery area,
show a clear customer-facing message.

Do not allow checkout using invalid delivery eligibility.

==================================================
16 — DISTANCE-BASED DELIVERY CHARGES
==================================================

Create a centralized delivery fee calculation service.

Support:

- Fixed delivery charge
- Zone-based delivery charge
- Distance-based delivery charge
- Free delivery above minimum order
- Membership-based free delivery
- Promotional free delivery
- Owner-approved custom charge

Example calculation:

Base charge: PKR 100
Included distance: 2 km
Additional charge: PKR 30 per km
Customer distance: 5 km

Expected delivery charge:

PKR 100 + (3 × PKR 30)
= PKR 190

Support configurable rounding rules, minimum charges and
maximum charges.

Distinguish road-route distance from straight-line distance.

Use reliable road-route distance when configured.

If routing is unavailable, use the restaurant's configured
fallback method and label estimated distances honestly.

Calculate delivery charges on the server.

Never trust customer-submitted delivery charges.

Display the calculated fee before final order confirmation.

Store the confirmed pricing breakdown with the order.

Do not silently change confirmed delivery fees after an
order has been placed.

==================================================
17 — CUSTOMER ADDRESS MANAGEMENT
==================================================

Improve customer delivery address entry.

Provide:

- Customer name
- Phone number with country code
- Optional email
- House or building number
- Street
- Area
- City
- Nearby landmark
- Apartment or floor
- Delivery instructions
- Location pin

Support:

- Use current location
- Search address where supported
- Manually select map location
- Drag location marker
- Confirm location
- Save address
- Edit address
- Remove address
- Set default address

Address labels:

- Home
- Office
- Other

Use restaurant-specific service area validation.

Allow manual address entry when location access is denied.

Support verified customer saved addresses.

Keep guest ordering available.

Protect customer addresses from unauthorized access.

Validate delivery zone, minimum order value, available
payment methods and delivery fees before checkout.

==================================================
18 — CUSTOMER LIVE DELIVERY TRACKING
==================================================

Create a professional customer-facing order tracking
experience.

Display a clear delivery timeline.

- Order Received
- Confirmed
- Preparing Food
- Rider Assigned
- Picked Up
- On the Way
- Arriving Soon
- Delivered

Show when applicable:

- Restaurant logo
- Order number
- Order summary
- Delivery address
- Estimated delivery time
- Approximate remaining distance
- Payment status
- Delivery fee
- Rider display name
- Authorized rider contact option
- Live map
- Last tracking update
- Contact restaurant
- Report an issue

After pickup, show the rider's relevant delivery progress
when reliable tracking is available.

Provide a secure customer tracking destination.

Tracking links must use appropriately scoped authorization
or secure temporary references.

Do not expose:

- Other customers' orders
- Other delivery destinations
- Full rider history
- Private employee information
- Internal complaints
- Internal management notes
- Other restaurant data

When a rider carries multiple orders, do not display other
customers' private delivery stops.

If live GPS becomes unavailable, retain the order status
timeline and clearly show that location updates are delayed.

Do not display fake moving markers or fabricated ETAs.

==================================================
19 — SMART DELIVERY TIME ESTIMATION
==================================================

Calculate estimated delivery time using available data.

Consider:

- Current order preparation time
- Kitchen workload
- Rider assignment delay
- Rider arrival at restaurant
- Pickup completion
- Remaining route distance
- Estimated travel time
- Existing delivery workload
- Configured delivery zone estimate

Display realistic ranges.

Example:

Estimated arrival: 25–35 minutes.

Update estimates when reliable new information becomes
available.

If an order becomes delayed, provide a clear customer-facing
message and notify authorized staff.

Do not guarantee exact arrival times.

Do not artificially decrease countdowns after delays.

==================================================
20 — SCHEDULED DELIVERY
==================================================

Allow customers to choose:

- Deliver as soon as possible
- Schedule for later

For scheduled deliveries, support:

- Delivery date
- Available time slots
- Restaurant operating hours
- Zone availability
- Preparation lead time
- Maximum orders per slot
- Scheduling cut-off time
- Advance booking limit

Show scheduled orders on the restaurant dashboard.

Provide reminders before preparation should begin.

Prevent scheduled orders from entering the immediate kitchen
queue too early.

Use the restaurant's configured timezone.

Handle schedule changes and cancellation according to
restaurant rules.

Use reliable persistent scheduling compatible with the
existing deployment environment.

==================================================
21 — DELIVERY OTP VERIFICATION
==================================================

Implement optional secure delivery confirmation using OTP.

Allow the owner to configure:

- Require OTP for all deliveries
- Require OTP for selected order values
- Require OTP for prepaid orders
- Allow alternative approved confirmation methods

Generate a secure single-use delivery verification code.

Make the code available only through the authorized
customer-facing experience or supported configured
communication channel.

The rider enters the customer's code at delivery.

Requirements:

- Server-side verification
- Expiry
- Attempt limits
- Resend limits
- Single-use protection
- Correct order association
- Audit history

Do not expose the customer's OTP to the rider before the
customer provides it.

Do not include raw OTP values in ordinary logs.

Provide a manager-authorized exception process for legitimate
delivery confirmation problems.

Delivery OTP confirms receipt of the order.

It must not independently mark an unpaid COD order as paid.

==================================================
22 — PROOF OF DELIVERY
==================================================

Provide configurable confirmation methods:

- Delivery OTP
- Recipient confirmation
- Authorized staff confirmation
- Optional delivery photograph
- Optional recipient signature where appropriate

Record:

- Delivery reference
- Delivery time
- Assigned rider
- Confirmation method
- Relevant confirmation status
- Optional authorized evidence
- Manager override reason where applicable

If delivery photographs are enabled:

- Request appropriate permission.
- Avoid unnecessary photographs of customers.
- Avoid collecting unrelated private information.
- Store evidence using protected access.
- Restrict viewing to authorized personnel.
- Apply configurable retention rules.

Integrate with existing file storage architecture.

==================================================
23 — CASH ON DELIVERY MANAGEMENT
==================================================

Implement complete COD tracking.

When an order is assigned, display:

- Order value
- Previously paid amount
- Remaining amount
- Delivery charges
- Applicable discounts
- Total cash to collect

At delivery, allow the rider to record:

- Amount collected
- Payment method
- Cash received
- Change returned
- Collection timestamp
- Relevant payment reference

Example:

Total payable: PKR 2,750
Customer provides: PKR 3,000
Change returned: PKR 250
Net collection: PKR 2,750

Support:

- Full cash payment
- Previously partially paid order
- Supported digital payment verification
- Outstanding amount
- Approved exceptional payment handling

Do not allow a rider to mark a digital payment as verified
without the required provider or authorized staff confirmation.

Prevent:

- Duplicate collection
- Incorrect payment amount
- Unauthorized balance modification
- Duplicate finance entries
- Repeated delivery confirmation

Integrate with existing Payments, Finance and Daily Z-Report.

==================================================
24 — RIDER WALLET AND EARNINGS
==================================================

Create an internal rider earnings and cash reconciliation
ledger.

This is an operational accounting feature.

It must not introduce an external stored-value payment
service.

Display:

- Today's deliveries
- Completed deliveries
- Delivery earnings
- Distance-based earnings
- Bonuses
- Tips
- Outstanding COD cash
- Cash submitted
- Approved deductions
- Previous settlements
- Pending earnings
- Net settlement position

Support restaurant-configured earning methods:

- Fixed per delivery
- Distance-based
- Percentage-based
- Monthly salary
- Hybrid compensation

Example:

Rider completed 10 deliveries.
Earning per delivery: PKR 100.
Total delivery earnings: PKR 1,000.

Collected COD: PKR 15,000.

Keep restaurant cash collection and rider earnings as
separate accounting values.

Do not automatically deduct earnings from collected cash
unless the restaurant explicitly uses an authorized net
settlement policy.

Prevent counting the same earnings in both payroll and
delivery settlement.

==================================================
25 — RIDER SETTLEMENT MANAGEMENT
==================================================

Create a professional Settlements tab.

Allow owners and authorized managers to manage:

- Daily settlements
- Weekly settlements
- Custom settlement periods
- Cash returns
- Pending balances
- Rider earnings
- Approved bonuses
- Authorized adjustments

Settlement summary:

- Rider
- Settlement reference
- Opening balance
- Total delivered orders
- Total COD collected
- Cash already submitted
- Remaining restaurant cash
- Delivery earnings
- Tips
- Bonuses
- Authorized deductions
- Amount payable to rider
- Amount receivable from rider
- Settlement status

Statuses:

- Pending
- Submitted
- Under Review
- Partially Settled
- Settled
- Disputed

Provide:

- Review settlement
- Confirm cash received
- Record partial settlement
- Download settlement PDF
- Print settlement
- View settlement history
- Record discrepancy
- Manager approval

Record all important financial actions with timestamps
and authorized user identities.

Prevent duplicate settlement execution.

Use decimal-safe calculations and transactional updates.

Integrate with Finance, Cash & Banking, Money Owed and
Payroll where appropriate.

==================================================
26 — MULTIPLE DELIVERY AND ROUTE MANAGEMENT
==================================================

Allow authorized dispatchers to assign multiple compatible
deliveries to one rider.

Support:

- Configurable maximum active deliveries
- Grouping compatible destinations
- Suggested delivery sequence
- Route preview
- Estimated total distance
- Estimated completion time
- Manual route sequence adjustment
- Pickup readiness validation

Use existing routing infrastructure or a suitable
configurable provider.

If a complete optimization service is unavailable,
implement a documented practical routing heuristic.

Do not describe an approximate route as mathematically
optimal.

Avoid combining deliveries that would create unacceptable
delays according to configured operational rules.

Keep customer-specific tracking private.

==================================================
27 — FAILED DELIVERY AND RETURN MANAGEMENT
==================================================

Provide structured delivery failure reasons:

- Customer unavailable
- Incorrect address
- Customer unreachable
- Customer refused order
- Payment issue
- Vehicle problem
- Weather disruption
- Food damaged
- Restaurant cancellation
- Other

Rider should be able to:

- Report issue
- Select failure reason
- Add notes
- Request manager assistance
- Request redelivery
- Begin return to restaurant

Manager actions:

- Approve redelivery
- Assign another rider
- Contact customer
- Approve return
- Approve eligible cancellation
- Initiate refund through existing workflow
- Record food wastage
- Close failed delivery

Preserve complete failure and return history.

Do not automatically return prepared food ingredients
to inventory.

Handle actual wastage and returned stock according to
existing inventory rules.

Prevent incorrect automatic refunds, duplicate loyalty
reversals and duplicate operating expenses.

==================================================
28 — DELIVERY COMPLAINT RECOGNITION
==================================================

Integrate directly with Phase 06.5.

When a previously verified customer places another
delivery order, evaluate relevant previous complaints and
pending service recovery actions.

Examples:

Previous complaint:
Damaged packaging.

Internal instruction:
Verify packaging before dispatch.

Previous complaint:
Missing sauces.

Internal instruction:
Confirm sauces and selected add-ons.

Previous complaint:
Cold food.

Internal instruction:
Check food quality and dispatch readiness.

Provide a relevant packing checklist.

Track who completed the checklist and when.

Notify authorized managers when follow-up is required.

Do not expose confidential complaint details to customers.

Riders and kitchen employees should receive only relevant
operational instructions.

Preserve accurate identity recognition.

Never associate complaints using only similar names or
unverified phone numbers.

==================================================
29 — LOYALTY AND MARKETING INTEGRATION
==================================================

Integrate with Phase 07.

Verify:

- Delivery order loyalty earning
- Membership benefits
- Free delivery rewards
- Promotional delivery discounts
- Delivery-specific coupons
- Birthday offers
- Referral rewards
- Delivery-based campaigns
- Loyalty redemption
- Points reversal after eligible refunds

Example:

Gold member receives free delivery.

Standard delivery charge: PKR 150.
Membership discount: PKR 150.
Customer delivery charge: PKR 0.

Preserve the original calculated charge and applied
promotion for accurate reporting.

Do not automatically remove rider earnings because the
customer received free delivery.

Prevent duplicate discounts and reward usage.

==================================================
30 — RIDER AND CUSTOMER NOTIFICATIONS
==================================================

Integrate with the existing centralized notification system.

CUSTOMER NOTIFICATIONS

- Order confirmed
- Food preparation started
- Rider assigned
- Order picked up
- Rider on the way
- Arriving soon
- Delivery delayed
- Delivery completed
- Delivery issue
- Payment confirmed

RIDER NOTIFICATIONS

- New assignment
- Assignment cancelled
- Order ready for pickup
- Updated delivery instructions
- Manager assistance
- Settlement confirmation
- Shift reminder

MANAGEMENT NOTIFICATIONS

- Delivery waiting for assignment
- Rider unavailable
- Assignment rejected
- Delayed delivery
- Rider tracking unavailable
- Delivery failed
- Outstanding COD cash
- Settlement discrepancy
- Returning customer follow-up

Support existing authorized channels:

- In-app notifications
- Email
- WhatsApp
- Supported browser notifications

Preserve customer communication preferences.

Use existing configured providers.

Prevent duplicate notifications.

Do not send actual external messages while testing.

==================================================
31 — CUSTOMER DELIVERY RECEIPT
==================================================

Improve existing customer delivery receipts.

Include:

- Restaurant branding
- Order number
- Receipt number
- Order date
- Delivery date and time
- Ordered items
- Quantities
- Add-ons
- Subtotal
- Tax
- Service charges
- Delivery fee
- Delivery discounts
- Loyalty redemption
- Other discounts
- Tip
- Total paid
- Payment method
- Remaining balance where applicable

Provide:

- Download PDF
- Print receipt
- Email receipt
- Resend receipt
- Rate delivery
- Report delivery issue

Use existing professional receipt design and Gmail SMTP
integration.

Do not expose confidential rider or customer information
unnecessarily.

==================================================
32 — RIDER PERFORMANCE AND DELIVERY ANALYTICS
==================================================

Create professional delivery analytics.

Include:

- Total delivery orders
- Delivery revenue
- Delivery charge revenue
- Completed deliveries
- Failed deliveries
- Cancelled deliveries
- Redeliveries
- Average preparation time
- Average assignment time
- Average pickup time
- Average travel time
- Average total delivery time
- On-time delivery rate
- Average order value
- Total rider earnings
- Delivery operating costs
- Outstanding COD
- Delivery profitability
- Delivery complaints
- Customer satisfaction

RIDER PERFORMANCE

- Assigned deliveries
- Accepted deliveries
- Completed deliveries
- Declined assignments
- Average delivery time
- On-time performance
- Customer rating
- Cash submitted
- Outstanding cash
- Total earnings
- Active shift duration

ZONE ANALYTICS

- Orders by delivery zone
- Revenue by zone
- Average distance
- Average delivery charges
- Failed delivery rate
- Average delivery time
- Popular delivery periods

Provide:

- Date filters
- Rider filters
- Delivery zone filters
- Payment filters
- Status filters
- Export CSV
- Export PDF
- Printable reports

Use actual verified operational data.

Do not automatically penalize riders for delays caused by
kitchen preparation, customer unavailability or connectivity.

Distinguish estimated profitability from fully recorded
accounting profit.

==================================================
33 — CENTRALIZED DELIVERY SETTINGS
==================================================

Add Delivery Settings inside existing centralized Settings.

Organize settings into categories.

GENERAL DELIVERY SETTINGS

- Enable delivery
- Restaurant pickup location
- Delivery operating hours
- Minimum order value
- Maximum delivery distance
- Delivery preparation buffer

RIDER SETTINGS

- Automatic assignment
- Manual assignment
- Maximum simultaneous deliveries
- Acceptance timeout
- Rider availability rules
- Rider earnings configuration

MAP AND TRACKING

- Map provider
- Routing provider
- GPS update frequency
- Stale location threshold
- Customer tracking visibility
- Location data retention

PAYMENTS

- Cash on delivery
- Available payment methods
- COD limits
- Cash settlement rules
- Authorized payment verification

DELIVERY CONFIRMATION

- OTP requirement
- OTP expiration
- Proof of delivery
- Manager override
- Failed delivery handling

CUSTOMER EXPERIENCE

- Scheduled delivery
- Available time slots
- Tracking notifications
- Delivery feedback
- Contact options

Ensure settings are restaurant-specific.

Provide meaningful descriptions and validation.

Every visible setting must control actual functionality.

==================================================
34 — REAL-TIME SYNCHRONIZATION
==================================================

Integrate with my existing real-time infrastructure.

Synchronize relevant changes across:

- Owner dashboard
- Manager dashboard
- Delivery dashboard
- Delivery orders
- Rider workspace
- Customer tracking
- Kitchen Display
- POS
- Payments
- Finance
- Inventory
- Customer CRM
- Notifications
- Loyalty system
- Complaint management

Examples:

When a customer places a delivery order, management should
receive it immediately under normal connected conditions.

When the rider accepts an assignment, the dispatcher should
see the updated status.

When a rider picks up an order, customer tracking should
update.

When delivery is completed, applicable Finance, loyalty and
CRM records should synchronize.

Use efficient location update handling.

Avoid excessive database writes and unnecessary global
dashboard refreshes for individual GPS movements.

Scope real-time data to authorized users.

Provide reconnection and stale-data recovery.

Retain manual Refresh buttons.

Measure actual synchronization latency in independent
sessions.

Do not claim guaranteed millisecond synchronization without
measured evidence.

==================================================
35 — ROLE-BASED ACCESS CONTROL
==================================================

Integrate with existing Team & Roles permissions.

OWNER

- Complete delivery management
- Rider accounts
- Tracking
- Zones
- Financial settlements
- Analytics
- Settings

MANAGER

- Authorized delivery operations
- Rider assignment
- Issue resolution
- Relevant settlement approvals

DISPATCHER

- Order assignment
- Active delivery tracking
- Rider coordination
- Operational delivery updates

RIDER

- Own assigned deliveries
- Own delivery instructions
- Own cash collection
- Own earnings
- Own settlement history
- Own shift information

CASHIER

- Authorized payment collection
- COD reconciliation
- Relevant payment information

ACCOUNTANT

- Delivery financial reports
- Rider settlements
- Expenses
- Authorized cash records

KITCHEN

- Relevant food preparation
- Pickup readiness
- Packaging instructions

CUSTOMER

- Own order tracking
- Own delivery information
- Own payment status
- Own receipts

Use existing roles where possible.

Implement missing role support only where required.

Enforce permissions through server-side authorization,
API routes and restaurant-scoped database access.

==================================================
36 — COMPLETE DEMO DATA AND LIVE SIMULATION
==================================================

This is a mandatory requirement.

Extend the existing Demo & Testing workspace.

Create realistic connected synthetic data.

Suggested demo dataset:

- 10 riders
- Different rider availability states
- 5 delivery zones
- 150 historical delivery orders
- 15 active delivery orders
- Orders waiting for assignment
- Deliveries preparing
- Orders ready for pickup
- Active rider deliveries
- Failed deliveries
- Scheduled deliveries
- Returned orders
- COD collections
- Pending settlements
- Completed settlements
- Rider earnings
- Delivery discounts
- Free delivery promotions
- Delivery customer complaints
- Returning customer scenarios

Use realistic Pakistani restaurant examples with PKR
currency and configurable restaurant locations.

Do not use real people's private home addresses.

LIVE DELIVERY SIMULATION

Implement controlled demo controls:

- Create delivery order
- Approve delivery
- Start kitchen preparation
- Mark ready for pickup
- Automatically assign rider
- Simulate rider acceptance
- Simulate rider rejection
- Simulate pickup
- Simulate rider movement
- Simulate delivery delay
- Simulate GPS disconnection
- Simulate arrival
- Simulate OTP verification
- Simulate COD payment
- Complete delivery
- Simulate failed delivery
- Simulate return
- Create settlement
- Simulate cash submission

Demo riders should move realistically along predefined
synthetic routes.

Provide simulation controls:

- Start
- Pause
- Resume
- Stop
- Reset
- Simulation speed

Keep simulated location data clearly identified as demo data.

Ensure the owner can open the demo delivery dashboard and
customer tracking interface simultaneously to observe
synchronized movement.

Demo mode must never:

- Track real riders
- Use real customer location data
- Send actual WhatsApp messages
- Send actual emails
- Process real payments
- Execute actual refunds
- Modify real inventory
- Modify production finance
- Access production restaurant records
- Consume paid map or routing services

==================================================
37 — BACKUP AND RESTORE
==================================================

Integrate all appropriate Phase 08 persistent business
records into the existing backup and restore system.

Include:

- Rider profiles
- Appropriate rider documents
- Vehicle information
- Delivery settings
- Delivery zones
- Delivery pricing configuration
- Historical deliveries
- Assignment history
- Delivery status history
- Rider earnings
- COD collections
- Settlement history
- Delivery failure records
- Authorized proof of delivery
- Delivery complaints
- Relevant financial references

Preserve historical relationships and accounting integrity.

Respect sensitive document and location retention rules.

Do not restore:

- Active login sessions
- Active OTP credentials
- Live tracking tokens
- Expired customer tracking access
- Previous owner secrets

Do not automatically restart historical deliveries or
re-execute previously completed settlements after restore.

Support:

- Complete backup
- Selective backup
- Merge restore
- Complete restore
- Move to this account

Ensure compatibility with older backups.

==================================================
38 — DATABASE SAFETY
==================================================

My application uses Next.js, Prisma and Neon PostgreSQL.

Inspect the actual Prisma schema and database management
strategy.

My application has previously experienced missing database
table errors after implementing new features.

Prevent these issues.

Use additive, backward-compatible database changes.

Preserve:

- Existing restaurant records
- Existing delivery orders
- Existing customer profiles
- Existing employee accounts
- Existing payments
- Existing finance records
- Existing loyalty balances
- Existing complaints
- Existing relationships

Provide:

- Required Prisma schema changes
- Database difference report
- Required SQL
- Safe synchronization commands
- Existing data migration strategy
- Prisma Client generation instructions
- Rollback instructions

Test changes against an isolated development database.

Never reset my database.

Never drop existing business tables.

Never delete existing restaurant records.

Never use force-reset.

Never use accept-data-loss.

Do not modify my live Neon database without explicit
authorization.

Do not leave the project with undocumented pending
database synchronization requirements.

==================================================
39 — TECHNICAL QUALITY AND PERFORMANCE
==================================================

Follow the actual existing project stack.

- Next.js App Router
- React
- TypeScript
- Prisma
- PostgreSQL
- NextAuth
- Tailwind CSS
- Lucide React
- Cloudinary
- pnpm
- Vercel

Keep Prisma and private provider credentials server-only.

Prevent:

- Prisma browser bundling errors
- Hydration mismatches
- Dynamic prerendering errors
- Missing database tables
- Circular imports
- Excessive API requests
- Unnecessary GPS writes
- Duplicate listeners
- Memory leaks
- Inconsistent financial calculations
- Stale delivery assignments
- Race conditions

Optimize map rendering.

Lazy-load heavy map components where appropriate.

Avoid rendering map libraries in unsupported server contexts.

Ensure graceful behaviour when external mapping providers
are unavailable.

Document required external services, environment variable
names, limits and optional costs.

Do not commit secret values.

Do not introduce mandatory paid services without approval.

==================================================
40 — PROFESSIONAL ANIMATIONS AND RESPONSIVENESS
==================================================

Preserve my existing TableOS animations.

Implement appropriate:

- Delivery dashboard card animations
- Animated counters
- Rider marker transitions
- Order status timeline animations
- Assignment notifications
- Delivery progress indicators
- Loading skeletons
- Button interactions
- Modal transitions
- Map panel transitions
- Payment confirmation feedback

Smoothly interpolate actual location updates where useful.

Never present simulated coordinates as verified live tracking.

Respect reduced-motion preferences.

Test responsive layouts at:

- 320px
- 375px
- 390px
- 430px
- 768px
- 1024px
- 1366px
- 1920px

Prioritize mobile usability for riders and customers.

Verify both light and dark modes.

==================================================
41 — COMPLETE PRACTICAL TESTING
==================================================

Perform actual functional and integration testing.

SCENARIO 01

Customer enters a valid delivery address.

System identifies the delivery zone and calculates the
correct delivery fee.

SCENARIO 02

Customer enters an address outside the delivery area.

System clearly explains the restriction and prevents
invalid checkout.

SCENARIO 03

Customer places an order.

Restaurant approves it.

Kitchen prepares the food.

Rider is automatically assigned.

Rider accepts and picks up the order.

Customer tracks delivery.

Rider completes delivery verification.

Payment and finance records update correctly.

SCENARIO 04

Two riders attempt to accept the same exclusive assignment.

Verify only one valid assignment succeeds.

SCENARIO 05

Rider declines an order.

Verify reassignment and management notification.

SCENARIO 06

Rider loses GPS connectivity.

Verify stale location handling without displaying fabricated
live movement.

SCENARIO 07

Customer selects COD.

Rider collects cash.

Manager confirms cash submission.

Verify cash reconciliation and Finance integration.

SCENARIO 08

Customer has an existing free delivery loyalty reward.

Verify the discount is applied correctly without removing
eligible rider earnings.

SCENARIO 09

A customer with a previous packaging complaint places a
new delivery order.

Verify internal service instructions and customer privacy.

SCENARIO 10

A delivery fails.

Verify return handling, applicable refund, inventory,
wastage and financial updates.

SCENARIO 11

Customer schedules a future delivery.

Verify preparation scheduling and assignment timing.

SCENARIO 12

Rider completes multiple deliveries.

Verify earnings and settlement calculations.

SCENARIO 13

Create two independent restaurant workspaces.

Verify complete delivery data isolation.

SCENARIO 14

Test demo delivery simulation with independent owner,
rider and customer browser sessions.

SCENARIO 15

Export and restore an isolated delivery backup.

Verify record counts, relationships and settlement integrity.

SCENARIO 16

Verify historical delivery orders remain accessible after
schema changes.

SCENARIO 17

Test OTP expiration, retry limits and successful single-use
delivery confirmation.

SCENARIO 18

Test customer tracking access after completed, cancelled
and expired deliveries.

Run available project checks:

- Prisma validation
- TypeScript checking
- ESLint
- Unit tests
- Database integration tests
- Browser integration tests
- End-to-end tests
- Production build

Use pnpm.

Add automated regression tests for critical financial,
assignment, tracking and authorization workflows.

Use real browser testing tools where available.

Distinguish simulated GPS testing from real device testing.

Never report tests as passed unless actually executed.

==================================================
42 — FINAL IMPLEMENTATION REPORT
==================================================

After implementation, provide a complete report containing:

1. Existing delivery functionality discovered.
2. Existing features improved.
3. Newly implemented features.
4. Rider management architecture.
5. Rider login and permissions.
6. Automatic assignment logic.
7. Mapping provider selection.
8. Routing provider configuration.
9. GPS tracking implementation.
10. Background tracking limitations.
11. Delivery zone configuration.
12. Delivery charge calculations.
13. Customer tracking implementation.
14. OTP verification.
15. COD handling.
16. Rider earnings calculations.
17. Settlement verification.
18. Finance integration.
19. Inventory integration.
20. Workforce integration.
21. Customer recognition integration.
22. Loyalty and promotional integration.
23. Real-time synchronization measurements.
24. Demo data and simulation.
25. Backup and restore.
26. Prisma schema changes.
27. Required database synchronization.
28. Environment variables required.
29. External services and associated costs.
30. Files created and modified.
31. Dependencies added.
32. Automated test results.
33. Browser testing results.
34. Production build results.
35. Remaining limitations.
36. Manual testing instructions.

Create a permanent implementation document:

docs/PHASE_08_IMPLEMENTATION.md

Include a feature verification table containing:

- Feature name
- Implementation status
- Integration status
- Testing performed
- Final result
- Remaining requirements

Use accurate statuses:

- Already working
- Improved
- Implemented and verified
- Implemented but unverified
- Partially implemented
- Blocked
- Not tested

Provide screenshots where available of:

- Delivery dashboard
- Live delivery map
- Rider management
- Rider mobile workspace
- Customer tracking
- Delivery zones
- Rider settlement
- COD reconciliation
- Delivery analytics
- Demo simulation

==================================================
FINAL IMPORTANT INSTRUCTIONS
==================================================

Implement Phase 08 completely within my existing TableOS
software.

Preserve my original design.

Preserve existing delivery functionality.

Preserve historical customer and business records.

Preserve existing database relationships.

Preserve financial and inventory integrity.

Preserve existing customer recognition.

Preserve existing loyalty and marketing functionality.

Preserve existing sidebar organization.

Preserve existing role-based permissions.

Preserve demo isolation.

Preserve backup and restore.

Do not create unnecessary sidebar links.

Do not create fake production functionality.

Do not use simulated rider locations in production.

Do not introduce mandatory paid services without approval.

Do not send real external messages.

Do not process real customer payments or refunds.

Do not modify the live Neon database without authorization.

Do not begin Phase 09.

Do not commit, push or deploy without my explicit instruction.

Divide the implementation into manageable internal stages.

Maintain a progress checklist.

Complete all independent implementation work before reporting
external dependencies.

If external map configuration or real-device GPS testing
remains unavailable, complete the software integration,
provide a functional demo simulation and clearly explain
the remaining verification requirements.

Implement, integrate, test and document the complete system.

The final result should provide a professional restaurant
delivery experience for customers, riders, managers and
restaurant owners while maintaining my original TableOS
design and business architecture.