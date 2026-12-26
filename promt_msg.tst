Implement Complete Role-Based Login & Staff Authentication System
I want to extend my existing Digital Restaurant (TableOS) multi-role management system by implementing a complete role-based authentication and automatic role detection system.

The application should have a unified login experience for restaurant owners and employees, with automatic redirection to their authorized dashboards after successful authentication.
1. Existing Project Inspection
Before implementing anything:
- Inspect the existing NextAuth authentication configuration.
- Review the Prisma database schema.
- Review the existing Team & Roles module.
- Inspect existing staff accounts, permissions and assignments.
- Review existing role-specific dashboards.
- Reuse the existing authentication infrastructure wherever possible.
- Preserve all existing owner accounts and restaurant business records.
Do not create a duplicate authentication system.
2. Unified Login Page
Enhance the existing /login page by introducing two login options using a professional segmented tab layout.

Owner Login | Staff Login

Preserve the existing login page branding, typography, colors, background, animations and overall design.

Switching between login options should be smooth and responsive.
3. Owner Login
Preserve the existing owner authentication functionality.

Include:
- Email Address
- Password
- Show/Hide Password
- Remember Me, where supported
- Forgot Password
- Sign In
- Existing owner registration functionality
After successful authentication, redirect the owner to the existing complete Overview dashboard.

The owner must have complete control over their own restaurant workspace.
4. Staff Login
Create a dedicated staff login form within the existing login page.

Include:
- Restaurant Code
- Employee ID
- Individual Staff PIN or Password
- Show/Hide PIN or Password
- Sign In
Example:
Field	Example
Restaurant Code	DR-1001
Employee ID	EMP-001
PIN	••••••
The system must automatically identify:
- Restaurant workspace
- Employee account
- Assigned role
- Effective permissions
- Assigned tables
- Assigned zones
- Assigned kitchen stations
- Authorized landing page
Employees must never manually select their own role during login.

Roles and permissions must always be retrieved and verified server-side.
5. Automatic Role-Based Redirection
After successful authentication, automatically redirect each employee to the appropriate authorized workspace.
Role	Suggested Dashboard
Owner	/dashboard
Manager	/dashboard/manager
Kitchen Staff	/dashboard/kitchen
Waiter	/dashboard/waiter
Cashier	/dashboard/cashier
Delivery Rider	/dashboard/rider
Receptionist	/dashboard/reception
Cleaning Staff	/dashboard/cleaning
Custom Role	Configured authorized dashboard
Reuse existing routes where applicable.

After redirection, dynamically load only the authorized sidebar links, header controls, statistics, actions and notifications.
6. Upgrade Employee Creation
Enhance the existing Team & Roles → Add Employee functionality.

Create a professional employee creation workflow.
Step 1 — Personal Information
- Full Name
- Profile Picture
- Email Address
- Phone Number
- Employee ID
- Joining Date
Automatically generate a unique employee ID within the restaurant.
Step 2 — Role and Permissions
- Select Role
- View Default Permissions
- Customize Permissions
- Select Data Visibility Scope
- Configure Authorized Landing Page
Step 3 — Assignments
Dynamically display relevant assignment fields according to the selected role.
Role	Assignment
Waiter	Tables and dining zones
Chef	Kitchen stations
Rider	Delivery responsibilities
Cashier	Billing responsibilities
Cleaning Staff	Tables and zones
Manager	Authorized operational areas
Step 4 — Login Credentials
Allow the owner to configure:
- Employee ID
- Individual six-digit staff PIN
- Secure PIN generation
- Password-based login
- Account activation status
- Temporary credentials
- Require credential change on first login
Provide a secure one-time credential setup or invitation workflow.

Never display an employee's existing stored PIN or password.
Step 5 — Review and Confirm
Display a summary of employee information, role, assignments and permissions before creating the account.
7. Restaurant-Specific Staff Login URL
Automatically generate a dedicated staff login link for each restaurant.

Example:
/staff/digital-restaurant

Use the actual restaurant slug dynamically.

When accessing this link:
- Automatically identify the restaurant.
- Display its actual name and logo.
- Automatically populate the restaurant context.
- Require Employee ID and authorized login credentials.
- Remove the need to manually enter the restaurant code.
8. Staff Login QR Code
Add a dedicated Staff Login QR Code section inside Team & Roles.

Include:
- Restaurant Code
- Staff Login URL
- Copy Link
- Generate QR Code
- Download QR Code
- Print QR Code
The QR code should open the restaurant-specific staff login page.

Staff QR codes must remain separate from customer ordering QR codes.

Never embed passwords, PINs, authentication tokens or private credentials inside QR codes.
9. Quick PIN Login
Implement an optional quick-login experience for authorized restaurant devices, such as kitchen displays and cashier terminals.

Include:
- Employee ID
- Numeric PIN keypad
- Six-digit PIN input
- Clear and backspace controls
- Show/Hide PIN
- Login button
- Switch Account
Support physical keyboards and touchscreen devices.

Allow restaurant owners to enable or disable PIN login.

Restrict PIN-only quick login to appropriately authorized devices. Require stronger authentication for sensitive administrative access.
10. Attendance Integration
Integrate authentication with the existing staff attendance system.

After login, display:
- Employee name
- Assigned role
- Current shift status
- Clock In
- Clock Out
- Start Break
- End Break
- Current shift duration
Preserve the existing live green On Shift indicator in the header.

Login and attendance must remain separate actions.

Employees should not automatically clock in simply because they logged in unless the owner explicitly enables that policy.
11. Staff Account Management
Allow owners to:
- Activate employees.
- Deactivate employees.
- Reset PINs securely.
- Reset passwords securely.
- Change assigned roles.
- Update employee permissions.
- Change assignments.
- View last login.
- View active sessions.
- Revoke employee sessions.
- Force credential changes.
- Send account invitations.
When an employee is deactivated, revoke their access promptly while preserving historical records.
12. Authentication Security
Implement:
- Secure password and PIN hashing.
- Login attempt rate limiting.
- Temporary lockouts after repeated failed attempts.
- Secure session management.
- Server-side authorization.
- Restaurant-specific account isolation.
- Individual employee identities.
- Secure credential recovery.
- Appropriate authentication audit logs.
Do not allow public staff registration.

Only authorized restaurant owners or explicitly permitted managers can create employee accounts.

Never use one shared development PIN as the production credential for all employees.
13. Dynamic Role-Based Access
Apply permissions consistently across:
- Pages
- Sidebar navigation
- Header shortcuts
- Global search
- API routes
- Server Actions
- Database queries
- Notifications
- Real-time events
- AI Assistant
- Reports
- Backup and restore
Restricted users must never receive unauthorized data, even when manually entering a restricted URL.
14. Mandatory Design Consistency
This is an essential requirement.

All employee dashboards and authentication screens must follow my existing Digital Restaurant design system.

Preserve:
- Existing TableOS branding
- Original logo
- Typography
- Orange accent colors
- Existing header design
- Existing sidebar styling
- Page layout and spacing
- Card designs
- Input fields
- Button styling
- Modal designs
- Light and dark themes
- Responsive behaviour
Different roles should receive different authorized content and functionality while maintaining the same visual identity and layout conventions.

Do not create unrelated designs for individual staff dashboards.
15. Testing and Verification
Test:
- Existing owner login
- Staff login
- Individual PIN login
- Password login
- Restaurant-specific login links
- Staff QR codes
- Automatic role detection
- Role-based redirection
- Invalid credentials
- Deactivated employee accounts
- Permission updates
- Session revocation
- Attendance integration
- Multiple restaurant isolation
- Mobile responsiveness
Run:
pnpm exec prisma validate
pnpm exec tsc --noEmit
pnpm lint
pnpm build

Preserve existing production records. Prepare non-destructive database migrations where required.

Complete the implementation and provide a detailed report of changes, testing results and remaining configuration requirements.