# TableOS — Smart Restaurant Management Software

Multi-tenant, real-time restaurant operating system built with **Next.js App Router**, **React**, **TypeScript**, **Prisma**, and **PostgreSQL (Neon)**.

## Tech Stack
- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Database & ORM:** PostgreSQL (Neon), Prisma ORM
- **Auth & Security:** NextAuth / Auth.js, RBAC, optional 2FA, PIN login devices
- **Styling & UI:** Tailwind CSS, Lucide React
- **Integrations:** Cloudinary, Resend / Gmail SMTP, WhatsApp Cloud API, Stripe (optional), Google Gemini (Marketing Studio)
- **Hosting:** Vercel (`vercel.json`)

## Getting Started

```bash
pnpm install
cp .env.example .env   # Fill in DATABASE_URL and required secrets
pnpm exec prisma generate
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Common Commands

```bash
pnpm dev                # Start development server
pnpm build              # Create production build
pnpm lint               # Run ESLint
pnpm exec tsc --noEmit  # Run TypeScript type checks
pnpm db:check           # List what the database lacks (reads only)
pnpm db:verify          # Check records and totals (reads only)
pnpm db:deploy          # Show waiting database updates, see docs/database/DATABASE_WORKFLOW.md
pnpm db:realtime        # Install Postgres real-time triggers
pnpm db:realtime:rollback
```

## Project Structure

```text
app/            # Next.js App Router pages, layouts, and API routes
components/     # Shared UI primitives, layout shell, motion & realtime hooks
features/       # Feature-scoped modules (guest, pos, delivery, loyalty, analytics, etc.)
lib/            # Pure domain engines, auth, RBAC, validation, utilities
services/       # Server-side database & business services
prisma/         # Prisma schema, realtime SQL triggers & seeds
tests/          # Unit and integration tests
docs/           # Organized project documentation (see docs/README.md)
```

## Available Modules
- **Operations:** Overview, Point of Sale (POS), Orders, Live Floor Map, Kitchen Display (KDS), Delivery & Live Tracking, Payments, Bookings & Waitlist
- **Menu & Restaurant:** Menu & Combos, Tables & QR, Kitchen Stations
- **Customers & CRM:** Customers, Guest Reviews, Complaints & Service Recovery, Loyalty & Rewards
- **Back Office:** Smart Inventory & Suppliers, Finance & Accounting, Team & Workforce (HR & Payroll), Marketing Studio & Campaigns, Business Intelligence & Analytics
- **Platform:** Demo & Testing Workspace, Encrypted Backup & Restore, Multi-Tenant Super Admin (`/admin`)

## Real-Time Updates
Screens update automatically via PostgreSQL triggers and Server-Sent Events:

```text
write → Postgres trigger → pg_notify → /api/realtime (SSE) → screen re-fetches
```

Without triggers installed, screens fall back to polling every 15 seconds.

## Documentation
Start at the central documentation index: **[docs/README.md](./docs/README.md)**.

## Deployment
Configured for Vercel (`vercel.json`) and Netlify (`netlify.toml`). Keep all secrets in environment variables and never commit `.env` files.
