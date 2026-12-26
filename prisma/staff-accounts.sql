-- Additive only. Run once before deploying the employee account features:
--   pnpm exec prisma db execute --file prisma/staff-accounts.sql --schema prisma/schema.prisma

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "joinedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "address" TEXT,
  ADD COLUMN IF NOT EXISTS "workProfile" JSONB,
  ADD COLUMN IF NOT EXISTS "mustChangeCredential" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sessionsRevokedAt" TIMESTAMP(3);

ALTER TABLE "Restaurant"
  ADD COLUMN IF NOT EXISTS "pinDevicesOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "pinDeviceVersion" INTEGER NOT NULL DEFAULT 0;

-- Fails without changing anything if two employees of a restaurant already share an ID.
CREATE UNIQUE INDEX IF NOT EXISTS "User_restaurantId_employeeCode_key"
  ON "User" ("restaurantId", "employeeCode");
