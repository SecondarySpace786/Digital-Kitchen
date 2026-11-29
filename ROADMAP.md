# Smart Restaurant Management & Digital Dining Platform — Development Roadmap

## Architecture Overview

A multi-tenant, real-time Smart Restaurant Operating System built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **PostgreSQL**, **Prisma ORM**, **Auth.js**, and **Socket.IO** (or dedicated real-time server / SSE bridge).

### Directory Structure

```text
app/                # Next.js App Router pages, layouts, and API route handlers
components/         # Reusable UI primitives (Button, Input, Modal, DataTable, etc.) & layout components
features/           # Feature-scoped modules (auth, restaurant, menu, tables, orders, kds, payments, games)
hooks/              # Custom React hooks (real-time subscriptions, cart, notifications, debounced state)
lib/                # Core utilities (Prisma client, Auth.js config, tenant context, validation, errors)
services/           # Business logic & database services separated from UI and route handlers
prisma/             # Prisma schema, migrations, and seed scripts
types/              # Shared TypeScript interfaces, DTOs, and Auth.js session extensions
public/             # Static assets, QR templates, placeholder images
```

### Multi-Tenant Isolation Model

Every restaurant is an isolated tenant (`Restaurant`) identified by `id` and `slug`.
- All tenant-owned entities (`User`, `MenuCategory`, `MenuItem`, `Table`, `KitchenStation`, `Order`, `Payment`, `Customer`, `ServiceRequest`, `Review`, `GameSession`) carry `restaurantId` foreign keys with indexed lookups.
- Authenticated staff/owner requests resolve `restaurantId` exclusively from the verified Auth.js session (never trusting client-supplied tenant IDs).
- Super Admin (`SUPER_ADMIN`) operates at the platform scope (`restaurantId: null`) with dedicated `/admin` routes.
- Customer QR routes (`/r/[slug]/t/[tableCode]`) resolve the tenant from `[slug]` and validate `[tableCode]` belongs to that restaurant.

---

## Development Milestones

### Milestone 1 — Foundation, Database Schema, Auth & Dashboard Shell *(Current)*
- Workspace inspection & architecture setup
- Full relational PostgreSQL Prisma schema covering all platform domains (multi-tenant isolation, RBAC, menu, tables, KDS stations, orders, payments, service requests, loyalty, games, reviews)
- Auth.js (Credentials + session JWT with `userId`, `role`, `restaurantId`, `restaurantSlug`)
- Restaurant owner registration + workspace provisioning (atomic DB transaction creating Restaurant, Owner User, default Kitchen Stations, and Restaurant Settings)
- Login & onboarding flows with Zod validation and structured error handling
- Reusable UI component library (`Button`, `Input`, `Modal`, `Dropdown`, `DataTable`, `DashboardCard`, `Sidebar`, `Header`, `Navigation`, `FoodCard`, `OrderCard`, `TableCard`, `Badge`, `Toast`)
- Responsive Restaurant Dashboard layout (`/dashboard`) with collapsible sidebar, top header, restaurant context switcher/display, and overview metrics backed by real PostgreSQL queries
- Basic `/admin` Super Admin shell guard and `/unauthorized` handling

### Milestone 2 — Menu Engineering, Kitchen Stations & QR Table Management
- Restaurant settings (branding, Wi-Fi credentials, tax/service charge, currency)
- Kitchen stations CRUD (Grill, Bar, Cold Kitchen, Dessert, etc.)
- Menu categories, food items, allergens, spice levels, sizes, customization modifiers, and combo deals
- Table management (capacity, zone/floor placement, status) & unique QR code generation (downloadable/printable SVG/PNG QR codes pointing to `/r/[slug]/t/[tableCode]`)
- Staff member invitation & role management (`OWNER`, `MANAGER`, `WAITER`, `KITCHEN`, `CASHIER`)

### Milestone 3 — Customer Mobile QR Ordering Experience
- Mobile-first digital menu at `/r/[slug]/t/[tableCode]`
- Automatic restaurant & table detection
- Rich food detail drawer (allergens, spice level, sizes, add-ons, combos)
- Persistent cart, special notes, and direct order submission
- Live order status tracker (`PENDING_APPROVAL` → `APPROVED` → `PREPARING` → `READY` → `SERVED`)
- Restaurant Wi-Fi password modal, one-tap waiter assistance / water / bill requests

### Milestone 4 — Real-Time Sync, Staff Floor Map & Kitchen Display System (KDS)
- Socket.IO real-time event layer scoped to tenant rooms (`restaurant:{id}`, `kds:{id}`, `table:{id}`)
- Staff live floor map: table occupancy, active orders, flashing/highlighted customer assistance alerts, waiter assignment
- One-tap order approval & automatic station routing
- Full-screen touch-optimized Kitchen Display System (`/kds`) with live timers, priority badges, station filtering, and status transitions (`PREPARING`, `READY`)
- Order history & real-time toast/audio alerts

### Milestone 5 — Flexible Payment Architecture, Split Billing & Receipts
- Provider-agnostic payment service supporting Cash, Bank Transfer, Card, Apple Pay, Google Pay, Easypaisa, and JazzCash (with official integration adapters & sandbox/test mode when credentials are absent)
- Split bill engine (equal split or item-based split) & custom tips
- Payment status tracking & table settlement
- Digital receipts & automated email receipt delivery
- One-tap customer reviews linked to order/restaurant

### Milestone 6 — Loyalty Rewards, Interactive Table Games & Super Admin SaaS
- Customer loyalty points accrual & reward redemption
- Real-time multiplayer table games (same-table & cross-table challenges via Socket.IO while waiting for food)
- Super Admin SaaS platform dashboard (`/admin`): tenant directory, subscription plans/status, platform analytics, and tenant moderation
- End-to-end verification, security hardening, and performance optimization
