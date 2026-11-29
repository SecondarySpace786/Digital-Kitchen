Update the existing Smart Restaurant OS authentication system.

I want to temporarily skip the complete registration and traditional authentication system. Replace it with a simple, clean and professional PIN-based login system.

### 1. Remove Traditional Authentication (Temporarily)
- Disable restaurant registration.
- Disable email and password login.
- Remove registration requirements from the user flow.
- Do not require email verification, OTP, or password reset.
- Do not delete existing authentication code, database models, or business data. Keep them available for future restoration.

### 2. Implement Simple PIN Login
Create a dedicated PIN login screen.

Requirements:
- Display a professional PIN entry interface.
- Allow users to enter a 4-digit or 6-digit PIN.
- Provide a numeric keypad (0–9).
- Show entered digits as dots instead of visible numbers.
- Include backspace and clear functionality.
- Add a Login button.
- Display a friendly error for an incorrect PIN.
- Allow login using a configurable development PIN.

For initial development, use:
PIN: 1234

Keep the PIN configurable through environment variables rather than hardcoding it throughout the application.

### 3. Session Management
- After successful PIN verification, create a secure authenticated session.
- Keep the user logged in when navigating between pages.
- Refreshing the browser should not log the user out.
- Protect dashboard and internal application routes.
- Redirect unauthenticated users to the PIN login screen.
- Add a Logout option.

### 4. UI / UX Design
Design the PIN login page to match the existing Smart Restaurant OS visual identity.

Requirements:
- Premium restaurant management software aesthetic.
- Clean, modern and minimal interface.
- Beautiful PIN input indicators.
- Elegant numeric keypad.
- Smooth transitions and subtle animations.
- Fully responsive for desktop, tablet and mobile.
- Maintain the existing application's design language.

### 5. Database and Backend
Important:
- Do not make PostgreSQL a requirement for PIN login.
- The temporary PIN authentication must work without requiring restaurant registration.
- Avoid unnecessary database queries during login.
- Do not break existing Prisma models or services.
- Do not introduce fake database records.

### 6. Future Compatibility
This is a temporary authentication mode for development.

Keep the architecture modular so that traditional authentication, restaurant registration, owner accounts, staff accounts and role-based permissions can be restored later without rebuilding the application.

### 7. Important Instructions
- First inspect the existing project structure and authentication implementation.
- Identify all middleware, proxy, session and protected route dependencies.
- Implement the changes throughout the application, not just the login UI.
- Fix all TypeScript and build errors.
- Ensure the dashboard and existing restaurant management features continue working.
- Do not redesign unrelated pages or remove existing functionality.

### Expected Result
When I open the application, I should see a PIN login screen. Entering 1234 should authenticate me and take me directly to the existing dashboard.

The application should work without requiring restaurant registration or a running PostgreSQL database for this temporary PIN login flow.