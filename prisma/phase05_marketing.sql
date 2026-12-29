-- Marketing Studio. Adds three tables; changes and reads no existing data.
-- Apply:  pnpm exec prisma db execute --file prisma/phase05_marketing.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase05_marketing.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';
-- CreateTable
CREATE TABLE "MarketingDesign" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "imageUrl" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingDesign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingUsage" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'gemini',
    "model" TEXT NOT NULL,
    "errorCode" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "images" INTEGER NOT NULL DEFAULT 0,
    "estimatedCostUsd" DECIMAL(10,6),
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingSettings" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "dailyImageLimit" INTEGER NOT NULL DEFAULT 20,
    "dailyTextLimit" INTEGER NOT NULL DEFAULT 200,
    "monthlySpendLimitUsd" DECIMAL(8,2) NOT NULL DEFAULT 5,
    "checks" JSONB NOT NULL DEFAULT '{}',
    "simulation" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketingDesign_restaurantId_updatedAt_idx" ON "MarketingDesign"("restaurantId", "updatedAt");

-- CreateIndex
CREATE INDEX "MarketingUsage_restaurantId_createdAt_idx" ON "MarketingUsage"("restaurantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingUsage_restaurantId_requestId_key" ON "MarketingUsage"("restaurantId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingSettings_restaurantId_key" ON "MarketingSettings"("restaurantId");

-- AddForeignKey
ALTER TABLE "MarketingDesign" ADD CONSTRAINT "MarketingDesign_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingUsage" ADD CONSTRAINT "MarketingUsage_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingSettings" ADD CONSTRAINT "MarketingSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Live updates, when prisma/realtime.sql is already installed.
DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regproc('tableos_notify_change') IS NULL THEN RETURN; END IF;
  FOREACH table_name IN ARRAY ARRAY['MarketingDesign', 'MarketingUsage', 'MarketingSettings'] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER tableos_realtime AFTER INSERT OR UPDATE OR DELETE ON %I
       FOR EACH ROW EXECUTE FUNCTION tableos_notify_change()',
      table_name
    );
  END LOOP;
END;
$$;

COMMIT;
