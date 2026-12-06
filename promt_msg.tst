# TableOS — Complete Dynamic Multi-Theme System

Implement a complete, application-wide dynamic multi-theme system across the entire TableOS application.

## 1. Core Requirements

Create a centralized theme management system that controls the appearance of the entire application.

The theme must apply consistently to:
- Main Dashboard
- Menu Management
- Food Categories and Items
- Combos and Deals
- Orders Management
- Kitchen Display System (KDS)
- Tables Management
- QR Code Management
- Payments and Transactions
- Reports and Analytics
- Inventory (if available)
- Workspace Settings
- Modals, Dialogs, Drawers and Dropdowns
- Navigation Sidebar and Header
- Forms, Inputs, Buttons, Badges and Notifications

**IMPORTANT:** Do not redesign the existing application. Preserve the current TableOS layout, components, spacing, typography, functionality and overall design identity. Only introduce the theme system and necessary theme-aware styling improvements.

## 2. Six Premium Color Themes

Create these six carefully balanced themes.

### Theme 1 — Current Default
- Preserve the exact existing TableOS color scheme.
- This must remain the default theme for all existing users.
- Do not introduce unexpected visual changes.

### Theme 2 — Warm Ivory & Espresso
- Background: Soft warm ivory / cream
- Cards: Crisp white
- Primary: Deep espresso brown
- Accent: Warm amber
- Secondary: Soft champagne
- Text: Rich dark brown
- Borders: Subtle warm beige

### Theme 3 — Alabaster & Midnight Slate
- Background: Cool clean light gray
- Cards: Pure white
- Primary: Midnight slate
- Accent: Emerald mint
- Secondary: Soft mint green
- Text: Deep charcoal
- Borders: Cool light gray

### Theme 4 — Warm Linen & Terracotta
- Background: Soft warm linen
- Cards: Warm cream
- Primary: Charcoal
- Accent: Muted terracotta
- Secondary: Soft dusty peach
- Text: Dark warm charcoal
- Borders: Light sand

### Theme 5 — Sage Mist & Forest Olive
- Background: Muted sage off-white
- Cards: Clean white
- Primary: Deep forest green
- Accent: Warm brass / olive
- Secondary: Soft sage
- Text: Dark forest charcoal
- Borders: Muted sage gray

### Theme 6 — Soft Pearl & Royal Indigo
- Background: Clean soft pearl
- Cards: Pure white
- Primary: Deep navy / royal indigo
- Accent: Soft indigo and teal
- Secondary: Pale lavender / teal tint
- Text: Deep navy charcoal
- Borders: Soft cool gray

Use professional, muted shades rather than overly saturated colors. Ensure excellent contrast and readability.

## 3. Workspace Settings — Theme Selector

Add a dedicated section inside Workspace Settings:

**Section Title:** Appearance & Themes

**Description:** Customize the look and feel of your TableOS workspace.

Display all six themes in a beautiful visual selector.

Each theme option should include:
- Theme name
- Short color combination description
- Background color swatch
- Surface/card color swatch
- Primary color swatch
- Accent color swatch
- Small visual preview of the combination
- Selected state indicator
- Checkmark on the currently active theme

Design the selector using clean premium cards with properly aligned color swatches.

The currently selected theme should have a clearly visible active border or selection indicator.

### Theme Switching
- One-click theme switching.
- No Save button should be required.
- Apply the selected theme immediately.
- Update the entire application without refreshing the page.
- Add a subtle, smooth transition when switching themes.
- Prevent flashing or temporary incorrect colors during navigation.

## 4. Centralized Theme Architecture

Do not hardcode theme colors separately inside individual pages.

Build a centralized theme configuration and CSS variable system.

Suggested structure:

/config/themes.ts
/context/ThemeContext.tsx
/styles/themes.css

Adapt these paths to the existing project architecture rather than creating duplicate systems.

Define semantic CSS variables such as:

--background
--surface
--surface-secondary
--surface-elevated
--primary
--primary-hover
--primary-foreground
--accent
--accent-soft
--secondary
--text-primary
--text-secondary
--text-muted
--border
--border-strong
--input-background
--input-border
--success
--warning
--danger
--info
--badge-background
--shadow
--chart-primary
--chart-secondary
--chart-tertiary

Every theme must provide a complete set of tokens.

Use CSS variables throughout the application so components automatically adapt to the active theme.

## 5. Persistence

Implement reliable theme persistence.

Requirements:
- Save the selected theme in localStorage.
- Restore the selected theme on application startup.
- Maintain the theme across navigation and page reloads.
- Ensure the default theme is used when no saved preference exists.
- Do not overwrite an existing user's theme preference.
- If TableOS already has workspace-level settings or user preferences, integrate with the existing architecture where appropriate.

Avoid hydration mismatches between server and client rendering.

## 6. Application-Wide Styling

Audit the entire application and replace hardcoded theme-dependent colors with centralized CSS variables.

Pay special attention to:

**Dashboard**
- Main background
- Statistics cards
- Revenue and sales sections
- Charts
- Quick action cards

**Menu & Combos**
- Menu cards
- Category navigation
- Food item cards
- Pricing labels
- Availability indicators

**Orders**
- Order cards
- Status badges
- Filters
- Action buttons
- Order details

**Kitchen Display**
- Kitchen background
- Order tickets
- Priority indicators
- Preparation status
- Timer indicators

**Tables & QR**
- Table cards
- Available / occupied / reserved states
- QR management interface
- Table status indicators

**Payments**
- Payment cards
- Transaction history
- Financial summaries
- Payment status badges

**Shared Components**
- Sidebar
- Header
- Dropdowns
- Modals
- Tooltips
- Toast notifications
- Tables
- Inputs
- Select menus
- Buttons
- Pagination

Do not change the meaning of semantic status colors. For example, success should remain recognizable as green and danger as red across all themes.

## 7. Charts & Data Visualization

Make charts theme-aware.

Update:
- Chart backgrounds
- Grid lines
- Axis labels
- Legends
- Tooltip backgrounds
- Bar and line colors
- Donut chart colors

Use theme tokens to maintain consistent chart styling.

Charts must remain readable in every theme.

## 8. Design Quality

The theme selector should feel like a premium SaaS application.

Design direction:
- Minimal and elegant
- Balanced spacing
- Subtle borders
- Clean color previews
- Smooth hover effects
- Consistent rounded corners
- Professional typography
- No unnecessary gradients
- No excessive shadows
- No distracting animations

The theme selector must feel like a natural part of the existing Workspace Settings page.

## 9. Implementation Rules

Before making changes:

1. Inspect the existing project structure.
2. Identify the current color palette.
3. Inspect existing settings and context providers.
4. Identify shared components and existing CSS variables.
5. Understand how the dashboard and other modules currently handle styling.

Then implement the theme system using the existing architecture.

Do not:
- Rebuild the application.
- Change existing business logic.
- Remove existing functionality.
- Modify database models unnecessarily.
- Create duplicate context providers.
- Break existing responsive layouts.
- Change the default theme's appearance.
- Introduce unnecessary dependencies.

## 10. Testing & Final Verification

After implementation, verify:

- All six themes appear in Workspace Settings.
- Selecting a theme updates every module immediately.
- The selected theme survives page refreshes.
- Navigation does not reset the theme.
- Existing users retain the original default appearance unless they choose another theme.
- Modals, dropdowns and overlays follow the active theme.
- Charts and status badges remain readable.
- Mobile and desktop layouts remain functional.
- No hydration errors or console errors are introduced.

**FINAL GOAL:**

Transform TableOS into a professional multi-theme restaurant management platform where users can personalize their entire workspace with six beautiful color combinations.

The experience should feel native, consistent and polished. Changing one theme should update the entire TableOS application instantly without requiring individual page customization.

# TableOS — Dedicated Delivery Management Module

Implement a complete Delivery Management module in the existing TableOS restaurant management application.

IMPORTANT: This must be a fully functional module, not just a static dashboard UI.

## 1. Navigation

Add a new dedicated "Delivery" item to the main sidebar.

Use an appropriate delivery/truck icon.

Create a separate Delivery Management page with its own navigation tabs or sections:

- Overview
- Deliveries
- Riders
- Performance
- Delivery Settings

Follow the existing TableOS design system, layout and active theme.

## 2. Delivery Overview

Create a professional dashboard with:

- Total Deliveries
- Active Deliveries
- Pending Deliveries
- Completed Deliveries
- Cancelled Deliveries
- Total Delivery Revenue
- Total Delivery Fees
- Average Delivery Time

Include delivery analytics with daily, weekly and monthly filters.

## 3. Deliveries Management

Display all delivery orders in a searchable and filterable table.

Each record should include:

- Delivery ID
- Original Order ID
- Customer Name
- Customer Phone
- Delivery Address
- Assigned Rider
- Order Amount
- Delivery Fee
- Payment Method
- Payment Status
- Delivery Status
- Order Date and Time
- Estimated Delivery Time
- Actual Delivery Time

Add filters for:
- All
- Pending
- Preparing
- Ready for Pickup
- Assigned
- Picked Up
- On the Way
- Delivered
- Cancelled
- Failed

Allow users to open delivery details, assign riders, update statuses and view delivery history.

## 4. Rider Management

Create a complete rider management system.

Allow restaurant staff to:

- Add riders
- Edit rider information
- View rider profiles
- Activate / deactivate riders
- Assign deliveries
- View individual delivery history
- View rider performance

Rider information:

- Rider ID
- Full Name
- Phone Number
- Profile Photo
- Vehicle Type
- Vehicle Registration (optional)
- Status
- Joined Date

Rider availability:
- Available
- Busy
- Offline

## 5. Delivery Workflow

Integrate deliveries with the existing Orders module.

When an order is marked as a delivery order, it should automatically appear in Delivery Management.

Workflow:

1. Customer places a delivery order.
2. Order appears in the delivery queue.
3. Restaurant prepares the order.
4. Staff assigns an available rider.
5. Rider picks up the order.
6. Delivery status changes to On the Way.
7. Rider completes the delivery.
8. Delivery is marked as Delivered.
9. Delivery record is saved permanently.

Ensure order status and delivery status stay synchronized where appropriate.

## 6. Delivery Details

Create a detailed delivery view containing:

- Customer information
- Complete delivery address
- Order items
- Order total
- Delivery charges
- Assigned rider information
- Delivery status timeline
- Order timestamps
- Internal notes
- Delivery history

Add an option to reassign a rider when necessary.

## 7. Delivery Performance

Add analytics for:

- Total deliveries per rider
- Completed deliveries
- Failed deliveries
- Cancelled deliveries
- Average delivery time
- Total delivery fees
- Rider performance

Support date range filters.

## 8. Delivery Settings

Add configurable options:

- Default delivery fee
- Minimum order amount
- Free delivery threshold
- Estimated delivery time
- Enable / disable delivery
- Delivery availability hours
- Delivery payment options

Do not hardcode these settings.

## 9. Database & Architecture

Inspect the existing Prisma schema and order architecture before implementation.

Create appropriate database models and relationships for:

- Delivery
- DeliveryRider
- DeliveryStatusHistory
- DeliverySettings

Reuse existing Customer, Order and Workspace models wherever possible.

Every delivery and rider must belong to the correct workspace/restaurant.

Ensure proper workspace-level data isolation.

Do not create duplicate customer or order records.

## 10. Important Rules

- Only delivery-type orders should appear in Delivery Management.
- Completed deliveries must remain in delivery history.
- Assigning a rider should update rider availability.
- Completing or cancelling a delivery should update rider availability appropriately.
- Do not delete delivery history when an order is completed.
- Prevent duplicate delivery records for the same order.
- Preserve existing POS, Orders and Kitchen functionality.
- Use the existing multi-theme system and centralized CSS variables.
- Follow the existing TableOS UI design.

## Final Goal

Build a complete restaurant delivery management system where restaurant owners can manage all delivery orders, riders, assignments, delivery progress, earnings and performance from one dedicated page.