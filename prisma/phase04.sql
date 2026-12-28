-- Phase 04: Point of Sale. Adds two tables; changes and reads no existing data.
-- Apply:  pnpm exec prisma db execute --file prisma/phase04.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase04.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';
-- CreateTable
CREATE TABLE "PosHeldOrder" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "payload" JSONB NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosHeldOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosSettings" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "maxDiscountPercent" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "requireDrawer" BOOLEAN NOT NULL DEFAULT false,
    "receiptWidth" INTEGER NOT NULL DEFAULT 80,
    "defaultOrderType" "OrderType" NOT NULL DEFAULT 'DINE_IN',
    "showImages" BOOLEAN NOT NULL DEFAULT true,
    "barcodes" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PosHeldOrder_restaurantId_updatedAt_idx" ON "PosHeldOrder"("restaurantId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PosSettings_restaurantId_key" ON "PosSettings"("restaurantId");

-- AddForeignKey
ALTER TABLE "PosHeldOrder" ADD CONSTRAINT "PosHeldOrder_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSettings" ADD CONSTRAINT "PosSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Live updates, when prisma/realtime.sql is already installed.
DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regproc('tableos_notify_change') IS NULL THEN RETURN; END IF;
  FOREACH table_name IN ARRAY ARRAY['PosHeldOrder', 'PosSettings'] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER tableos_realtime AFTER INSERT OR UPDATE OR DELETE ON %I
       FOR EACH ROW EXECUTE FUNCTION tableos_notify_change()',
      table_name
    );
  END LOOP;
END;
$$;

COMMIT;
