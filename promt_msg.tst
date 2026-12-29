PHASE 05 — ADVANCED STAFF, HR, PAYROLL &
WORKFORCE MANAGEMENT SYSTEM

Project: Digital Restaurant / TableOS

Act as a senior full-stack developer, HR management
software architect, payroll system specialist,
database engineer and professional UI/UX designer.

Implement a comprehensive Staff, Human Resources,
Payroll and Workforce Management System inside my
existing Digital Restaurant / TableOS application.

The objective is to allow restaurant owners to manage
their entire workforce from a single application.

Employees should also have access to their own
authorized self-service workspace.

Implement actual frontend, backend, database models,
business logic, integrations and testing.

Do not create a frontend-only demonstration.

This implementation will be independently audited
afterwards by another developer, so maintain clear
architecture, documentation and implementation tracking.

==================================================
01. EXISTING APPLICATION AND PREVIOUS PHASES
==================================================

The following development phases have already been
worked on:

Phase 01 — System Audit and Stability
Phase 02 — Smart Inventory and Suppliers
Phase 02.5 — Demo Workspace and Live Simulation
Phase 03 — Finance and Accounting
Phase 04 — Advanced POS System
Phase 04.5 — AI Marketing Studio

Before implementing Phase 05, carefully inspect the
existing codebase and previous phase documentation.

Review the actual implementation of:

- Team & Roles
- Employee accounts
- Staff login portal
- Employee IDs
- Staff QR login
- PIN and password authentication
- Role-based permissions
- Custom roles
- Employee profile pictures
- Employee CV uploads
- Staff assignments
- Kitchen station assignments
- Attendance
- Clock-in and clock-out
- Shift management
- Header shift timer
- Staff activity history
- Finance and salary records
- POS cashier shifts
- Notifications
- Email delivery
- WhatsApp integration
- Real-time synchronization
- Demo Workspace
- Backup and restore

Upgrade the existing functionality.

Do not create duplicate employee, authentication,
attendance, shift, salary or accounting systems.

Preserve existing employee accounts, IDs, passwords,
PINs, permissions and historical records.

==================================================
02. EXISTING DESIGN SYSTEM — MANDATORY
==================================================

My application already has an established design system.

Before creating new interfaces, inspect the existing
dashboard, Team & Roles, Finance, Inventory and POS pages.

Strictly follow the existing TableOS visual identity.

Preserve:

- Original restaurant branding
- Original TableOS logo
- Existing typography
- Warm background colors
- Orange accent colors
- Header
- Sidebar
- Footer
- Existing cards
- Button styles
- Input fields
- Dropdowns
- Tables
- Modal designs
- Border radius
- Shadows
- Spacing
- Light mode
- Dark mode
- Existing animation system

Do not introduce an unrelated HR dashboard design.

Every employee role must use the same underlying design
system and application layout.

Only authorized content, navigation and available actions
should change according to the employee's role.

Reuse existing components wherever possible.

==================================================
03. WORKFORCE SIDEBAR NAVIGATION
==================================================

Create a dedicated sidebar navigation group named:

Workforce

Include permission-based navigation for:

- Workforce Overview
- Team & Roles
- Attendance
- Duty Schedule
- Shifts
- Leave Management
- Payroll
- Salary Advances
- Tasks
- Performance
- Staff Chat
- Announcements
- Documents
- Workforce Reports
- Workforce Settings

Organize related functionality into tabs where necessary
to avoid an overcrowded sidebar.

Preserve the existing Team & Roles functionality and
route compatibility.

Do not create duplicate navigation links.

Ensure:

- Correct active route highlighting.
- Correct header breadcrumbs.
- Correct page loader icons.
- Collapsible navigation groups.
- Correct hover and focus styling.
- Readable text in light and dark modes.
- Proper mobile navigation.
- Role-based visibility.

Use the centralized navigation architecture where
available.

==================================================
04. WORKFORCE OVERVIEW DASHBOARD
==================================================

Create a professional Workforce Overview dashboard.

Use a clean, bannerless heading following the existing
Overview page design.

Include:

- Dynamic greeting
- Restaurant name
- Current date
- Current working shift
- Live workforce status
- Refresh button
- Add Employee button
- Create Schedule button
- Process Payroll button

PRIMARY KPI CARDS

- Total Employees
- Currently On Shift
- Present Today
- Absent Today

ADDITIONAL WORKFORCE METRICS

- Late Arrivals
- Employees on Leave
- Available Employees
- Employees on Break
- Upcoming Shifts
- Pending Leave Requests
- Pending Tasks
- Overtime Hours
- Monthly Labour Cost
- Outstanding Salaries
- Salary Advances
- New Employees

DASHBOARD SECTIONS

- Live Team
- Today's Attendance
- Upcoming Shifts
- Department Distribution
- Attendance Trends
- Employee Performance
- Upcoming Birthdays
- Work Anniversaries
- Pending Approvals
- Expiring Documents
- Recent Staff Activities
- Payroll Summary
- Important Announcements

Provide clickable metrics that open relevant filtered
records.

Show conditional alerts only when actual records exist.

==================================================
05. ADVANCED EMPLOYEE MANAGEMENT
==================================================

Upgrade the existing Team & Roles page.

Provide:

- Employee table view
- Employee card view
- Employee search
- Department filters
- Role filters
- Employment status filters
- Shift filters
- Joining date filters
- Sorting
- Pagination
- Bulk authorized actions
- Export employee records

Each employee should have a dedicated profile.

PERSONAL INFORMATION

- Profile picture
- Full name
- Employee ID
- Father or guardian name where appropriate
- Date of birth
- Gender where voluntarily provided
- Phone number
- WhatsApp number
- Work email
- Residential address
- City
- Country

EMPLOYMENT INFORMATION

- Department
- Designation
- Assigned role
- Employment type
- Joining date
- Probation period
- Employment status
- Reporting manager
- Assigned kitchen station
- Assigned tables
- Assigned dining zone
- Default shift
- Weekly working days

EMERGENCY CONTACT

- Contact person
- Relationship
- Phone number
- Alternative contact

FINANCIAL INFORMATION

- Salary type
- Basic salary
- Allowances
- Payment method
- Payment account details
- Salary payment date

Make sensitive personal and financial fields optional
where appropriate and restrict access.

Do not collect unnecessary sensitive information.

==================================================
06. IMPROVE ADD TEAM MEMBER WIZARD
==================================================

Upgrade my existing Add Team Member multi-step modal.

Preserve the current design and existing functionality.

Organize the wizard into logical steps:

STEP 1 — Personal Information

- Profile picture
- Full name
- Generated employee ID
- Email
- Phone and WhatsApp
- Address
- Date of birth
- Emergency contact

STEP 2 — Employment Information

- Department
- Designation
- Employment type
- Joining date
- Probation
- Reporting manager

STEP 3 — Role & Permissions

- Existing role selection
- Custom roles
- Permission preview
- Additional authorized permissions

STEP 4 — Work Assignments

- Kitchen station
- Table assignments
- Dining zone
- Default shift
- Working days

STEP 5 — Salary Information

- Salary type
- Basic salary
- Allowances
- Overtime eligibility
- Payment method
- Payment schedule

STEP 6 — Documents

- CV
- Employment agreement
- Identification documents where required
- Certificates
- Other relevant documents

STEP 7 — Login Credentials

- Account status
- Employee ID
- PIN login
- Password login
- Generate PIN
- Generate password
- Confirm PIN
- Confirm password
- Require password change
- Secure email setup link

STEP 8 — Review & Confirm

Display an organized summary of entered information
with Edit buttons for individual sections.

Requirements:

- Preserve progress between steps.
- Validate every required field.
- Show inline validation errors.
- Prevent duplicate employee IDs.
- Prevent duplicate accounts according to existing rules.
- Prevent browser autofill from inserting owner credentials.
- Mask passwords and PINs by default.
- Validate password confirmation in real time.
- Allow skipping optional sections.
- Allow saving an incomplete employee profile as a draft
  without enabling login.
- Ensure mobile responsiveness.
- Keep navigation buttons accessible.

Never display existing stored passwords or PINs.

==================================================
07. EMPLOYEE PROFILE PAGE
==================================================

Create a professional individual employee profile.

Include a profile header with:

- Employee picture
- Full name
- Employee ID
- Designation
- Department
- Role
- Employment status
- Current shift status
- Joining date

Provide tabs:

- Overview
- Personal Information
- Employment
- Attendance
- Duty Schedule
- Salary & Payroll
- Leaves
- Tasks
- Performance
- Documents
- Activity History
- Security

Authorized employee actions:

- Edit profile
- Change role
- Update permissions
- Assign shift
- Assign task
- Record attendance correction
- Update salary
- Upload document
- Generate setup link
- Reset login credentials
- Suspend access
- Reactivate employee
- Record resignation
- Archive employee

Preserve historical employee records.

Do not permanently delete employees who are referenced
by historical orders, payments, payroll or audit records.

==================================================
08. DEPARTMENT MANAGEMENT
==================================================

Create configurable employee departments.

Default departments:

- Management
- Front Desk
- Waiter & Service
- Kitchen
- BBQ & Grill
- Bar & Beverages
- Bakery & Desserts
- Cashier & Accounts
- Delivery
- Inventory
- Cleaning
- Marketing
- Administration

Allow authorized owners to:

- Create departments
- Edit departments
- Assign department managers
- Assign employees
- Configure working shifts
- Define staffing requirements
- Archive departments

Display employee counts, attendance and authorized
department performance summaries.

==================================================
09. ADVANCED ATTENDANCE SYSTEM
==================================================

Upgrade existing attendance functionality.

Support:

- Clock In
- Clock Out
- Start Break
- End Break
- Resume Shift
- Authorized manual attendance
- Attendance correction requests
- Attendance approval
- Attendance history

Attendance statuses:

- Present
- Absent
- Late
- Early Departure
- Half Day
- Paid Leave
- Unpaid Leave
- Sick Leave
- Weekly Off
- Holiday
- On Break
- Missing Clock Out

Automatically calculate:

- Scheduled start time
- Actual clock-in time
- Scheduled end time
- Actual clock-out time
- Total shift duration
- Paid break duration
- Unpaid break duration
- Net working hours
- Late arrival minutes
- Early departure minutes
- Eligible overtime

Prevent:

- Duplicate clock-ins
- Overlapping shifts
- Invalid clock-out times
- Duplicate attendance records
- Negative working durations
- Unauthorized attendance modifications

Support overnight shifts correctly.

Example:

Clock In: 8:00 PM
Clock Out: 2:00 AM next day
Break: 30 minutes

Expected net working time:
5 hours and 30 minutes.

Use the restaurant's configured timezone.

Preserve original attendance events and audit all
authorized corrections.

==================================================
10. LIVE EMPLOYEE STATUS
==================================================

Create a live workforce monitoring section.

Display:

- Employee photo
- Employee name
- Role
- Department
- Current status
- Assigned station
- Current task
- Clock-in time
- Current break
- Working duration
- Last authorized activity

Live statuses:

- On Shift
- Available
- Busy
- On Break
- Off Duty
- On Leave
- Offline

Distinguish login connection status from attendance
and actual work status.

Integrate with the existing header shift timer.

When an employee clocks in or out, all relevant authorized
screens should update automatically.

Provide direct actions for authorized managers:

- Assign task
- Send message
- View attendance
- View shift
- Request shift correction

==================================================
11. DUTY SCHEDULE AND SHIFT PLANNER
==================================================

Implement an interactive employee scheduling calendar.

Views:

- Daily
- Weekly
- Monthly
- Department
- Employee
- Kitchen Station

Support:

- Drag and drop shift assignment
- Copy previous week's schedule
- Duplicate shift
- Recurring shifts
- Assign multiple employees
- Shift templates
- Draft schedule
- Publish schedule
- Print schedule
- Export PDF
- Employee availability
- Weekly days off

Default shift examples:

Morning Shift
8:00 AM – 4:00 PM

Evening Shift
4:00 PM – 12:00 AM

Night Shift
12:00 AM – 8:00 AM

Split Shift
11:00 AM – 3:00 PM
6:00 PM – 10:00 PM

These must be fully configurable.

Detect scheduling conflicts:

- Overlapping shifts
- Approved leave
- Employee unavailability
- Insufficient rest according to configured policy
- Excessive scheduled hours
- Missing required staff
- Understaffed kitchen stations
- Duplicate assignments

Notify employees when a schedule is published or changed.

Do not notify employees about unpublished drafts.

==================================================
12. SMART STAFF SCHEDULING
==================================================

Use existing restaurant operational information to
provide staffing recommendations.

Analyze:

- Historical order volume
- Peak hours
- Dining occupancy
- Weekend rush
- Delivery demand
- Kitchen workload
- Employee availability
- Approved leaves
- Required roles

Provide suggestions such as:

- Two additional waiters recommended for Friday dinner.
- Additional cashier recommended during evening rush.
- Main Kitchen is understaffed tomorrow.
- One employee has overlapping shifts.

Show the data behind each recommendation.

Provide a Generate Suggested Schedule feature.

Generated schedules must remain drafts until approved
by an authorized manager.

Do not assign shifts automatically without approval.

Provide deterministic recommendations without requiring
an external AI service.

==================================================
13. SHIFT SWAP AND AVAILABILITY
==================================================

Allow employees to:

- Submit weekly availability.
- Request a shift swap.
- Request shift coverage.
- Accept eligible shift requests.
- Request a schedule change.

Support approval workflows:

- Pending
- Accepted by colleague
- Pending manager approval
- Approved
- Rejected
- Cancelled

Validate that replacement employees have appropriate
roles, qualifications and availability.

Update the published schedule only after completing
the required approvals.

==================================================
14. LEAVE MANAGEMENT
==================================================

Create a complete leave management system.

Configurable leave types:

- Annual Leave
- Casual Leave
- Sick Leave
- Emergency Leave
- Paid Leave
- Unpaid Leave
- Half-Day Leave
- Other Custom Leave

Allow owners to configure:

- Annual entitlement
- Accrual rules
- Carry-forward rules
- Approval requirements
- Required notice
- Supporting documents
- Leave eligibility

Employee leave request form:

- Leave type
- Start date
- End date
- Half-day option
- Reason
- Supporting document
- Suggested replacement employee

Display:

- Total entitlement
- Used leave
- Pending leave
- Remaining balance
- Upcoming leave
- Leave history

Provide manager approval and rejection options.

Prevent overlapping leave requests and duplicate
deductions.

Approved leave must synchronize with:

- Attendance
- Shift schedules
- Payroll
- Employee availability
- Workforce dashboard

Do not deduct salary for paid leave.

Do not hardcode jurisdiction-specific leave laws.

==================================================
15. ADVANCED PAYROLL MANAGEMENT
==================================================

Integrate with the existing Phase 03 Finance system.

Create a complete payroll processing workflow.

Support compensation types:

- Monthly salary
- Weekly wages
- Daily wages
- Hourly wages
- Per-shift payments
- Commission-based earnings
- Hybrid salary arrangements

SALARY COMPONENTS

- Basic salary
- Housing allowance
- Transport allowance
- Food allowance
- Mobile allowance
- Other allowances
- Overtime
- Performance bonus
- Commission
- Authorized tip distribution
- Additional earnings

DEDUCTIONS

- Approved unpaid leave
- Salary advance repayment
- Loan repayment
- Authorized adjustments
- Configured applicable taxes
- Other documented deductions

Make compensation policies configurable.

Do not introduce automatic financial penalties or
arbitrary salary deductions.

Calculate:

Gross Earnings =
Basic Pay + Eligible Allowances + Overtime
+ Bonuses + Commission + Other Eligible Earnings

Net Pay =
Gross Earnings - Authorized Deductions

Display payroll components individually.

Keep salary calculation rules transparent and auditable.

==================================================
16. AUTOMATIC SALARY CALCULATION
==================================================

Calculate payroll from:

- Employee salary configuration
- Effective-dated salary history
- Approved attendance
- Actual eligible working hours
- Approved overtime
- Paid leave
- Unpaid leave
- Approved bonuses
- Authorized deductions
- Salary advances
- Applicable configured payroll policies

Example deterministic payroll test:

Basic Salary: PKR 40,000
Food Allowance: PKR 3,000
Transport Allowance: PKR 2,000
Overtime: PKR 2,500
Bonus: PKR 1,500

Gross Earnings: PKR 49,000

Salary Advance Repayment: PKR 5,000
Approved Unpaid Leave Adjustment: PKR 2,000

Expected Net Salary: PKR 42,000

Use exact monetary calculations.

Support:

- Employees joining during a payroll period
- Employees leaving during a payroll period
- Changes in salary during the month
- Overnight shifts
- Partial attendance
- Multiple payment schedules
- Configurable proration methods

Do not assume every month has 30 working days.

Preserve historical finalized payroll calculations.

A future salary change must never silently modify
previously finalized payslips.

==================================================
17. PAYROLL PROCESSING WORKFLOW
==================================================

Create a professional payroll processing wizard.

STEP 1 — Select Payroll Period

- Month
- Year
- Department
- Employees
- Payroll frequency

STEP 2 — Attendance Review

- Present days
- Approved leaves
- Missing attendance
- Overtime
- Attendance conflicts

STEP 3 — Earnings Review

- Basic pay
- Allowances
- Overtime
- Bonuses
- Commission

STEP 4 — Deductions Review

- Advances
- Loan installments
- Approved deductions
- Unpaid leave

STEP 5 — Payroll Preview

Display every employee's gross earnings, deductions
and calculated net salary.

STEP 6 — Approval

Require appropriate payroll authorization.

STEP 7 — Payment Recording

Support:

- Cash
- Bank transfer
- JazzCash
- Easypaisa
- Other configured payment methods

STEP 8 — Generate Payslips

Generate individual salary slips.

Payroll statuses:

- Draft
- Calculated
- Pending Approval
- Approved
- Partially Paid
- Paid
- Reversed

Prevent duplicate payroll processing for the same
employee and overlapping payroll period.

Support authorized corrections through documented
adjustments and reversals.

Never automatically transfer real money.

==================================================
18. PROFESSIONAL SALARY SLIPS
==================================================

Generate professional downloadable PDF payslips.

Include:

- Restaurant logo
- Restaurant name
- Restaurant address
- Payslip number
- Employee name
- Employee ID
- Department
- Designation
- Salary period
- Joining date
- Attendance summary
- Working days
- Working hours
- Overtime
- Paid leaves
- Unpaid leaves
- Basic salary
- Allowances
- Bonuses
- Commission
- Deductions
- Gross earnings
- Net salary
- Amount paid
- Outstanding balance
- Payment date
- Payment reference
- Authorized signature area
- Employee acknowledgement area

Provide:

- Preview
- Download PDF
- Print
- Individual authorized email delivery
- Bulk payslip generation
- Secure employee portal access

Use professional document styling with proper alignment
and readable typography.

Never expose an employee's payslip to another employee.

Do not include unmasked banking or identity details.

==================================================
19. SALARY ADVANCES AND EMPLOYEE LOANS
==================================================

Create a dedicated Salary Advances and Loans module.

Allow employees to request:

- Salary advance
- Emergency advance
- Employee loan where enabled

Request information:

- Requested amount
- Reason
- Requested date
- Proposed repayment schedule

Management options:

- Approve
- Reject
- Modify approved amount
- Record disbursement
- Configure installment amount
- Record manual repayment
- Review remaining balance

Display:

- Original amount
- Amount disbursed
- Amount repaid
- Outstanding balance
- Next installment
- Remaining installments
- Complete repayment history

Integrate approved repayments into payroll.

Prevent duplicate deductions and repayments exceeding
the outstanding balance.

Maintain accurate financial records.

Do not count ordinary salary advance disbursement as
an additional salary expense.

==================================================
20. OVERTIME MANAGEMENT
==================================================

Create configurable overtime policies.

Support:

- Hourly overtime rate
- Fixed overtime amount
- Configurable rate multiplier
- Weekend overtime
- Holiday overtime
- Approved additional shifts

Display:

- Scheduled working hours
- Actual working hours
- Potential overtime
- Approved overtime
- Overtime amount

Require approval where configured.

Provide monthly overtime summaries.

Do not assume that additional attendance automatically
qualifies for paid overtime.

Keep payroll rules configurable according to the
restaurant's applicable requirements.

==================================================
21. STAFF TASK MANAGEMENT
==================================================

Create a complete task assignment system.

Allow authorized managers to assign tasks to:

- Individual employees
- Multiple employees
- Departments
- Kitchen stations
- Assigned shift teams

Task creation fields:

- Task title
- Description
- Priority
- Assigned employee
- Department
- Start date
- Due date
- Due time
- Attachments
- Checklist
- Recurrence
- Completion evidence

Task priorities:

- Low
- Normal
- High
- Urgent

Task statuses:

- Assigned
- Accepted
- In Progress
- Awaiting Review
- Completed
- Overdue
- Cancelled

Examples:

- Clean dining area.
- Prepare kitchen station.
- Check refrigerator temperature records.
- Verify incoming stock.
- Clean Table T-10.
- Complete closing checklist.
- Prepare delivery packaging.

Provide:

- List view
- Kanban board
- Calendar view
- My Tasks
- Department tasks
- Recurring tasks
- Completion history

Support optional photo evidence and manager review.

==================================================
22. RESTAURANT OPENING AND CLOSING CHECKLISTS
==================================================

Create reusable operational checklist templates.

OPENING CHECKLIST

- Open restaurant.
- Check dining tables.
- Prepare kitchen stations.
- Verify available inventory.
- Check cash drawer.
- Verify equipment readiness.
- Review reservations.
- Check cleaning completion.

CLOSING CHECKLIST

- Complete outstanding orders.
- Review unsettled bills.
- Reconcile cash drawer.
- Complete cleaning tasks.
- Record inventory wastage.
- Review remaining stock.
- Complete authorized equipment checks.
- Generate closing reports.

Allow owners to customize checklist items.

Assign responsible employees.

Record completion time, employee and notes.

Display pending and overdue checklist items.

Integrate with existing POS closing workflows without
creating duplicate closing records.

==================================================
23. INTERNAL STAFF CHAT
==================================================

Implement a real-time internal communication system.

Support:

- One-to-one messaging
- Department group chats
- Restaurant-wide announcements
- Shift-based groups
- Manager communication
- Authorized file sharing
- Image attachments
- Message replies
- Read receipts
- Unread message counts
- Typing indicators
- Message search
- Pinned messages
- Message editing
- Authorized deletion

Example channels:

- All Staff
- Management
- Kitchen Team
- Waiters
- Delivery Team
- Accounts
- Inventory Team

Use existing application authentication.

Ensure conversations and attachments remain isolated
within the correct restaurant and authorized membership.

Do not give ordinary managers unrestricted access to
private employee conversations.

Provide configurable retention and moderation policies.

Use the existing real-time infrastructure where suitable.

Avoid unnecessary polling.

==================================================
24. STAFF ANNOUNCEMENTS
==================================================

Create a dedicated Announcements module.

Allow authorized users to publish:

- General announcements
- Important instructions
- Schedule changes
- Restaurant meetings
- Holiday notices
- Policy updates
- Training notifications
- Emergency operational notices

Support:

- Announcement title
- Rich text description
- Attachments
- Target departments
- Selected employees
- Priority
- Publish date
- Expiry date
- Acknowledgement required

Display employee read and acknowledgement status.

Allow pinning important announcements.

Automatically hide expired announcements from active
views while preserving authorized history.

==================================================
25. EMPLOYEE PERFORMANCE MANAGEMENT
==================================================

Create role-specific performance dashboards using
existing operational data.

WAITER PERFORMANCE

- Assigned tables
- Orders handled
- Served orders
- Waiter call response time
- Customer feedback where attributable
- Completed tasks

KITCHEN PERFORMANCE

- Tickets completed
- Average preparation time
- Delayed tickets
- Completed dishes
- Station workload
- Recorded wastage where attributable

CASHIER PERFORMANCE

- Transactions processed
- Payment handling time
- Cash reconciliation
- Authorized refunds
- Shift completion

DELIVERY RIDER PERFORMANCE

- Assigned deliveries
- Completed deliveries
- Average delivery time
- Delayed deliveries
- Customer feedback

INVENTORY STAFF PERFORMANCE

- Purchase receipts processed
- Stock counts completed
- Recorded stock discrepancies
- Assigned tasks completed

GENERAL PERFORMANCE

- Attendance
- Punctuality
- Task completion
- Approved overtime
- Manager feedback
- Training completion

Provide period comparisons.

Normalize relevant metrics for actual hours worked,
assigned workload and role responsibilities.

Do not create misleading rankings across unrelated roles.

Do not automatically impose salary deductions, disciplinary
actions or employment decisions based on performance scores.

==================================================
26. EMPLOYEE DOCUMENT MANAGEMENT
==================================================

Upgrade the existing employee CV upload functionality.

Support document categories:

- CV / Resume
- Employment agreement
- Identity document where required
- Educational certificate
- Experience letter
- Training certificate
- Food handling certificate
- Medical certificate where appropriate
- Other employment documents

Supported formats:

- PDF
- PNG
- JPG
- JPEG
- WEBP
- DOCX where supported securely

Include:

- Drag and drop upload
- Upload progress
- Document preview
- Download
- Replace
- Authorized deletion
- Document issue date
- Expiry date
- Expiry reminders
- Document verification status
- Document history

Integrate with existing private storage infrastructure.

Protect sensitive files through server-side authorization
and restricted, expiring access where applicable.

Validate file content, type, size and permissions.

Never expose private employee documents through public
Cloudinary URLs.

==================================================
27. EMPLOYEE SELF-SERVICE PORTAL
==================================================

Create an employee self-service experience within the
existing role-based application layout.

Provide authorized employees access to:

- My Dashboard
- My Profile
- My Attendance
- My Schedule
- My Leaves
- My Salary
- My Payslips
- My Advances
- My Tasks
- My Performance
- My Documents
- Staff Chat
- Announcements
- Account Security

Employees should be able to:

- Clock in and out.
- Start and finish breaks.
- View upcoming shifts.
- Request leave.
- Request salary advances.
- Request attendance corrections.
- Request shift swaps.
- Download their own payslips.
- Complete assigned tasks.
- Update permitted profile information.
- Change password and PIN.
- Read announcements.
- Communicate with authorized colleagues.

Preserve the current staff login portal:

/staff/[restaurantSlug]

Maintain existing employee ID, PIN and password login.

Do not create another independent authentication system.

==================================================
28. HR LETTERS AND DOCUMENT GENERATION
==================================================

Provide professional editable document templates.

Include:

- Employment offer letter
- Appointment letter
- Salary certificate
- Experience certificate
- Employment verification letter
- Leave approval letter
- Salary increment letter
- Employee acknowledgement form
- Resignation acceptance letter
- Employee clearance form

Automatically populate authorized restaurant and
employee information.

Support:

- Restaurant branding
- Editable content
- PDF preview
- Download
- Print
- Authorized email delivery

Allow owners to customize templates.

Do not claim generated employment documents comply
with all legal requirements without appropriate review.

==================================================
29. EMPLOYEE ONBOARDING AND OFFBOARDING
==================================================

Create employee onboarding workflows.

- Employee account creation
- Profile completion
- Document submission
- Role assignment
- Salary configuration
- Shift assignment
- Login setup
- Training checklist
- Manager confirmation

Create offboarding workflows.

- Resignation or termination record
- Last working date
- Outstanding salary review
- Pending advance review
- Outstanding tasks
- Company property return
- Assigned table reassignment
- Shift reassignment
- Session revocation
- Login access removal
- Final settlement review
- Employee archive

Never silently delete historical employee information.

Preserve authorized business records and historical
transaction attribution.

==================================================
30. FINANCE AND ACCOUNTING INTEGRATION
==================================================

Integrate with Phase 03 Financial Management.

Reuse the existing accounting engine.

Correctly handle:

- Salary expenses
- Salaries payable
- Salary payments
- Employee advances
- Advance repayments
- Employee loans
- Bonuses
- Overtime
- Allowances
- Authorized deductions
- Tips distribution
- Outstanding employee balances

Prevent duplicate financial postings.

Example:

When payroll is approved and accrued:

Record the appropriate salary expense and payroll
liabilities.

When an accrued salary is paid:

Reduce the relevant liability and cash or bank balance.

Do not create a second salary expense.

Employee advance repayments must reduce the applicable
employee receivable.

Integrate with:

- Finance Dashboard
- Profit & Loss
- Balance Sheet
- Cash Flow
- Labour Cost Reports
- General Ledger
- Cash Drawer where applicable

Respect existing accounting recognition policies.

==================================================
31. POS AND INVENTORY INTEGRATION
==================================================

Integrate workforce information with existing operations.

POS:

- Cashier identity
- Cashier shift
- Transaction attribution
- Cash drawer responsibility
- Refund approvals
- Manager authorization

KITCHEN:

- Assigned stations
- Active chefs
- Ticket assignments
- Preparation performance

INVENTORY:

- Responsible employees
- Stocktaking assignments
- Purchase receiving
- Wastage recording
- Inventory adjustment approvals

SERVICE:

- Table assignments
- Waiter calls
- Table cleaning
- Guest service history

Preserve all existing business workflows.

==================================================
32. ROLE-BASED SECURITY AND PRIVACY
==================================================

Integrate with existing Team & Roles permissions.

Support:

- Owner
- HR Manager
- Restaurant Manager
- Accountant
- Cashier
- Waiter
- Chef
- Kitchen Staff
- Inventory Manager
- Receptionist
- Delivery Rider
- Cleaning Staff
- Marketing Manager
- Custom Roles

Provide granular permissions for:

- View employees
- Edit employees
- Manage departments
- View sensitive employee information
- Access employee documents
- Manage attendance
- Edit attendance
- Approve attendance corrections
- Manage duty schedules
- Approve leave
- View salary
- Process payroll
- Approve payroll
- Record salary payments
- Approve advances
- Assign tasks
- Review performance
- Publish announcements
- Export workforce reports

Employees must only access their own restricted
information unless explicitly authorized otherwise.

Enforce permissions on:

- Frontend navigation
- Server actions
- API endpoints
- Database queries
- File downloads
- Real-time subscriptions
- Notifications
- Reports
- Search
- AI Assistant

Maintain strict restaurant isolation.

Prevent unauthorized salary disclosure.

==================================================
33. WORKFORCE NOTIFICATIONS
==================================================

Integrate with existing notification infrastructure.

Support:

- In-app notifications
- Email notifications
- WhatsApp notifications where configured and authorized

Notification scenarios:

- New employee account
- Secure setup invitation
- Shift assignment
- Shift reminder
- Schedule change
- Late arrival
- Missing clock-out
- Leave request
- Leave approval or rejection
- Attendance correction
- Overtime approval
- Salary processed
- Payslip available
- Advance approval
- New task
- Overdue task
- New staff message
- Important announcement
- Document expiry
- Upcoming birthday
- Work anniversary

Prevent duplicate notifications.

Respect recipient preferences and permissions.

Do not expose salaries, passwords or PINs in notification
previews.

Use secure authenticated links for sensitive documents.

==================================================
34. REAL-TIME SYNCHRONIZATION
==================================================

Integrate with the existing real-time system.

Automatically synchronize:

- Attendance
- Clock-in and clock-out
- Break status
- Live employees
- Header shift timer
- Employee assignments
- Schedule changes
- Leave approvals
- Payroll status
- Tasks
- Messages
- Announcements
- Notifications

Target sub-second synchronization under normal
conditions.

Test using independent authenticated browser sessions.

Measure actual synchronization latency.

Ensure updates do not unnecessarily reset forms, scroll
positions or unsaved work.

Provide manual Refresh buttons where appropriate.

==================================================
35. WORKFORCE REPORTS
==================================================

Create a comprehensive reporting center.

Include:

- Employee directory
- Daily attendance
- Monthly attendance
- Late arrival report
- Absence report
- Overtime report
- Leave balance report
- Shift coverage report
- Employee working hours
- Department staffing report
- Monthly payroll report
- Salary payment report
- Outstanding salary report
- Salary advance report
- Labour cost report
- Employee performance report
- Task completion report
- Document expiry report

Support:

- Date ranges
- Employee filters
- Department filters
- Role filters
- Search
- Sorting
- Pagination
- PDF export
- CSV export
- Excel export
- Printing

Apply existing restaurant branding.

Restrict sensitive exports according to permissions.

==================================================
36. WORKFORCE SETTINGS
==================================================

Create configurable workforce settings.

ATTENDANCE

- Working days
- Standard working hours
- Grace period
- Break policies
- Late arrival rules
- Half-day rules
- Missing clock-out handling

SHIFTS

- Default shift templates
- Minimum staffing requirements
- Schedule publishing preferences
- Shift swap policies

LEAVES

- Leave types
- Leave entitlement
- Carry forward
- Approval requirements

PAYROLL

- Payroll frequency
- Salary payment date
- Currency
- Salary proration
- Overtime rules
- Allowances
- Authorized deductions
- Approval thresholds
- Payslip preferences

COMMUNICATION

- Notification preferences
- Chat permissions
- Announcement permissions
- Message retention

DOCUMENTS

- Allowed file types
- Maximum file size
- Expiry reminders
- Access permissions

Use configurable business policies.

Do not hardcode country-specific legal rules, tax rates
or mandatory employment deductions.

==================================================
37. COMPLETE DEMO WORKSPACE INTEGRATION
==================================================

Extend the existing Phase 02.5 Demo Workspace system.

All new Phase 05 features must include realistic,
interconnected demo data.

For the medium restaurant demo preset, generate:

- Approximately 30 employees
- Multiple departments
- Different employment types
- Multiple employee roles
- Employee profile pictures
- Fictional CV documents
- Employee assignments
- 90 days of attendance history
- Morning, evening and night shifts
- Upcoming published schedules
- Late arrivals
- Absences
- Paid leaves
- Unpaid leaves
- Pending leave requests
- Salary structures
- Three months of payroll history
- Paid and unpaid salaries
- Salary advances
- Overtime records
- Bonuses
- Cashier assignments
- Staff tasks
- Department conversations
- Internal announcements
- Performance history
- Expiring documents
- Employee onboarding records

Generate corresponding financial transactions using
the existing accounting engine.

Do not generate disconnected financial records.

Add one-click testing scenarios:

- Employee Clock In
- Employee Clock Out
- Employee Break
- Late Employee
- Missing Clock Out
- Overnight Shift
- Understaffed Kitchen
- Shift Swap Request
- Multiple Employees Absent
- Sick Leave Request
- Approved Paid Leave
- Salary Advance Request
- Overtime Approval
- Monthly Payroll Processing
- Partial Salary Payment
- Salary Calculation Conflict
- Employee Resignation
- Employee Document Expiry
- Urgent Staff Task
- Staff Announcement
- Restaurant Rush Hour

Extend the existing live simulator.

Simulate employee arrivals, breaks, shift changes,
tasks and operational activity.

Demo mode must never send real emails, WhatsApp
messages or initiate financial transactions.

Use fictional employee information.

Ensure demo reset and regeneration cover all new
workforce records.

==================================================
38. BACKUP, RESTORE AND OWNER MIGRATION
==================================================

Integrate every new Phase 05 model with the existing
backup and restore system.

Include:

- Employee business profiles
- Departments
- Assignments
- Attendance
- Shift history
- Duty schedules
- Leave records
- Salary history
- Payroll records
- Salary advances
- Employee loans
- Tasks
- Authorized workforce documents
- Performance records
- Announcements
- Applicable communication history
- Workforce settings
- Audit history

Support applicable existing backup modes:

- Complete encrypted backup
- ZIP backup including authorized documents
- JSON backup
- Selective restore
- Merge restore
- Complete restore
- Authorized owner migration

Preserve database relationships and historical financial
record references.

Prevent duplicate payroll payments and accounting entries
during restoration.

During cross-owner migration:

- Preserve legitimate restaurant business records.
- Preserve destination account ownership.
- Do not transfer previous owner credentials.
- Do not restore active authentication sessions.
- Do not automatically reactivate previous employees.
- Require review before enabling restored employee access.
- Require appropriate authorization before transferring
  sensitive employee documents and private communications.
- Require verification of payroll payment destinations.

Never include raw passwords, PINs, authentication tokens
or environment secrets in downloadable backups.

==================================================
39. ANIMATIONS AND RESPONSIVE DESIGN
==================================================

Preserve and extend the existing TableOS animation system.

Include:

- Sidebar entrance animations
- Correct page loader icons
- Animated KPI counting
- Smooth employee card entrances
- Button hover and press feedback
- Shift calendar transitions
- Modal transitions
- Attendance success animation
- Task completion animation
- Chat message transitions
- Loading skeletons
- Progress indicators

Avoid replaying entrance animations during live updates.

Respect reduced-motion preferences.

Test desktop, tablet and mobile layouts.

Ensure:

- Tables remain readable.
- Calendars are usable on mobile.
- Employee forms do not overflow.
- Payroll amounts remain visible.
- Chat layouts fit smaller screens.
- Footer links remain accessible.
- Floating AI Assistant never covers important controls.

==================================================
40. DATABASE SAFETY — CRITICAL
==================================================

My project uses:

- Next.js App Router
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- Existing authentication system
- Cloudinary
- Vercel

Previous development phases experienced missing
database tables after new features were implemented.

Prevent this problem from happening again.

Before making database changes:

1. Inspect the existing Prisma schema.
2. Inspect existing database relationships.
3. Verify the current schema management strategy.
4. Compare required models against the database.
5. Prepare non-destructive database changes.
6. Provide an SQL preview.
7. Prepare rollback instructions.
8. Verify all new tables in an isolated test database.
9. Regenerate Prisma Client.
10. Verify Backup and Restore API compatibility.

Never:

- Reset the production database.
- Delete existing employees.
- Remove existing business records.
- Drop unrelated tables.
- Execute destructive schema synchronization.
- Use prisma db push --accept-data-loss.
- Import Prisma into browser components.
- Expose database credentials.
- Display raw Prisma errors to users.

Do not apply production database modifications without
explicit permission.

==================================================
41. AUTOMATED TESTING
==================================================

Write meaningful automated tests covering:

- Employee creation
- Duplicate employee IDs
- Role assignments
- Employee login
- Credential confirmation
- Clock-in and clock-out
- Duplicate clock-in prevention
- Overnight shifts
- Break calculations
- Late arrivals
- Attendance corrections
- Schedule conflicts
- Leave entitlement
- Leave approvals
- Paid leave
- Unpaid leave
- Overtime
- Salary calculation
- Salary proration
- Salary changes
- Payroll approval
- Partial salary payments
- Salary advances
- Loan repayments
- Duplicate payroll prevention
- Financial postings
- Payslip privacy
- Task assignments
- Chat membership permissions
- Employee document protection
- Restaurant isolation
- Demo generation
- Backup and restore

Use deterministic test fixtures with known expected
results.

Verify financial calculations exactly.

==================================================
42. PRACTICAL END-TO-END BROWSER TESTING
==================================================

Use an isolated demo workspace.

Practically test the following workflow:

1. Sign in as restaurant owner.
2. Create a new employee.
3. Upload a sample fictional CV.
4. Assign a waiter role.
5. Configure salary.
6. Assign a dining zone.
7. Assign a working shift.
8. Publish the schedule.
9. Sign in through the employee portal.
10. Clock in.
11. Start and finish a break.
12. Receive an assigned task.
13. Complete the task.
14. Submit a leave request.
15. Approve the request from another session.
16. Record approved overtime.
17. Submit a salary advance request.
18. Approve and record the advance.
19. Complete the attendance period.
20. Generate monthly payroll.
21. Verify all salary calculations.
22. Approve payroll.
23. Record the simulated salary payment.
24. Generate a PDF payslip.
25. Verify financial accounting records.
26. Verify employee self-service access.
27. Verify permissions for another employee.
28. Test backup and restore.
29. Verify historical records after restoration.

Test with multiple independent authenticated sessions.

Run applicable project commands:

pnpm exec prisma validate
pnpm exec prisma generate
pnpm exec tsc --noEmit
pnpm lint
pnpm build

Run unit, integration and browser tests.

Fix discovered errors and rerun affected tests.

Verify browser console errors, runtime exceptions,
hydration issues and failed network requests.

==================================================
43. IMPLEMENTATION TRACKING
==================================================

Create or update:

- DEVELOPMENT_ROADMAP.md
- PHASE_05_PROGRESS.md
- WORKFORCE_ARCHITECTURE.md
- PAYROLL_CALCULATIONS.md
- WORKFORCE_PERMISSIONS.md
- WORKFORCE_TESTING_GUIDE.md

Implement in the following internal stages:

05.1
Existing system audit and database architecture.

05.2
Employee management and advanced employee profiles.

05.3
Attendance and live employee monitoring.

05.4
Duty schedules and shift planning.

05.5
Leave management and employee availability.

05.6
Payroll, salaries, advances and financial integration.

05.7
Tasks and operational checklists.

05.8
Internal chat and announcements.

05.9
Performance, documents and HR letters.

05.10
Employee self-service portal.

05.11
Permissions and workforce reports.

05.12
Demo data, simulation and backup integration.

05.13
Complete testing and optimization.

Track every requirement using:

- Pending
- In Progress
- Implemented
- Tested
- Verified
- Blocked

Continue through all internal stages without requesting
routine confirmation between them.

Update progress documentation after completing each stage.

If one external dependency is unavailable, document the
blocker and continue independent implementation work.

==================================================
44. FINAL IMPLEMENTATION REPORT
==================================================

Provide a comprehensive final report containing:

1. Features implemented.
2. Existing functionality upgraded.
3. Files created and modified.
4. Database schema changes.
5. Required database synchronization steps.
6. Attendance calculation rules.
7. Payroll calculation formulas.
8. Finance integration.
9. POS integration.
10. Inventory integration.
11. Role-based permissions.
12. Employee portal instructions.
13. Demo Workspace integration.
14. Backup and restore integration.
15. Real-time synchronization measurements.
16. Automated test results.
17. Browser testing results.
18. Remaining limitations.
19. Incomplete functionality.
20. Required environment configuration.
21. Step-by-step owner usage guide.
22. Step-by-step employee usage guide.

Include a complete requirement coverage checklist.

Clearly identify all untested and blocked functionality.

Document the architecture thoroughly because another
independent developer will audit this implementation
afterwards.

==================================================
FINAL INSTRUCTIONS
==================================================

Implement the complete Phase 05 Workforce Management
System.

Preserve my existing application design, original
branding, existing employee accounts and previous
development phases.

Do not rebuild working features unnecessarily.

Do not create duplicate authentication, payroll,
attendance or accounting systems.

Do not create placeholder-only pages.

Do not hardcode dashboard statistics.

Every feature must use actual persisted business data
or clearly isolated demo data.

Do not stop after producing a plan.

Implement the frontend, backend, database integration,
business logic and testing.

Do not disable existing functionality to make tests pass.

Do not claim legal compliance or payroll accuracy without
appropriate verification.

Do not commit, push, switch branches or deploy without
my explicit permission.

Complete Phase 05 only.

Do not automatically begin Phase 06.

Wait for my review after implementation.