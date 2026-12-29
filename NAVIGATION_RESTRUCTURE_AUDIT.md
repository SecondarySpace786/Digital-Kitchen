# NAVIGATION_RESTRUCTURE_AUDIT.md

## Compact Sidebar Navigation Hierarchy

- **Top Branding (Preserved):** Original TableOS logo, `Restaurant OS`, single collapse/expand button at top, Restaurant Workspace Card with live green connection indicator.
- **Sidebar Search:** `Search menu... Ctrl K` button directly opens the existing global command palette.
- **Quick Access (Always Visible):**
  1. Overview (`/dashboard`)
  2. Point of Sale (`/dashboard/pos`)
  3. Orders (`/dashboard/orders`)
- **Favourites (Conditional, max 5):** Persisted in `localStorage` (`tableos_pinned_nav_hrefs`), hidden when empty.
- **8 Collapsible Module Groups (Exact Order):**
  1. **Service & Operations:** Live Floor Map, Kitchen Display, Delivery, Payments, Bookings & Waitlist
  2. **Menu & Restaurant:** Menu & Combos, Tables & QR
  3. **Customers & CRM:** Customers, Guest Reviews
  4. **Inventory & Suppliers:** Inventory Overview, Ingredients, Recipes & Costing, Stock Management, Suppliers & Purchases, Waste & Expiry
  5. **Finance & Accounting:** Financial Overview, Expenses, Cash & Banking, Money Owed
  6. **Team & Workforce:** Workforce Overview, Team & Roles, Attendance & Shifts, Payroll, Leave Management, Tasks & Announcements, HR Documents
  7. **Marketing:** Marketing Studio, Campaigns, Brand Kit
  8. **Reports & Analytics:** Profit & Loss, Inventory Reports
- **Bottom Utilities (Compact):** Settings (`/dashboard/settings`), Help & Support (`/dashboard/faq`), Open online store (`/delivery/[slug]`).

## Zero Broken Routes
All secondary routes (`categories`, `purchases`, `adjustments`, `expiry`, `stocktaking`, `inventory/settings`, `finance/settings`, `workforce/schedule`, `workforce/announcements`, `marketing/designs`, `marketing/templates`, `marketing/usage`, `marketing/settings`, `security`, `about`) remain registered in `RESTAURANT_NAV_ITEMS` with `secondary: true` so every bookmark, breadcrumb, page loader, and global search result keeps working seamlessly.
