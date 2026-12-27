# DEMO_TESTING_GUIDE.md

## How to Use the TableOS Demo & Testing System

### 1. Access the Control Panel
1. Sign in as an **Owner** account.
2. Open **Settings → Demo & Testing Control Panel** (`/dashboard/settings#demo-testing`).
3. Ensure `DEMO_MODE_ENABLED="true"` if running in a production environment (enabled automatically in local development).

### 2. Create & Generate Demo Data
1. Click **Create Demo Workspace** — provisions the isolated `tableos-demo` restaurant (`Digital Restaurant Demo`, PKR, `Asia/Karachi`).
2. Select a preset (`Small`, `Medium` [default], or `Large`), historical range (`Today` to `Last 12 Months`, default `90 Days`), optional random seed, and modules.
3. Click **Generate Demo Data**.
4. View module-wise record counts immediately and optionally click **Download Report** for a JSON summary.

### 3. Live Simulation (Vercel-Safe)
- Choose speed (`Slow 60s`, `Normal 15s`, `Busy 5s`, or `Rush 2s`) and click **Start**.
- Uses an active browser interval calling `POST /api/demo { action: "simulate" }` — no permanent serverless timers required.
- Automatically stops after 50 events. Use **Pause**, **Resume**, or **Stop** anytime.

### 4. One-Click Testing Scenarios
Trigger realistic scenarios inside `tableos-demo` and click **Verify** to jump straight to the affected dashboard:
- Dinner Rush (20 Orders)
- Kitchen Overload (RUSH)
- Multiple Pending Approvals
- Ready Orders at Pass
- Fully Occupied / Empty Restaurant
- Multiple Waiter Calls
- One-Star Complaint Review
- Low Inventory Alert

### 5. Public Demo Portals
- Staff Login Portal: `/staff/tableos-demo` (demo staff PIN: `246810`, emails end with `@demo.tableos.invalid`)
- Online Storefront: `/delivery/tableos-demo`
- Public Booking: `/book/tableos-demo`
- Public Reviews: `/reviews/tableos-demo`

### 6. Registering Future Modules (e.g., Phase 03 Finance)
1. Add the new module ID and metadata to `DEMO_MODULE_REGISTRY` in `services/demo/registry.ts`.
2. Add a `runModule("<moduleId>", async () => ...)` block in `services/demo/generator.service.ts`.
3. Add cleanup statements for its tables inside `resetDemoWorkspace()` (always scoped to `restaurantId: rid`).
