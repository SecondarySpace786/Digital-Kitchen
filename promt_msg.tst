I want you to make the following UI improvements and add a new feature to my existing application.

### 1. Global Button Alignment – Entire Application

There are alignment issues with buttons across different sections of the application. I want you to review **ALL buttons throughout the entire application**, not just the examples mentioned below.

**Kitchen Display:**
- Refresh Tickets
- Mark Served

**Live Floor Map:**
- Refresh Floor
- On Way
- Done

These buttons currently have inconsistent internal alignment.

Please fix the following:
- Properly center icons and text both horizontally and vertically.
- Maintain consistent spacing between icons and labels.
- Ensure icons are perfectly aligned with their corresponding text.
- Make button heights, padding, and internal spacing consistent.
- Ensure text does not appear too high or too low inside buttons.
- Fix alignment issues across different button sizes and variants.
- Maintain consistent border radius, typography, and visual styling.

**Important:** Audit every button in every section, page, modal, dashboard, and settings panel. Apply a consistent global button styling system wherever appropriate.

Do not break existing button functionality, event handlers, or responsive layouts.

### 2. Add a New Data Backup Section in Settings

I want a professional **Data Backup** section added to the existing Settings area.

This section should allow users to back up and restore application data using JSON files.

**Required Features:**

**A. Export Data (JSON)**
- Add an Export Backup button.
- Export the application's relevant data into a downloadable JSON file.
- Include all important application data, such as orders, products, categories, tables, floor configurations, settings, and other existing stored records.
- Generate a properly structured JSON file.
- Include a backup creation timestamp and version information.
- Use a meaningful filename, such as `restaurant-backup-2026-11-30.json`.

**B. Import Data (JSON)**
- Add an Import Backup button.
- Allow users to select and upload a previously exported JSON backup file.
- Validate the JSON structure before importing.
- Display a clear error message if the file is invalid or corrupted.
- Show a confirmation dialog before restoring data.
- Clearly warn users if importing will replace existing data.
- Restore the supported application data correctly.
- Display a success notification after a successful import.

**C. Backup Safety**
- Never import invalid or incomplete data.
- Prevent accidental data loss.
- Validate backup version compatibility.
- Handle errors gracefully.
- Ensure imported data does not break existing application functionality.

### 3. Data Backup UI Design

Make the Data Backup section look premium, modern, and consistent with the existing application design.

Include:
- A clean Data Backup heading.
- A short description explaining backup and restore.
- Separate Export and Import cards or clearly separated sections.
- Appropriate icons.
- Clear action buttons.
- Last backup information, if available.
- Helpful status messages and confirmation dialogs.

### 4. Important Development Instructions

- First inspect the existing project structure and understand how the application stores its data.
- Reuse the existing architecture, storage mechanisms, and components.
- Do not create duplicate storage systems.
- Do not remove or modify unrelated features.
- Do not use dummy data or placeholder functionality.
- Implement fully working JSON import and export.
- Preserve all existing application functionality.
- Ensure everything works on desktop and mobile.

**Final Goal:**

I want all buttons throughout the application to have perfectly consistent internal alignment, and I want a fully functional Data Backup section in Settings that supports exporting and importing application data through JSON files.

Please implement these changes directly in the existing project, test the functionality, and fix any issues you encounter.