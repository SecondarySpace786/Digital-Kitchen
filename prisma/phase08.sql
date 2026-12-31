-- Phase 08: delivery zones, dispatch, rider accounts, live location, delivery codes and rider settlements.
-- Adds 15 tables. Changes no existing tables or rows. Safe to run twice.
-- Until it is applied, delivery orders keep working as before and the new screens say an update is needed.
-- Apply:  pnpm exec prisma db execute --file prisma/phase08.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase08.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "DemoRides" (
    "restaurantId" TEXT NOT NULL,
    "deliveriesOnly" BOOLEAN NOT NULL DEFAULT false,
    "rides" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "DemoRides_pkey" PRIMARY KEY ("restaurantId"),
    CONSTRAINT "DemoRides_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryConfig" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "pickupLat" DOUBLE PRECISION,
    "pickupLng" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryConfig_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryConfig_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryZone" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#d97706',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "centerLat" DOUBLE PRECISION,
    "centerLng" DOUBLE PRECISION,
    "radiusKm" DOUBLE PRECISION,
    "polygon" JSONB NOT NULL DEFAULT '[]',
    "localities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minOrder" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "baseFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "includedKm" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "perKm" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "minFee" DECIMAL(10,2),
    "maxFee" DECIMAL(10,2),
    "maxKm" DECIMAL(6,2),
    "freeAbove" DECIMAL(10,2),
    "paymentMethods" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hours" JSONB,
    "minMinutes" INTEGER,
    "maxMinutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryZone_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryZone_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryJob" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "riderStep" TEXT NOT NULL DEFAULT 'NONE',
    "leg" TEXT NOT NULL DEFAULT 'WAITING',
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "address" JSONB NOT NULL DEFAULT '{}',
    "zoneId" TEXT,
    "zoneName" TEXT,
    "distanceKm" DECIMAL(7,2),
    "distanceSource" TEXT,
    "originalFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "pricing" JSONB NOT NULL DEFAULT '{}',
    "prepMinutes" INTEGER NOT NULL DEFAULT 20,
    "travelMinutes" INTEGER NOT NULL DEFAULT 15,
    "promisedFrom" TIMESTAMP(3),
    "promisedTo" TIMESTAMP(3),
    "etaFrom" TIMESTAMP(3),
    "etaTo" TIMESTAMP(3),
    "delayNote" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "scheduledTo" TIMESTAMP(3),
    "releaseAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "stopOrder" INTEGER NOT NULL DEFAULT 0,
    "assignedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "pickedUpAt" TIMESTAMP(3),
    "departedAt" TIMESTAMP(3),
    "arrivingAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "failureNote" TEXT,
    "resolution" TEXT,
    "redeliveries" INTEGER NOT NULL DEFAULT 0,
    "packed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "packedBy" TEXT,
    "packedAt" TIMESTAMP(3),
    "confirmation" TEXT,
    "recipient" TEXT,
    "trackingEndsAt" TIMESTAMP(3),
    "autoTriedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryJob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryJob_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryJob_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryAssignment" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OFFERED',
    "mode" TEXT NOT NULL DEFAULT 'MANUAL',
    "reason" TEXT,
    "respondBy" TIMESTAMP(3),
    "respondedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "note" TEXT,
    "assignedById" TEXT,
    "assignedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryAssignment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryAssignment_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryAssignment_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryAssignment_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DeliveryRider"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fromStage" TEXT,
    "toStage" TEXT,
    "message" TEXT NOT NULL,
    "reason" TEXT,
    "actorId" TEXT,
    "actorName" TEXT,
    "riderId" TEXT,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryEvent_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryCode" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sends" INTEGER NOT NULL DEFAULT 1,
    "usedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryCode_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryCode_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryCode_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryProof" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryProof_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryProof_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryProof_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "RiderProfile" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "userId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OFFLINE',
    "statusSince" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "whatsapp" TEXT,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "vehicleModel" TEXT,
    "vehicleColor" TEXT,
    "licenceNumber" TEXT,
    "licenceExpiry" TIMESTAMP(3),
    "vehicleExpiry" TIMESTAMP(3),
    "employment" TEXT NOT NULL DEFAULT 'FULL_TIME',
    "payModel" TEXT NOT NULL DEFAULT 'PER_DELIVERY',
    "monthlySalary" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "perDelivery" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "perKm" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "includedKm" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "feePercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cashLimit" DECIMAL(12,2),
    "maxActive" INTEGER,
    "zoneIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sharingSince" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RiderProfile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RiderProfile_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiderProfile_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DeliveryRider"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiderProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "RiderLocation" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'DEVICE',
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiderLocation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RiderLocation_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiderLocation_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DeliveryRider"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DeliveryTrackPoint" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryTrackPoint_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryTrackPoint_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryTrackPoint_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "RiderSettlement" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "mode" TEXT NOT NULL DEFAULT 'GROSS',
    "periodFrom" TIMESTAMP(3),
    "periodTo" TIMESTAMP(3) NOT NULL,
    "deliveries" INTEGER NOT NULL DEFAULT 0,
    "opening" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "collected" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "submitted" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "adjustments" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cashDue" DECIMAL(12,2) NOT NULL,
    "cashReceived" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "earnings" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tips" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "bonuses" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "earningsDue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "earningsPaid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "kept" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "accountCode" TEXT NOT NULL DEFAULT '1010',
    "note" TEXT,
    "disputeNote" TEXT,
    "createdById" TEXT,
    "createdBy" TEXT,
    "approvedById" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RiderSettlement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RiderSettlement_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiderSettlement_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DeliveryRider"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "RiderCash" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "received" DECIMAL(12,2),
    "changeGiven" DECIMAL(12,2),
    "key" TEXT NOT NULL,
    "deliveryId" TEXT,
    "orderId" TEXT,
    "paymentId" TEXT,
    "settlementId" TEXT,
    "accountCode" TEXT,
    "note" TEXT,
    "actorId" TEXT,
    "actorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiderCash_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RiderCash_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiderCash_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DeliveryRider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RiderCash_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "RiderSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "RiderEarning" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rule" JSONB NOT NULL DEFAULT '{}',
    "key" TEXT NOT NULL,
    "deliveryId" TEXT,
    "settlementId" TEXT,
    "note" TEXT,
    "actorId" TEXT,
    "actorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RiderEarning_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RiderEarning_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiderEarning_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DeliveryRider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RiderEarning_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "RiderSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "CustomerAddress" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Home',
    "houseNumber" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "landmark" TEXT,
    "instructions" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerAddress_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerAddress_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CustomerAddress_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryConfig_restaurantId_key" ON "DeliveryConfig"("restaurantId");
CREATE INDEX IF NOT EXISTS "DeliveryZone_restaurantId_isActive_idx" ON "DeliveryZone"("restaurantId", "isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryJob_deliveryId_key" ON "DeliveryJob"("deliveryId");
CREATE INDEX IF NOT EXISTS "DeliveryJob_restaurantId_leg_riderStep_idx" ON "DeliveryJob"("restaurantId", "leg", "riderStep");
CREATE INDEX IF NOT EXISTS "DeliveryJob_restaurantId_releaseAt_idx" ON "DeliveryJob"("restaurantId", "releaseAt");
CREATE INDEX IF NOT EXISTS "DeliveryJob_restaurantId_createdAt_idx" ON "DeliveryJob"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "DeliveryAssignment_deliveryId_status_idx" ON "DeliveryAssignment"("deliveryId", "status");
CREATE INDEX IF NOT EXISTS "DeliveryAssignment_riderId_status_idx" ON "DeliveryAssignment"("riderId", "status");
CREATE INDEX IF NOT EXISTS "DeliveryAssignment_restaurantId_status_respondBy_idx" ON "DeliveryAssignment"("restaurantId", "status", "respondBy");
CREATE INDEX IF NOT EXISTS "DeliveryEvent_deliveryId_createdAt_idx" ON "DeliveryEvent"("deliveryId", "createdAt");
CREATE INDEX IF NOT EXISTS "DeliveryEvent_restaurantId_kind_createdAt_idx" ON "DeliveryEvent"("restaurantId", "kind", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryCode_deliveryId_key" ON "DeliveryCode"("deliveryId");
CREATE INDEX IF NOT EXISTS "DeliveryCode_restaurantId_idx" ON "DeliveryCode"("restaurantId");
CREATE INDEX IF NOT EXISTS "DeliveryProof_deliveryId_idx" ON "DeliveryProof"("deliveryId");
CREATE INDEX IF NOT EXISTS "DeliveryProof_restaurantId_createdAt_idx" ON "DeliveryProof"("restaurantId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "RiderProfile_riderId_key" ON "RiderProfile"("riderId");
CREATE UNIQUE INDEX IF NOT EXISTS "RiderProfile_userId_key" ON "RiderProfile"("userId");
CREATE INDEX IF NOT EXISTS "RiderProfile_restaurantId_status_idx" ON "RiderProfile"("restaurantId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "RiderLocation_riderId_key" ON "RiderLocation"("riderId");
CREATE INDEX IF NOT EXISTS "RiderLocation_restaurantId_idx" ON "RiderLocation"("restaurantId");
CREATE INDEX IF NOT EXISTS "DeliveryTrackPoint_deliveryId_at_idx" ON "DeliveryTrackPoint"("deliveryId", "at");
CREATE INDEX IF NOT EXISTS "DeliveryTrackPoint_restaurantId_at_idx" ON "DeliveryTrackPoint"("restaurantId", "at");
CREATE INDEX IF NOT EXISTS "RiderCash_riderId_createdAt_idx" ON "RiderCash"("riderId", "createdAt");
CREATE INDEX IF NOT EXISTS "RiderCash_restaurantId_kind_createdAt_idx" ON "RiderCash"("restaurantId", "kind", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "RiderCash_restaurantId_key_key" ON "RiderCash"("restaurantId", "key");
CREATE INDEX IF NOT EXISTS "RiderEarning_riderId_status_idx" ON "RiderEarning"("riderId", "status");
CREATE INDEX IF NOT EXISTS "RiderEarning_restaurantId_createdAt_idx" ON "RiderEarning"("restaurantId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "RiderEarning_restaurantId_key_key" ON "RiderEarning"("restaurantId", "key");
CREATE INDEX IF NOT EXISTS "RiderSettlement_restaurantId_status_createdAt_idx" ON "RiderSettlement"("restaurantId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "RiderSettlement_riderId_createdAt_idx" ON "RiderSettlement"("riderId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "RiderSettlement_restaurantId_number_key" ON "RiderSettlement"("restaurantId", "number");
CREATE UNIQUE INDEX IF NOT EXISTS "RiderSettlement_restaurantId_requestKey_key" ON "RiderSettlement"("restaurantId", "requestKey");
CREATE INDEX IF NOT EXISTS "CustomerAddress_customerId_idx" ON "CustomerAddress"("customerId");
CREATE INDEX IF NOT EXISTS "CustomerAddress_restaurantId_idx" ON "CustomerAddress"("restaurantId");

-- Live updates, when prisma/realtime.sql is installed.
DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regproc('tableos_notify_change') IS NULL THEN RETURN; END IF;
  FOREACH table_name IN ARRAY ARRAY[
    'DemoRides', 'DeliveryConfig', 'DeliveryZone', 'DeliveryJob',
    'DeliveryAssignment', 'DeliveryEvent', 'RiderProfile', 'RiderLocation',
    'RiderSettlement', 'RiderCash', 'RiderEarning'
  ] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER tableos_realtime AFTER INSERT OR UPDATE OR DELETE ON %I
       FOR EACH ROW EXECUTE FUNCTION tableos_notify_change()',
      table_name
    );
  END LOOP;
END;
$$;

COMMIT;
