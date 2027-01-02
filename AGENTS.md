<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Database Changes

1. Follow `docs/database/DATABASE_WORKFLOW.md`. Change the schema only through a migration in `prisma/migrations/`, made with `pnpm db:migrate` on a **local** database.
2. Migrations only add, and have a `rollback.sql` beside them. Do not write new `prisma/phaseXX.sql` files.
3. A phase is finished only when `pnpm db:check` passes on a local database and its report holds the commands for the live update.
4. Updating a shared database needs the owner's approval. Never use `migrate reset`, `--accept-data-loss` or `--force-reset`.

## Checks

1. `pnpm install` turns on the **pre-commit** check in `.githooks/`: secrets, ESLint, types. Never skip it.
2. `.github/workflows/ci.yml` runs everything else on throwaway databases. Give it **no live secret**.
3. Tests must never reach a live service. Unit tests load `tests/no-live-services.mjs`; integration tests import `tests/integration/env.ts` **first**.

## Documentation Structure

All project documentation is organized under `docs/` — start at `docs/README.md`.

- `docs/architecture/` — Roadmap (`DEVELOPMENT_ROADMAP.md`) and architecture specs
- `docs/development-phases/` — Phase progress & implementation logs (`PHASE_XX_*.md`)
- `docs/audit-reports/` — Phase & navigation audit reports
- `docs/testing-guides/` — Testing walkthroughs
- `docs/setup-guides/` — Provider, hardware, and backup setup guides
- `docs/integrations/` — Third-party integration docs
- `docs/finance/` — Finance, accounting, and payroll calculation docs
- `docs/database/` — Database notes (`database-check.sql` remains in root during the active audit)
- `docs/user-guides/` — End-user PDFs
- `docs/archive/` — Superseded historical drafts

Do not add new `.md` reports to the repository root; place them in the matching `docs/` subfolder.
