-- Phase 11: register of order numbers, and the record of sales taken without a connection.
-- Adds 2 tables and copies the six-digit order numbers already in use into the first one. Changes no existing tables or rows. Safe to run twice.
-- Until it is applied, new orders still get six-digit numbers; only selling without a connection stays switched off.
-- Apply:  pnpm exec prisma db execute --file prisma/phase11.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase11.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "IssuedOrderNumber" (
    "restaurantId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "orderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IssuedOrderNumber_pkey" PRIMARY KEY ("restaurantId", "value"),
    CONSTRAINT "IssuedOrderNumber_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "OfflineSale" (
    "restaurantId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "localReference" TEXT NOT NULL,
    "takenById" TEXT NOT NULL,
    "takenByName" TEXT NOT NULL,
    "sentById" TEXT NOT NULL,
    "sentByName" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "takenAt" TIMESTAMP(3) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "cash" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "orderIds" TEXT[],
    "orderNumber" TEXT,
    "syncedAt" TIMESTAMP(3),
    "problem" TEXT,
    "message" TEXT,
    "facts" JSONB,
    "decision" JSONB,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfflineSale_pkey" PRIMARY KEY ("restaurantId", "id"),
    CONSTRAINT "OfflineSale_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "OfflineSale_restaurantId_status_createdAt_idx" ON "OfflineSale"("restaurantId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "OfflineSale_restaurantId_localReference_idx" ON "OfflineSale"("restaurantId", "localReference");

INSERT INTO "IssuedOrderNumber" ("restaurantId", "value", "orderId", "createdAt")
SELECT "restaurantId", substring("orderNumber" FROM 5)::int, "id", "createdAt" FROM "Order" WHERE "orderNumber" ~ '^ORD-[1-9][0-9]{5}$'
ON CONFLICT DO NOTHING;

COMMIT;
