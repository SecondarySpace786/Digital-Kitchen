I want to upgrade my existing Digital Restaurant software into a professional, fully functional, multi-role restaurant management system with Role-Based Access Control (RBAC), dedicated role-specific dashboards, customizable permissions, staff assignments and real-time operational synchronization.

The application should remain a single unified system, but every employee should experience a personalized workspace according to their responsibilities, assigned permissions and operational requirements.

The restaurant owner must have complete control over their restaurant, while individual employees should only access the information, features and actions relevant to their responsibilities.
01. Existing Project Context
My existing application uses:
- Next.js
- React
- TypeScript
- Tailwind CSS
- Prisma ORM
- Neon PostgreSQL
- NextAuth
- Lucide React
- Vercel
The application already contains restaurant management modules, authentication, staff management, attendance, order processing, kitchen management, real-time synchronization and other business functionality.
Important Implementation Instructions
Before implementing anything:
- Thoroughly inspect the existing project structure.
- Analyze the complete Prisma schema.
- Review existing authentication and authorization mechanisms.
- Inspect the existing Team & Roles module.
- Understand the existing restaurant workspace and tenant architecture.
- Review existing real-time synchronization functionality.
- Reuse existing APIs, components, services and database models wherever possible.
- Extend existing functionality instead of creating duplicate systems.
- Preserve all existing business records and relationships.
- Preserve the existing restaurant owner's dashboard design.
- Maintain the current branding, typography, color palette and visual identity.
- Do not introduce hardcoded users, permissions or production data.
- Do not reset or delete my existing Neon database.
- Do not switch branches, commit or push changes without my permission.
Implement the complete functionality, including frontend, backend, database integration, authorization and testing.
02. Supported Staff Roles
Implement the following predefined restaurant roles.
Role	Primary Responsibility
Owner	Complete restaurant management
Manager	Daily restaurant operations
Kitchen Staff / Chef	Food preparation and kitchen tickets
Waiter	Table service and customer assistance
Cashier	Billing and payment processing
Delivery Rider	Assigned delivery orders
Receptionist	Reservations and guest management
Cleaning Staff	Table cleaning and preparation
Custom Role	Owner-defined responsibilities
Each role must have its own:
- Dedicated dashboard
- Relevant statistics
- Navigation sidebar
- Quick actions
- Page access
- Action permissions
- Notifications
- Real-time data subscriptions
- Appropriate AI Assistant access
- Profile and attendance information
Permissions must be configurable by the restaurant owner.
03. Owner Dashboard — Complete Restaurant Control
Preserve the existing owner dashboard and enhance its staff management capabilities.

The owner should have complete access to their own restaurant workspace.
Dashboard & Operations
- Complete Overview
- Live Floor Map
- All Orders
- Kitchen Display
- Delivery Management
- Payments
- Reservations
- Customers
- Guest Reviews
- Menu & Combos
- Tables & QR Codes
- Kitchen Stations
- Loyalty Management
- Restaurant Settings
- Restaurant Reports
- Notifications
- AI Assistant
- Backup & Restore
Financial Management
- Today's Revenue
- Historical Revenue
- Sales Reports
- Payment History
- Refund Management
- Discounts
- Tips
- Taxes
- Daily Z-Reports
- Payment Method Breakdown
Staff Management
- Create employees
- Edit employees
- Activate or deactivate accounts
- Assign roles
- Create custom roles
- Configure permissions
- Assign tables and zones
- Assign kitchen stations
- Assign deliveries
- Monitor attendance
- Monitor working hours
- View staff activity
- Review staff performance
- Revoke staff access
- Reset staff credentials securely
The owner must have unrestricted control over their own restaurant's business operations while remaining isolated from other restaurant workspaces and platform-level administrative privileges.
04. Manager Dashboard
Create a dedicated operational dashboard for restaurant managers.
Overview Statistics
- Active Orders
- Occupied Tables
- Available Tables
- Pending Approvals
- Ready Orders
- Staff on Shift
- Pending Reservations
- Active Deliveries
- Today's Sales, when permitted
Manager Responsibilities
- Approve or reject customer orders.
- Monitor kitchen operations.
- Manage dining tables.
- Assign waiters.
- Assign cleaning requests.
- Monitor delivery progress.
- Manage reservations.
- Handle customer complaints.
- Monitor staff attendance.
- Review operational reports.
- Manage menu availability.
- Handle authorized discounts.
Default Restrictions
Managers should not automatically have access to:
- Restaurant ownership transfer
- Subscription and billing account management
- Sensitive financial configuration
- Backup restoration
- Integration credentials
- Owner account management
- Owner-level permission assignment
Allow the owner to grant appropriate additional operational permissions.
05. Dedicated Kitchen Staff / Chef Dashboard
Create a dedicated kitchen-first dashboard optimized for chefs, kitchen staff, tablets and large kitchen displays.

Kitchen employees should automatically land on their kitchen workspace after login.
5.1 Kitchen Statistics
Display live statistics such as:
New Tickets	Cooking	Ready	Average Preparation Time
Dynamic	Dynamic	Dynamic	Dynamic
Additional indicators:
- Delayed Orders
- Pending Items
- Current Kitchen Station
- Completed Items Today
5.2 Kitchen Ticket Management
Each kitchen ticket should clearly display:
- Order number
- Table number
- Order type
- Time received
- Elapsed preparation time
- Dish names
- Quantities
- Selected sizes
- Add-ons
- Customization instructions
- Special customer instructions
- Relevant preparation priority
Kitchen Actions
- Accept Ticket, where applicable
- Start Cooking
- Mark Item as Ready
- Mark Station Preparation Complete
- Report Item Unavailable
- View Preparation Instructions
Use large, easy-to-read action buttons suitable for touchscreens.
5.3 Kitchen Station-Based Access
Kitchen employees must only receive tickets related to their assigned kitchen stations unless explicitly permitted otherwise.

For example:
Employee	Assigned Station	Visible Orders
Chef A	Main Kitchen	Main Kitchen items
Chef B	Grill & Roast	Grill-related items
Chef C	Bar & Beverages	Drinks and beverages
Chef D	Pastry	Desserts and bakery items
If a customer places one order containing items from multiple kitchen stations, distribute the relevant items to their respective stations.

Automatically coordinate the overall order status.

For example:
- Pizza is ready.
- Burger is still cooking.
- Drinks are ready.
The complete order should become Ready only when all required items have completed preparation according to the existing business workflow.

Prevent one station from incorrectly marking another station's items as complete.
5.4 Kitchen Notifications
- New kitchen ticket
- Modified order
- Cancelled order
- Special instructions
- Delayed preparation
- Urgent preparation request
Include optional notification sounds and visual highlighting.
5.5 Kitchen Restrictions
Kitchen staff should not have default access to:
- Revenue and financial reports
- Payment information
- Customer CRM
- Customer contact information
- Restaurant settings
- Staff management
- Backup and restore
- Owner-level information
06. Dedicated Waiter Dashboard
Create a mobile-first waiter dashboard designed for fast restaurant floor operations.

The interface should be optimized for one-handed smartphone usage.
6.1 Waiter Statistics
My Tables	Waiter Calls	Ready to Serve	Pending Orders
Dynamic	Dynamic	Dynamic	Dynamic
Additional statistics:
- Occupied Tables
- Available Tables
- Pending Bill Requests
- Completed Services
- Current Shift Duration
6.2 Assigned Tables
Display interactive cards for the waiter's assigned tables.

Each table card should display:
- Table number
- Zone
- Seating capacity
- Current status
- Number of guests, where available
- Active order count
- Order preparation status
- Pending service requests
- Occupancy duration
Color-Coded Table Status
Status	Color
Available	Green
Occupied	Orange
Reserved	Purple
Cleaning	Grey
Ready to Serve	Blue
Assistance Required	Red
Keep table occupancy status separate from service alerts so multiple conditions can be displayed correctly.
6.3 Waiter Actions
- View Assigned Tables
- Take Customer Order
- Add Items to Existing Order
- View Order Details
- Send Order for Approval
- View Kitchen Progress
- Mark Order as Served
- Request Bill
- Request Table Cleaning
- Handle Customer Assistance
- Update Guest Count
- Transfer Table, when authorized
- Apply authorized order modifications
6.4 Customer Service Requests
When a customer uses the existing Call Waiter feature, immediately notify the assigned waiter.

Support the following workflow:
1. Customer requests assistance.
2. Assigned waiter receives a live notification.
3. Waiter accepts the request.
4. Waiter selects On My Way.
5. Customer sees the updated status.
6. Waiter completes the request.
7. Waiter selects Done.
8. The request automatically disappears from pending requests.
Include fallback routing to an authorized manager or available waiter if the assigned waiter is unavailable.
6.5 Waiter Restrictions
By default, waiters should only see their assigned tables and authorized orders.

They must not access:
- Complete restaurant revenue
- Financial reports
- Other employees' private information
- Bank account settings
- Restaurant ownership information
- Unauthorized tables
- Backup and restore
- Staff permission management
07. Dedicated Cashier Dashboard
Create a professional billing and payment workspace optimized for counter operations.
7.1 Cashier Statistics
- Pending Bills
- Paid Orders
- Unpaid Orders
- Cash Collected
- Digital Payments
- Pending Payment Requests
- Current Shift Collections
Only display monetary information authorized for the current cashier.
7.2 Billing Features
- Search orders by order number.
- Search bills by table number.
- View unpaid bills.
- Generate customer bills.
- Process cash payments.
- Process supported card payments.
- Process Easypaisa and JazzCash payments.
- Handle full-bill payments.
- Handle split-bill payments.
- Manage tips.
- Apply authorized discounts.
- Redeem loyalty rewards.
- Generate digital receipts.
- Send email receipts.
- Resend receipts.
- Print customer receipts.
- Calculate remaining balances.
- Calculate cash change.
7.3 Shift Closing
Provide a personal cashier shift summary containing:
- Opening cash, where configured
- Total transactions
- Cash collected
- Digital payments
- Discounts applied
- Tips collected
- Refunds
- Expected cash
- Actual counted cash
- Cash difference
- Closing time
7.4 Financial Protection
- Prevent duplicate payment processing.
- Prevent payments exceeding the outstanding amount unless handling authorized change.
- Require explicit permissions for refunds.
- Support manager approval for restricted discounts or refunds.
- Preserve existing payment business logic.
- Record sensitive actions in the activity log.
Cashiers should not automatically have access to owner-level financial reports or payment configuration.
08. Dedicated Delivery Rider Dashboard
Create a mobile-first delivery dashboard.
8.1 Rider Statistics
- Assigned Deliveries
- Ready for Pickup
- On the Way
- Delivered Today
- Pending Cash Collection
8.2 Delivery Cards
Each assigned delivery should display:
- Delivery number
- Order number
- Customer name
- Customer phone number
- Delivery address
- Delivery instructions
- Payment method
- Required collection amount
- Delivery status
- Pickup time
- Delivery time
Only expose customer information required for completing the assigned delivery.
8.3 Rider Actions
- Accept Delivery
- Confirm Pickup
- Mark as On the Way
- Open Google Maps
- Call Customer
- WhatsApp Customer
- Report Delivery Problem
- Confirm Cash Collection
- Mark as Delivered
- Report Failed Delivery
8.4 Restrictions
Riders must only access their assigned deliveries.

Restrict access to:
- Other riders' deliveries
- Complete customer database
- Restaurant revenue
- Staff information
- Kitchen management
- Restaurant settings
Remove access to unnecessary customer contact information after delivery completion according to the application's data retention rules.
09. Dedicated Receptionist Dashboard
Create a workspace focused on reservations and guest arrivals.
Dashboard Statistics
- Today's Reservations
- Upcoming Arrivals
- Available Tables
- Waiting Guests
- Checked-In Guests
- Cancelled Reservations
Features
- Create reservations.
- Edit authorized reservations.
- Confirm reservations.
- Manage walk-in customers.
- Manage waiting lists.
- Assign available tables.
- View relevant floor availability.
- Check guests in.
- Cancel bookings.
- Reschedule reservations.
- Contact guests.
- Send authorized booking confirmations.
- Manage guest counts.
Maintain existing seating capacity validation.

Do not allow reservations that exceed table capacity or conflict with existing bookings.
10. Dedicated Cleaning Staff Dashboard
Create a simple, mobile-friendly dashboard for cleaning employees.
Statistics
- Pending Cleaning Requests
- Cleaning in Progress
- Completed Today
- Assigned Tables
Features
- View assigned cleaning requests.
- View table number and zone.
- Accept cleaning request.
- Start Cleaning.
- Mark as Cleaned.
- View personal cleaning history.
- Receive live cleaning notifications.
Automatic Workflow
1. A table requires cleaning.
2. Cleaning staff receive a notification.
3. Staff accept the request.
4. Table status updates to Cleaning.
5. Staff complete the cleaning.
6. Table becomes Available when existing occupancy and reservation rules allow.
7. Relevant dashboards update automatically.
Cleaning staff should not have access to customer details, payments, revenue or unrelated restaurant information.
11. Advanced Team & Roles Management
Upgrade the existing Team & Roles module into a complete permission management center.

The restaurant owner should be able to manage the entire team without changing source code.
11.1 Employee Management
Provide:
- Add Employee
- Edit Employee
- Employee Profile
- Employee ID
- Profile Picture
- Full Name
- Email Address
- Contact Number
- Assigned Role
- Assigned Zone
- Assigned Tables
- Assigned Kitchen Station
- Shift Assignment
- Account Status
- Joining Date
- Last Login
- Current Shift Status
- Reset Credentials
- Deactivate Account
- Reactivate Account
- Revoke Active Sessions
Preserve historical records when an employee is deactivated.
11.2 Custom Role Creation
Allow owners to create custom roles such as:
- Head Chef
- Assistant Chef
- Senior Waiter
- Floor Supervisor
- Assistant Manager
- Branch Manager
- Delivery Supervisor
- Inventory Manager
- Accountant
Provide:
- Role name
- Role description
- Role icon
- Role color
- Default landing page
- Assigned permissions
- Data visibility scope
- Notification preferences
- Assigned employees
Allow existing roles to be duplicated as templates and customized.

Prevent staff from creating or assigning roles with privileges exceeding their own authorization.
12. Granular Permission Management
Create an advanced permission editor using grouped sections and toggle switches.

Support permissions at both module and individual action levels.
Example Permission Matrix
Permission	Owner	Manager	Chef	Waiter	Cashier
View Overview	✅	✅	—	—	—
View Orders	✅	✅	Assigned	Assigned	Billing
Create Orders	✅	✅	❌	✅	Optional
Approve Orders	✅	✅	❌	Optional	❌
Cancel Orders	✅	✅	❌	❌	❌
Start Cooking	✅	✅	✅	❌	❌
Mark Ready	✅	✅	✅	❌	❌
Mark Served	✅	✅	❌	✅	❌
Process Payments	✅	Optional	❌	❌	✅
Approve Refunds	✅	Optional	❌	❌	❌
View Full Revenue	✅	Optional	❌	❌	❌
Manage Menu	✅	Optional	❌	❌	❌
Manage Staff	✅	Optional	❌	❌	❌
Manage Settings	✅	Restricted	❌	❌	❌
Backup & Restore	✅	❌	❌	❌	❌
Use this as the initial permission template while allowing the owner to customize appropriate operational permissions.
12.1 Permission Categories
Implement granular permissions for:
Orders
- View
- Create
- Edit
- Approve
- Reject
- Cancel
- Change Status
- View History
Kitchen
- View Tickets
- Accept Tickets
- Start Cooking
- Mark Ready
- Manage Availability
- View All Stations
Tables
- View Tables
- Manage Tables
- Assign Tables
- Transfer Tables
- Change Status
- Request Cleaning
- Manage QR Codes
Payments
- View Bills
- Process Payments
- Split Bills
- Apply Discounts
- Process Refunds
- Approve Refunds
- Print Receipts
- Resend Receipts
- View Financial History
Customers
- View Customers
- Create Customers
- Edit Customers
- View Contact Details
- Manage Loyalty
- View Purchase History
Additional Modules
- Reservations
- Delivery
- Menu Management
- Staff Management
- Attendance
- Reports
- Notifications
- AI Assistant
- Settings
- Backup
- Restore
- Data Export
12.2 Data Visibility Scope
Support configurable access scopes:
- Entire Restaurant
- Assigned Zone
- Assigned Tables
- Assigned Kitchen Station
- Assigned Deliveries
- Own Records Only
- Current Shift Only
- No Access
Example:

An owner should be able to allow a waiter to create orders while restricting them to tables T-01, T-02 and T-03.
12.3 Employee-Specific Permission Overrides
Allow the owner to grant or restrict individual permissions independently of the default role.

For example, two waiters may have different permissions:
- Waiter A can create and approve orders.
- Waiter B can only create orders.
Define clear permission precedence, protect non-delegable owner privileges and apply permission changes to active sessions promptly.
13. Individual Staff Authentication
Every employee must have their own authorized identity.

Integrate with the existing NextAuth authentication system.
Login Options
- Email and Password
- Individual Staff PIN
- Employee ID with appropriate authentication
- Secure invitation-based account activation
Requirements
- Never use one shared production PIN for every employee.
- Store passwords and PINs securely using appropriate hashing.
- Implement login rate limiting.
- Prevent inactive employees from logging in.
- Support secure password and PIN reset.
- Maintain accurate login activity.
- Support session revocation.
- Keep development authentication separate from production authentication.
- Preserve the existing owner login functionality.
Automatic Role-Based Landing Pages
After successful authentication, automatically redirect users to their relevant dashboard.
Role	Suggested Landing Route
Owner	/dashboard
Manager	/dashboard/manager
Kitchen Staff	/dashboard/kitchen
Waiter	/dashboard/waiter
Cashier	/dashboard/cashier
Delivery Rider	/dashboard/rider
Receptionist	/dashboard/reception
Cleaning Staff	/dashboard/cleaning
Custom Role	Authorized configured page
Reuse existing routes where appropriate and avoid unnecessary duplicate pages.

If an employee attempts to access an unauthorized page, display an appropriate access-denied message or redirect them to their authorized workspace.
14. Dynamic Sidebar & Navigation
The existing sidebar must dynamically adapt to the logged-in user's role and permissions.
Owner Sidebar
Preserve all existing authorized restaurant management links.
Kitchen Sidebar
- Kitchen Overview
- Live Tickets
- Cooking
- Ready Orders
- Item Availability
- My Shift
- My Profile
Waiter Sidebar
- Waiter Overview
- My Tables
- Take Order
- Service Requests
- Ready to Serve
- My Orders
- My Shift
- My Profile
Cashier Sidebar
- Billing Overview
- Pending Bills
- Payments
- Receipts
- Shift Summary
- My Profile
Rider Sidebar
- My Deliveries
- Ready for Pickup
- On the Way
- Delivery History
- Cash Collection
- My Profile
Receptionist Sidebar
- Reception Overview
- Reservations
- Waitlist
- Table Availability
- Guest Check-In
- My Profile
Cleaning Staff Sidebar
- Cleaning Overview
- Pending Requests
- In Progress
- Completed
- My Profile
Navigation Rules
- Show only authorized links.
- Hide empty navigation groups.
- Preserve original TableOS branding.
- Preserve existing sidebar collapse and expand behaviour.
- Maintain active-link indicators.
- Maintain hover effects and tooltips.
- Adapt navigation dynamically when permissions change.
- Apply the same restrictions to header shortcuts, global search, quick actions, footer links and contextual menus.
15. Employee Assignment Management
Create an intuitive assignment management interface inside Team & Roles.
Waiter Assignment
The owner or authorized manager should be able to assign:
- One or multiple dining zones
- Individual tables
- All tables within a zone
- Temporary table coverage
- Shift-specific assignments
Kitchen Assignment
- Single kitchen station
- Multiple kitchen stations
- All stations, when authorized
- Temporary station reassignment
Delivery Assignment
- Manual delivery assignment
- Rider availability
- Active delivery workload
- Delivery reassignment
Cleaning Assignment
- Individual tables
- Specific zones
- Pending cleaning requests
Shift Handover
When employees finish their shifts:
- Identify pending responsibilities.
- Allow authorized reassignment.
- Preserve existing order progress.
- Prevent service requests from being lost.
- Notify newly assigned employees.
- Maintain assignment history.
16. Role-Based Real-Time Notifications
Integrate the new permission system with the existing real-time synchronization architecture.

Every employee should receive notifications relevant to their responsibilities.
Event	Notification Recipients
New Customer Order	Owner, Manager, Assigned Waiter
Order Approved	Relevant Kitchen Staff
Order Modified	Relevant Kitchen Staff and Waiter
Order Ready	Assigned Waiter
Customer Calls Waiter	Assigned Waiter
Bill Requested	Cashier and Assigned Waiter
Payment Completed	Authorized Cashier and Owner
New Reservation	Receptionist and Manager
Delivery Ready	Assigned Rider
Delivery Completed	Authorized Delivery Manager
Table Requires Cleaning	Assigned Cleaning Staff
Table Cleaned	Assigned Waiter and Receptionist
Item Unavailable	Relevant Staff and Manager
Staff Clocked In	Authorized Manager and Owner
Synchronization Requirements
- Target sub-second updates under normal network conditions.
- Reuse the existing real-time infrastructure.
- Automatically update affected dashboards.
- Update counts and notification badges.
- Prevent duplicate notifications.
- Respect employee notification preferences.
- Ensure unauthorized users never receive restricted event payloads.
- Update subscriptions when roles or assignments change.
- Support connection recovery.
17. Staff Attendance & Shift Management
Extend the existing Clock In and Clock Out functionality.
Employee Features
- Clock In
- Clock Out
- Start Break
- End Break
- Current Shift Timer
- Today's Working Hours
- Personal Attendance History
- Assigned Shift Schedule
Preserve the existing live On shift header indicator.
Owner & Manager Features
- Staff currently on duty
- Staff currently on break
- Late arrivals
- Completed shifts
- Total working hours
- Overtime, where configured
- Attendance history
- Shift schedules
- Authorized attendance corrections
- Attendance export
Operational Access
Allow the owner to configure whether specific staff roles must be clocked in before performing operational actions.

Employees must still be able to access their clock-in functionality when off shift.
18. Live Staff Monitoring Dashboard
Add a dedicated Staff Live Overview section for the owner and authorized managers.

Display staff status in real time.
Employee	Role	Status	Assignment	Shift Duration
Abdul Rehman	Waiter	On Shift	Main Hall	2h 15m
Ahmed	Chef	On Shift	Grill & Roast	3h 20m
Ali	Rider	On Delivery	Delivery #104	1h 30m
Hassan	Cashier	On Break	Counter 1	4h 10m
These are illustrative examples. Use actual database information.
Features
- Search employees.
- Filter by role.
- Filter by shift status.
- View current assignments.
- View pending responsibilities.
- Reassign operational work.
- View assigned workload.
- View last recorded activity.
Keep online connection status separate from attendance status.
19. Role-Based AI Assistant
Upgrade the existing AI Assistant to understand the authenticated employee's permissions and assignments.

Preserve the existing English, Urdu and Roman Urdu support.
Owner Examples
- What is today's total revenue?
- Which dishes are selling the most?
- How many employees are working today?
- Show today's pending payments.
Kitchen Staff Examples
- How many tickets are pending at my station?
- Which orders are delayed?
- What dishes should I prepare next?
Waiter Examples
- Which of my tables need assistance?
- Which orders are ready to serve?
- What is the status of Table T-04?
Cashier Examples
- Which bills are pending?
- How much cash have I collected during my shift?
- Find receipt number RCP-12345.
Delivery Rider Examples
- What is my next assigned delivery?
- How much cash do I need to collect?
Mandatory AI Restrictions
- Enforce permissions before retrieving information.
- Restrict AI database queries to authorized records.
- Prevent disclosure of restricted financial or customer information.
- Prevent unauthorized actions through AI instructions.
- Isolate conversation history between employees.
- Respect restaurant workspace boundaries.
- Require confirmation for authorized sensitive actions.
- Preserve the existing AI Assistant interface.
The AI Assistant must follow the same authorization rules as the rest of the application.
20. Preview as Role — Owner Feature
Implement a Preview as Role feature inside Team & Roles.

The owner should be able to preview the application from the perspective of different employees without logging out.
Available Options
- Preview as Manager
- Preview as Chef
- Preview as Waiter
- Preview as Cashier
- Preview as Delivery Rider
- Preview as Receptionist
- Preview as Cleaning Staff
- Preview as Custom Role
- Preview as Specific Employee
Preview Behaviour
- Display the selected role's dashboard.
- Display its authorized sidebar.
- Display its relevant statistics.
- Show accessible features.
- Demonstrate assignment-based visibility.
- Display a clear preview banner.
- Provide an Exit Preview button.
- Preserve the owner's authenticated session.
Preview mode must be strictly read-only.

Prevent actual orders, payments, refunds, notifications, attendance changes and other business modifications from being triggered during preview.
21. Comprehensive Authorization & Security
Implement centralized server-side authorization throughout the application.

Hiding sidebar links alone is insufficient.

Enforce permissions at every relevant level:
- Dashboard access
- Page access
- API routes
- Server Actions
- Database queries
- Business services
- Buttons and actions
- Search results
- Data exports
- Notifications
- Real-time subscriptions
- AI Assistant tools
- Reports
- Backup and restore
Mandatory Security Rules
- Deny unauthorized access by default.
- Derive identity and restaurant membership from trusted authenticated sessions.
- Never trust client-supplied roles or permissions.
- Validate resource ownership and assignment server-side.
- Prevent employees from accessing another restaurant's information.
- Prevent employees from modifying their own permissions.
- Prevent unauthorized role escalation.
- Restrict sensitive fields in API responses.
- Revalidate permissions after role changes.
- Revoke access promptly when an employee is deactivated.
- Protect the restaurant owner's account from accidental permission removal or lockout.
For example, if a waiter manually enters /dashboard/settings, the application must prevent access even when the waiter knows the URL.
22. Staff Activity & Audit Logs
Extend the existing Recent Staff & Workspace Activity functionality.

Record important operations, including:
- Employee login and logout
- Clock In and Clock Out
- Order creation
- Order modification
- Order approval
- Order cancellation
- Kitchen status changes
- Table changes
- Payments
- Discounts
- Refunds
- Receipt resending
- Delivery status updates
- Role changes
- Permission changes
- Employee activation and deactivation
- Assignment changes
- Authorized sensitive operations
Each activity record should include relevant information:
- Employee identity
- Employee role
- Action performed
- Affected module
- Related record reference
- Timestamp
- Previous and updated values where appropriate
Do not store passwords, PINs, tokens or sensitive credentials in activity logs.
23. Backup & Restore Integration
Integrate the new staff and permission system with my existing complete backup and restore functionality.

Include:
- Custom role definitions
- Operational permission templates
- Staff business profiles
- Staff assignments
- Shift history
- Attendance history
- Staff activity records
Maintain the existing owner-independent migration requirements.

When importing data into another owner account:
- Preserve the destination owner's identity.
- Never transfer the previous owner's credentials.
- Never automatically grant access to previous employees.
- Restore staff profiles as inactive until authorized.
- Safely remap staff and role relationships.
- Preserve historical activity references.
- Require review before activating imported permissions.
24. Premium Role-Specific UI/UX
Every dedicated dashboard should feel professionally designed for its operational purpose.

Maintain a consistent TableOS design system throughout the software.
Role	Interface Priority
Owner	Analytics and complete management
Manager	Operational monitoring
Chef	Large kitchen tickets and timers
Waiter	Mobile-friendly interactive table cards
Cashier	Fast billing and payment processing
Rider	Mobile delivery workflow
Receptionist	Reservations and guest scheduling
Cleaning Staff	Simple task management
Design Requirements
- Preserve existing typography.
- Preserve existing branding.
- Maintain orange accent colors.
- Maintain rounded cards.
- Maintain consistent button alignment.
- Use relevant Lucide icons.
- Include subtle animations.
- Support light and dark modes.
- Provide appropriate loading skeletons.
- Include meaningful empty states.
- Include clear error messages.
- Support keyboard navigation.
- Ensure accessible touch targets.
Avoid unnecessarily filling staff dashboards with unrelated statistics or modules.
25. Responsive Design
Ensure complete responsiveness across:
- Desktop monitors
- Laptops
- Tablets
- Mobile phones
- Kitchen display screens
Mobile Staff Experience
Prioritize mobile usability for:
- Waiters
- Delivery riders
- Cleaning staff
Provide:
- Compact mobile header
- Role-specific bottom navigation where appropriate
- Large touch-friendly action buttons
- Easy one-handed operation
- Accessible notifications
- Quick status updates
- Minimal unnecessary scrolling
- No horizontal overflow
Kitchen Display Experience
- Large readable ticket cards.
- High-contrast status indicators.
- Responsive ticket grids.
- Clearly visible preparation timers.
- Optional fullscreen display.
- Touch-friendly controls.
26. Database & Migration Safety
Extend the Prisma schema only where required.

Inspect whether existing models can support:
- Staff roles
- Permission definitions
- Role permissions
- Employee-specific overrides
- Table assignments
- Zone assignments
- Kitchen station assignments
- Delivery assignments
- Shift schedules
- Staff invitations
- Attendance records
- Audit events
Mandatory Database Rules
- Create non-destructive migrations.
- Preserve existing owner accounts.
- Preserve existing employees and their records.
- Preserve customer and restaurant data.
- Preserve orders, payments and transaction history.
- Maintain foreign key integrity.
- Prevent duplicate role assignments.
- Maintain restaurant-specific data isolation.
- Include rollback instructions.
- Do not reset or recreate the production database.
- Do not execute destructive production migrations.
Ensure existing owners retain their full restaurant access after migration.
27. Performance Optimization
- Reuse existing data-fetching infrastructure.
- Avoid unnecessary API requests.
- Avoid duplicate real-time connections.
- Fetch only authorized and relevant data.
- Optimize database queries and indexes.
- Prevent unnecessary dashboard re-renders.
- Maintain existing search, filters and pagination.
- Preserve unsaved form data during background updates.
- Ensure fast navigation between authorized pages.
- Refresh permission-dependent interfaces when access changes.
28. Mandatory End-to-End Testing
Test using isolated employee accounts and a dedicated test workspace.
Scenario A — Complete Restaurant Workflow
1. Customer scans a table QR code.
2. Customer places an order.
3. Assigned waiter and manager receive notifications.
4. Authorized staff approve the order.
5. Relevant kitchen stations receive their respective items.
6. Chefs start cooking.
7. All required items are marked ready.
8. Assigned waiter receives a ready notification.
9. Waiter marks the order as served.
10. Customer requests the bill.
11. Cashier processes payment.
12. Customer receives a digital receipt.
13. Owner's financial dashboard updates.
14. Cleaning staff receive a cleaning request.
15. Cleaning staff complete the task.
16. Table becomes available when appropriate.
Verify that each role receives only its authorized information throughout the workflow.
Scenario B — Permission Testing
Verify that:
- A chef cannot access restaurant revenue.
- A waiter cannot access unauthorized tables.
- A rider cannot access another rider's deliveries.
- A cashier cannot approve unauthorized refunds.
- Cleaning staff cannot access payment information.
- A manager cannot change restaurant ownership.
- A deactivated employee immediately loses application access.
- An employee cannot access another restaurant's data.
Scenario C — Dynamic Permission Changes
1. Owner grants a waiter permission to approve orders.
2. Waiter's interface updates.
3. Waiter successfully performs the authorized action.
4. Owner removes the permission.
5. The action becomes unavailable.
6. The backend prevents further unauthorized approval requests.
Scenario D — Multi-Station Orders
Verify that orders containing dishes from multiple kitchen stations are correctly distributed and synchronized.
Scenario E — Shift Handover
Verify that pending orders, waiter calls and assigned responsibilities can be transferred without losing operational information.
Scenario F — Existing Functionality
Verify that the following continue working correctly:
- Customer QR ordering
- Public restaurant pages
- Online delivery
- Table reservations
- Customer payments
- Email receipts
- WhatsApp integration
- Loyalty system
- Guest reviews
- AI Assistant
- Real-time synchronization
- Backup and restore
- Existing owner dashboard
29. Development Phases
Because this is a major system enhancement, implement it in structured phases.
Phase 1 — Foundation
- Existing system audit
- Database design
- Roles and permission architecture
- Authentication integration
- Server-side authorization
- Existing owner compatibility
Phase 2 — Staff Administration
- Team & Roles management
- Custom role creation
- Permission configuration
- Employee accounts
- Staff assignments
Phase 3 — Operational Dashboards
- Manager dashboard
- Kitchen dashboard
- Waiter dashboard
- Cashier dashboard
Phase 4 — Additional Staff Dashboards
- Delivery rider dashboard
- Receptionist dashboard
- Cleaning staff dashboard
Phase 5 — Advanced Integration
- Role-based notifications
- Live synchronization
- Staff monitoring
- Shift management
- Role-based AI Assistant
- Preview as Role
- Backup integration
Phase 6 — Validation
- Authorization testing
- End-to-end operational testing
- Responsive design testing
- Performance optimization
- Production build verification
Complete each phase systematically and continue with the remaining phases until the entire implementation is finished.
30. Final Validation & Implementation Report
Run the relevant project validation commands.
npx prisma validate
npx prisma generate
npx tsc --noEmit
pnpm lint
pnpm build

Resolve errors introduced by the implementation.

Provide a final report containing:
- Completed features
- Created dashboards
- Supported roles
- Permission matrix
- New database models
- Database migrations
- Modified files
- New components
- API changes
- Authentication improvements
- Real-time integration status
- Mobile responsiveness status
- Test results
- Required environment variables
- Deployment instructions
- Remaining limitations
Provide role-by-role verification results showing which features and permissions have actually been tested.
Final Mandatory Instruction
I want to transform my existing Digital Restaurant application into a complete professional multi-role restaurant operating system.

The restaurant owner must retain complete control over their restaurant.

Every employee should have a dedicated, personalized and operationally relevant workspace according to their role, permissions, assignments and current responsibilities.

One application, one restaurant workspace, multiple employee roles, independently controlled permissions and fully synchronized operations.

Preserve my existing software's original design, restaurant data, authentication, business logic and customer-facing functionality.

Do not create disconnected demonstration pages, dummy statistics or frontend-only permission restrictions.

Every feature must be connected to the actual backend, database, authenticated employee and existing restaurant workflows.

Do not stop after generating an implementation plan. Proceed with the complete implementation, test every supported role and accurately report the results.

Do not commit, push, deploy or perform destructive database operations without my explicit authorization.