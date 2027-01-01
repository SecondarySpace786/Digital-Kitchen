# Database Documentation

- `../../database-check.sql` is intentionally kept in the project root for the ongoing database synchronization audit. Do not move or delete it until that audit is complete.
- Never run destructive commands (`prisma migrate reset`, `prisma db push --force-reset`, `prisma db push --accept-data-loss`) against the live Neon PostgreSQL database.
- [DATABASE_WORKFLOW.md](./DATABASE_WORKFLOW.md): commands, rules for new phases, live update and undo.
- `database-check.sql` is raw Prisma output for reading. **Never run it.** `pnpm db:check` replaces it.
- [DATABASE_AUDIT_2027-01-02.md](./DATABASE_AUDIT_2027-01-02.md): what the live database lacked and how the repair was rehearsed.
