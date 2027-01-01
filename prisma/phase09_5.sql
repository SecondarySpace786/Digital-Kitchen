-- Phase 09.5: repeat protection for writes, shared request limits, and indexes for the slowest screens.
-- Adds 2 tables and indexes. Changes no existing columns or rows. Safe to run twice.
-- Until it is applied, everything works as before; limits then count per server and repeats are not recognised.
-- Creating an index briefly blocks writes to that table, so run it outside opening hours.
-- Apply:  pnpm exec prisma db execute --file prisma/phase09_5.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase09_5.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "RequestKey" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "reply" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestKey_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RequestKey_createdAt_idx" ON "RequestKey"("createdAt");

CREATE TABLE IF NOT EXISTS "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);
CREATE INDEX IF NOT EXISTS "RateLimit_resetAt_idx" ON "RateLimit"("resetAt");

CREATE INDEX IF NOT EXISTS "Payment_restaurantId_createdAt_idx" ON "Payment" ("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Payment_restaurantId_status_createdAt_idx" ON "Payment" ("restaurantId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "Review_restaurantId_createdAt_idx" ON "Review" ("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Review_orderId_idx" ON "Review" ("orderId");
CREATE INDEX IF NOT EXISTS "LoyaltyTransaction_orderId_idx" ON "LoyaltyTransaction" ("orderId");
CREATE INDEX IF NOT EXISTS "LoyaltyTransaction_customerId_idx" ON "LoyaltyTransaction" ("customerId");
CREATE INDEX IF NOT EXISTS "Customer_restaurantId_updatedAt_idx" ON "Customer" ("restaurantId", "updatedAt");
CREATE INDEX IF NOT EXISTS "Delivery_restaurantId_createdAt_idx" ON "Delivery" ("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "TableBooking_restaurantId_type_reservedFor_idx" ON "TableBooking" ("restaurantId", "type", "reservedFor");
CREATE INDEX IF NOT EXISTS "TableBooking_restaurantId_createdAt_idx" ON "TableBooking" ("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "StaffShift_restaurantId_clockOutAt_idx" ON "StaffShift" ("restaurantId", "clockOutAt");
CREATE INDEX IF NOT EXISTS "OrderItem_menuItemId_idx" ON "OrderItem" ("menuItemId");


COMMIT;
