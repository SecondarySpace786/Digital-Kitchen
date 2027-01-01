# Database Documentation

- `../../database-check.sql` is intentionally kept in the project root for the ongoing database synchronization audit. Do not move or delete it until that audit is complete.
- Never run destructive commands (`prisma migrate reset`, `prisma db push --force-reset`, `prisma db push --accept-data-loss`) against the live Neon PostgreSQL database.
