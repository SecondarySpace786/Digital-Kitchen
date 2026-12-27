# DEMO_SYSTEM_PROGRESS.md

## Status: Implemented & Isolated

### Completed Components
- **Strict Tenant Isolation & Sandbox Guards**
  - `lib/demo/config.ts`: Defines `DEMO_RESTAURANT_SLUG = "tableos-demo"`, `DEMO_EMAIL_DOMAIN = "@demo.tableos.invalid"`, `small` / `medium` / `large` presets, and `isDemoGenerationAllowed()` (disabled by default in production unless `DEMO_MODE_ENABLED="true"`).
  - `lib/demo/sandbox.ts`: Blocks outbound Resend emails & Meta WhatsApp alerts for demo records (`lib/whatsapp.ts` wired).
  - `components/layout/DemoModeBanner.tsx`: Sticky amber `DEMO MODE` indicator whenever viewing `tableos-demo`.
- **Deterministic Seeded Generator Engine**
  - `lib/demo/prng.ts`: Mulberry32 seeded PRNG with realistic meal-rush hour weighting.
  - `services/demo/registry.ts`: Extensible `DEMO_MODULE_REGISTRY` (13 modules with dependency declarations).
  - `services/demo/seed-data.ts`: Authentic Pakistani restaurant dataset (`Digital Restaurant Demo`, 6 floor zones, 15 menu categories, 100+ dishes in PKR, 15+ combos, English/Urdu/Roman Urdu reviews, 44+ ingredients, 15 suppliers).
  - `services/demo/generator.service.ts`: Modular generator (`ensureDemoWorkspace`, `generateDemoData`, `getDemoWorkspaceStatus`, `resetDemoWorkspace` strictly guarded to `tableos-demo`).
- **Live Simulation & One-Click Testing Scenarios**
  - `services/demo/simulation.service.ts`: Vercel-safe step-by-step `runDemoSimulationTick()` + 9 one-click scenarios (`dinner_rush`, `kitchen_overload`, `pending_approvals`, `ready_at_pass`, `full_house`, `empty_floor`, `waiter_calls`, `one_star_review`, `low_inventory`).
- **API & Settings Control Panel**
  - `app/api/demo/route.ts`: `OWNER`-authorized `GET` / `POST` API (`create`, `generate`, `reset`, `simulate`, `scenario`).
  - `features/settings/DemoTestingPanel.tsx`: Full control panel mounted inside `/dashboard/settings#demo-testing`.

### Safety Guarantees
- Real restaurant workspaces and production data are **never** modified, truncated, or queried by reset operations.
- No destructive database migrations or resets were performed.
- No git commits, pushes, or deployments were executed.
