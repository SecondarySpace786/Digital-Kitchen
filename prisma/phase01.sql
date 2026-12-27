-- Phase 01: dining sessions and account security. Additive only: new types, columns and tables.
-- Apply once: pnpm exec prisma db execute --file prisma/phase01.sql --schema prisma/schema.prisma
-- CreateEnum
CREATE TYPE "TableAccessMode" AS ENUM ('OPEN', 'CODE', 'STAFF');

-- CreateEnum
CREATE TYPE "DiningSessionStatus" AS ENUM ('OPEN', 'CLOSED');

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "alertThresholds" JSONB,
ADD COLUMN     "idleLockMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sharedTableOrders" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tableAccessMode" "TableAccessMode" NOT NULL DEFAULT 'OPEN';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "recoveryCodeHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN     "totpSecret" TEXT;

-- AlterTable
ALTER TABLE "Table" ADD COLUMN     "activeSessionId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "diningSessionId" TEXT,
ADD COLUMN     "guestKey" TEXT;

-- CreateTable
CREATE TABLE "LoginSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "LoginSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiningSession" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "status" "DiningSessionStatus" NOT NULL DEFAULT 'OPEN',
    "joinCode" TEXT,
    "revokedGuestKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "guestCount" INTEGER,
    "notes" TEXT,
    "closeReason" TEXT,
    "openedById" TEXT,
    "mergedIntoId" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "DiningSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LoginSession_userId_createdAt_idx" ON "LoginSession"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "DiningSession_restaurantId_status_idx" ON "DiningSession"("restaurantId", "status");

-- CreateIndex
CREATE INDEX "Order_diningSessionId_idx" ON "Order"("diningSessionId");

-- AddForeignKey
ALTER TABLE "LoginSession" ADD CONSTRAINT "LoginSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Table" ADD CONSTRAINT "Table_activeSessionId_fkey" FOREIGN KEY ("activeSessionId") REFERENCES "DiningSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningSession" ADD CONSTRAINT "DiningSession_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_diningSessionId_fkey" FOREIGN KEY ("diningSessionId") REFERENCES "DiningSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

