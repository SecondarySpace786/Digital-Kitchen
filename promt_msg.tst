Act as a senior React/Next.js developer and expert UI/UX designer. Implement a premium, fully functional, interactive 2D Restaurant Floor Plan Designer within my existing TableOS restaurant management system.

Use the attached reference screenshot as the primary visual design reference. I do not want a basic card-based grid. I want a professional, architectural-style restaurant seating planner with realistic top-down table and chair illustrations.

### 1. Integration & View Toggle

- Add a Floor Map toggle button next to the existing All Zones dropdown in the Tables & QR page.
- Allow users to switch between the existing Card View and the new Interactive Floor Plan View.
- Preserve all existing functionality.

### 2. Premium Floor Plan Design

- Create an architectural-style canvas with subtle grid lines.
- Display restaurant zones using clearly defined boundaries and zone labels.
- Render realistic top-down SVG table and chair illustrations.
- Support round, square and rectangular tables.
- Display the correct number of chairs according to each table's actual seating capacity.
- Support both existing light and dark themes.

### 3. Asset Palette

- Add a collapsible Asset Palette on the left side of the floor plan.
- Include existing restaurant tables and table types with different seating capacities.
- Allow users to drag existing unplaced tables onto the canvas.
- Provide an option to create new tables using the existing table creation workflow.
- Prevent duplicate table records and duplicate placements.

### 4. Automatic Alignment & Smart Placement

- Automatically place newly created tables in the next available position within their assigned zone.
- Implement intelligent snap-to-grid positioning.
- Prevent table and chair overlapping through collision detection.
- Maintain consistent spacing between tables.
- Automatically expand the layout when additional space is required.
- Preserve manually positioned tables when new tables are added.

### 5. Interactive Layout Editing

- Implement smooth drag-and-drop functionality.
- Allow table rotation and position adjustment.
- Add zoom-in, zoom-out, pan and fit-to-screen controls.
- Support editable zone boundaries.
- Allow users to switch between Edit Layout and Live View modes.
- Provide Undo, Redo, Auto Arrange, Reset Layout and Save Layout controls.
- Require confirmation before resetting an existing saved layout.

### 6. Live Table Status

Display real-time table statuses using clear visual indicators:

- Green: Available
- Red: Occupied
- Yellow: Cleaning

Use the existing application status values and live data sources. Keep table statuses synchronized between Tables & QR, Live Floor Map and other relevant modules.

### 7. Table Interaction

Clicking a table should open its management details, including:

- Table number
- Seating capacity
- Assigned zone
- Current status
- QR code
- Edit table
- Existing relevant table management actions

### 8. Database Persistence

- Save table coordinates, rotation, shape and zone layout using the existing Prisma and PostgreSQL database architecture.
- Restore saved positions after refreshing the page or logging in again.
- Maintain restaurant-level data isolation.
- Do not use hardcoded sample tables in the production implementation.
- Integrate actual restaurant tables and existing zone data.

### 9. Mobile Responsiveness

- Ensure the entire floor planner works properly on desktop, tablet and mobile.
- Support touch-based dragging, pinch-to-zoom and panning.
- Make the Asset Palette collapsible on smaller screens.
- Prevent horizontal overflow outside the floor plan canvas.
- Ensure all buttons, icons, dropdowns and labels are properly aligned.

### 10. Existing System Protection

Before making changes, analyze the existing project structure, Prisma schema, table management APIs, Live Floor Map and Tables & QR components.

Reuse existing components, APIs and business logic wherever possible.

Do not remove, break or unnecessarily modify existing QR code generation, table management, orders, reservations, live status updates or other restaurant operations.

Use clean, reusable, maintainable TypeScript components and validate the final implementation with TypeScript checks and a production build.

The final result must look like a high-end commercial restaurant floor planning application, visually similar to the attached reference image, but more polished, responsive and fully functional.