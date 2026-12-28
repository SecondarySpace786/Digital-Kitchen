-- Demo workspace tables. Adds two new tables and changes nothing existing.
-- Apply: pnpm exec prisma db execute --file prisma/phase02_5.sql --schema prisma/schema.prisma
BEGIN;

CREATE TABLE IF NOT EXISTS "DemoWorkspace" (
  "restaurantId" TEXT NOT NULL PRIMARY KEY REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "ownerId" TEXT NOT NULL,
  "seed" TEXT NOT NULL,
  "history" JSONB NOT NULL DEFAULT '[]',
  "simStatus" TEXT NOT NULL DEFAULT 'STOPPED',
  "simInterval" INTEGER NOT NULL DEFAULT 15000,
  "simMaxEvents" INTEGER NOT NULL DEFAULT 100,
  "simEvents" INTEGER NOT NULL DEFAULT 0,
  "simEndsAt" TIMESTAMP(3),
  "nextTickAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "busyUntil" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "simLog" JSONB NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "DemoWorkspace_ownerId_key" ON "DemoWorkspace"("ownerId");

CREATE TABLE IF NOT EXISTS "DemoMessage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "channel" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "DemoMessage_restaurantId_createdAt_idx" ON "DemoMessage"("restaurantId", "createdAt");

COMMIT;
