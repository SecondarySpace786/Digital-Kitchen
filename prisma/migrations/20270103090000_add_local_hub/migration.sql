-- Local Hub: registration, pairing, devices, synchronised operations and their history.
-- It only adds six tables. Nothing that exists is changed.
-- Undo: rollback.sql in this folder.

-- Give up, instead of stalling live traffic, if a table is busy.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';


CREATE TABLE "LocalHub" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "activeFor" TEXT,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "instanceId" TEXT,
    "certificate" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "addresses" TEXT[],
    "port" INTEGER NOT NULL,
    "health" JSONB,
    "lastSeenAt" TIMESTAMP(3),
    "pairedById" TEXT,
    "pairedByName" TEXT NOT NULL,
    "retiredAt" TIMESTAMP(3),
    "retiredByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalHub_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LocalHubPairing" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocalHubPairing_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LocalHubDevice" (
    "hubId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT,
    "status" TEXT NOT NULL,
    "online" BOOLEAN NOT NULL DEFAULT false,
    "appVersion" TEXT,
    "registeredAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedByName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalHubDevice_pkey" PRIMARY KEY ("hubId","id")
);

CREATE TABLE "LocalHubOperation" (
    "restaurantId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT NOT NULL,
    "happenedAt" TIMESTAMP(3) NOT NULL,
    "details" JSONB NOT NULL,
    "problem" TEXT,
    "message" TEXT,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalHubOperation_pkey" PRIMARY KEY ("restaurantId","id")
);

CREATE TABLE "LocalHubEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "byName" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocalHubEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LocalHubSettings" (
    "restaurantId" TEXT NOT NULL,
    "outagePolicy" TEXT NOT NULL DEFAULT 'CONTINUE',
    "outageMinutes" INTEGER NOT NULL DEFAULT 5,
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalHubSettings_pkey" PRIMARY KEY ("restaurantId")
);

CREATE UNIQUE INDEX "LocalHub_activeFor_key" ON "LocalHub"("activeFor");

CREATE UNIQUE INDEX "LocalHub_tokenHash_key" ON "LocalHub"("tokenHash");

CREATE INDEX "LocalHub_restaurantId_createdAt_idx" ON "LocalHub"("restaurantId", "createdAt");

CREATE UNIQUE INDEX "LocalHubPairing_codeHash_key" ON "LocalHubPairing"("codeHash");

CREATE INDEX "LocalHubPairing_restaurantId_createdAt_idx" ON "LocalHubPairing"("restaurantId", "createdAt");

CREATE INDEX "LocalHubDevice_restaurantId_idx" ON "LocalHubDevice"("restaurantId");

CREATE INDEX "LocalHubOperation_restaurantId_status_createdAt_idx" ON "LocalHubOperation"("restaurantId", "status", "createdAt");

CREATE INDEX "LocalHubOperation_hubId_idx" ON "LocalHubOperation"("hubId");

CREATE INDEX "LocalHubEvent_restaurantId_createdAt_idx" ON "LocalHubEvent"("restaurantId", "createdAt");

CREATE INDEX "LocalHubEvent_hubId_idx" ON "LocalHubEvent"("hubId");

ALTER TABLE "LocalHub" ADD CONSTRAINT "LocalHub_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubPairing" ADD CONSTRAINT "LocalHubPairing_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubDevice" ADD CONSTRAINT "LocalHubDevice_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "LocalHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubDevice" ADD CONSTRAINT "LocalHubDevice_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubOperation" ADD CONSTRAINT "LocalHubOperation_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "LocalHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubOperation" ADD CONSTRAINT "LocalHubOperation_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubEvent" ADD CONSTRAINT "LocalHubEvent_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "LocalHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubEvent" ADD CONSTRAINT "LocalHubEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LocalHubSettings" ADD CONSTRAINT "LocalHubSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

