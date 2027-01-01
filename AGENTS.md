<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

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
