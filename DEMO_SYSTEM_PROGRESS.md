# Phase 02.5 Progress: Demo Workspace and Live Simulation

**State:** built and tested on a **throwaway** database. **Awaiting review.**
**Nothing** is committed, deployed or applied to the live database. **Phase 03 has not started.**

## 1. Apply before using it

1. **Stop the dev server** and back up the database.
2. Add the two new tables (changes nothing existing):

```powershell
pnpm exec prisma db execute --file prisma/phase02_5.sql --schema prisma/schema.prisma
```

3. Regenerate the client:

```powershell
pnpm exec prisma generate
```

4. Production only: set `DEMO_MODE_ENABLED="true"`. `AUTH_SECRET` must be set in every environment.

**Rollback:** delete demo workspaces in Settings, then run `prisma/phase02_5.rollback.sql`.

## 2. How it fits together

```
Real owner ──enter (signed 60s token)──> Demo role sign-in
     ^                                        |
     └──── return (httpOnly cookie, 4h) ──────┘

DemoWorkspace row  ──>  which restaurant may be wiped or simulated
holdForDemo()      ──>  email / WhatsApp stay in the demo inbox
DEMO_MODULES       ──>  lib/demo/generators  ──>  one transaction
```

## 3. Adding demo data for a new feature

1. Write a generator in `lib/demo/generators/` that pushes rows into `ctx.world`.
2. Add its models to `World` and `WORLD_KEYS` in `lib/demo/context.ts`.
3. Register it in `DEMO_MODULES` (`lib/demo/registry.ts`) with its dependencies.
4. Add the models to `lib/backup/registry.ts`. **Reset** uses that list to clean up.
5. Add live events in `services/demo/events.ts` and scenarios in `services/demo/scenarios.ts`.
6. Any new outbound channel must call **`holdForDemo`** first.

## 4. Open items

See section 5 of [PHASE_02_5_AUDIT_REPORT.md](PHASE_02_5_AUDIT_REPORT.md).
