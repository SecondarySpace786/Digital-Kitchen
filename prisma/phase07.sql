-- Phase 07: loyalty ledger, membership, rewards, coupons and marketing automation.
-- Adds 23 tables and one index on "Order". Changes no existing rows. Safe to run twice.
-- Existing balances stay where they are; the app records each one once as an opening balance.
-- Until it is applied, ordering and the existing points rule keep working and the new screens say an update is needed.
-- Apply:  pnpm exec prisma db execute --file prisma/phase07.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase07.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "LoyaltyProgram" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "openedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyProgram_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyProgram_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "MembershipLevel" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#b45309',
    "icon" TEXT NOT NULL DEFAULT 'medal',
    "rank" INTEGER NOT NULL,
    "minSpend" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "minOrders" INTEGER NOT NULL DEFAULT 0,
    "minPoints" INTEGER NOT NULL DEFAULT 0,
    "multiplier" DECIMAL(4,2) NOT NULL DEFAULT 1,
    "discountPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "birthdayPoints" INTEGER NOT NULL DEFAULT 0,
    "benefits" JSONB NOT NULL DEFAULT '[]',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipLevel_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MembershipLevel_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Membership" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "cardToken" TEXT NOT NULL,
    "referralCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "statusReason" TEXT,
    "levelId" TEXT,
    "levelSince" TIMESTAMP(3),
    "levelUntil" TIMESTAMP(3),
    "levelLocked" BOOLEAN NOT NULL DEFAULT false,
    "birthMonth" INTEGER,
    "birthDay" INTEGER,
    "anniversaryMonth" INTEGER,
    "anniversaryDay" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'ORDER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Membership_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Membership_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "MembershipEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fromLevel" TEXT,
    "toLevel" TEXT,
    "reason" TEXT,
    "actorName" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MembershipEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MembershipEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "LoyaltyEntry" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "balanceBefore" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "orderId" TEXT,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyEntry_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LoyaltyEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LoyaltyEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LoyaltyTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "LoyaltyReward" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "type" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "minOrder" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "levelIds" JSONB NOT NULL DEFAULT '[]',
    "channels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "quantity" INTEGER,
    "claimed" INTEGER NOT NULL DEFAULT 0,
    "perCustomer" INTEGER,
    "validDays" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyReward_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyReward_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "LoyaltyOffer" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'COUPON',
    "code" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "minOrder" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "firstOrderOnly" BOOLEAN NOT NULL DEFAULT false,
    "birthdayOnly" BOOLEAN NOT NULL DEFAULT false,
    "levelIds" JSONB NOT NULL DEFAULT '[]',
    "customerIds" JSONB NOT NULL DEFAULT '[]',
    "channels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "window" JSONB,
    "usageLimit" INTEGER,
    "perCustomer" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyOffer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyOffer_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "LoyaltyPurchase" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "counts" BOOLEAN NOT NULL DEFAULT true,
    "completedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyPurchase_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyPurchase_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LoyaltyPurchase_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Voucher" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "points" INTEGER NOT NULL DEFAULT 0,
    "minOrder" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "channels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "orderId" TEXT,
    "issuedByName" TEXT NOT NULL DEFAULT 'System',
    "expiresAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Voucher_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Voucher_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Voucher_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "OrderBenefit" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT,
    "kind" TEXT NOT NULL,
    "refId" TEXT NOT NULL DEFAULT '',
    "label" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "delivery" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'HELD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderBenefit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrderBenefit_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderBenefit_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "StampCard" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'QUANTITY',
    "target" INTEGER NOT NULL,
    "productIds" JSONB NOT NULL DEFAULT '[]',
    "categoryIds" JSONB NOT NULL DEFAULT '[]',
    "minOrder" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "reward" JSONB NOT NULL,
    "validDays" INTEGER,
    "rewardDays" INTEGER NOT NULL DEFAULT 30,
    "repeatable" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StampCard_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StampCard_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Referral" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "refereeId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'JOINED',
    "orderId" TEXT,
    "qualifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Referral_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Referral_refereeId_fkey" FOREIGN KEY ("refereeId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "MarketingConsent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "source" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingConsent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MarketingConsent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingConsent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "MarketingConsentEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingConsentEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MarketingConsentEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingConsentEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "CustomerSegment" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "rules" JSONB NOT NULL,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerSegment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerSegment_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "MessageTemplate" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MessageTemplate_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Campaign" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'PROMOTION',
    "description" TEXT,
    "objective" TEXT,
    "audience" JSONB NOT NULL,
    "channels" TEXT[],
    "content" JSONB NOT NULL,
    "offerId" TEXT,
    "designId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "statusNote" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "repeat" TEXT,
    "round" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL,
    "approvedByName" TEXT,
    "approvedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Campaign_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Automation" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "value" INTEGER,
    "conditions" JSONB NOT NULL DEFAULT '{}',
    "actions" JSONB NOT NULL,
    "repeat" TEXT NOT NULL DEFAULT 'ONCE',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdByName" TEXT,
    "activeSince" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Automation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Automation_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "LoyaltyEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "orderId" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "processedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LoyaltyEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "MarketingMessage" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "ctaLabel" TEXT,
    "ctaUrl" TEXT,
    "imageUrl" TEXT,
    "offerId" TEXT,
    "campaignId" TEXT,
    "automationId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "statusNote" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MarketingMessage_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingMessage_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "LoyaltyJob" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "leaseUntil" TIMESTAMP(3),
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastResult" JSONB,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LoyaltyJob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoyaltyJob_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "StampEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "stamps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StampEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StampEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StampEvent_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "StampCard"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StampEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "AutomationRun" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AutomationRun_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AutomationRun_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AutomationRun_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyProgram_restaurantId_key" ON "LoyaltyProgram"("restaurantId");
CREATE INDEX IF NOT EXISTS "MembershipLevel_restaurantId_rank_idx" ON "MembershipLevel"("restaurantId", "rank");
CREATE UNIQUE INDEX IF NOT EXISTS "MembershipLevel_restaurantId_name_key" ON "MembershipLevel"("restaurantId", "name");
CREATE UNIQUE INDEX IF NOT EXISTS "Membership_customerId_key" ON "Membership"("customerId");
CREATE UNIQUE INDEX IF NOT EXISTS "Membership_cardToken_key" ON "Membership"("cardToken");
CREATE INDEX IF NOT EXISTS "Membership_restaurantId_levelId_idx" ON "Membership"("restaurantId", "levelId");
CREATE INDEX IF NOT EXISTS "Membership_restaurantId_joinedAt_idx" ON "Membership"("restaurantId", "joinedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "Membership_restaurantId_number_key" ON "Membership"("restaurantId", "number");
CREATE UNIQUE INDEX IF NOT EXISTS "Membership_restaurantId_referralCode_key" ON "Membership"("restaurantId", "referralCode");
CREATE INDEX IF NOT EXISTS "MembershipEvent_restaurantId_createdAt_idx" ON "MembershipEvent"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "MembershipEvent_customerId_createdAt_idx" ON "MembershipEvent"("customerId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyEntry_transactionId_key" ON "LoyaltyEntry"("transactionId");
CREATE INDEX IF NOT EXISTS "LoyaltyEntry_restaurantId_createdAt_idx" ON "LoyaltyEntry"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "LoyaltyEntry_customerId_createdAt_idx" ON "LoyaltyEntry"("customerId", "createdAt");
CREATE INDEX IF NOT EXISTS "LoyaltyEntry_restaurantId_expiresAt_idx" ON "LoyaltyEntry"("restaurantId", "expiresAt");
CREATE INDEX IF NOT EXISTS "LoyaltyEntry_orderId_idx" ON "LoyaltyEntry"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyEntry_restaurantId_key_key" ON "LoyaltyEntry"("restaurantId", "key");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyReward_restaurantId_name_key" ON "LoyaltyReward"("restaurantId", "name");
CREATE INDEX IF NOT EXISTS "LoyaltyOffer_restaurantId_kind_isActive_idx" ON "LoyaltyOffer"("restaurantId", "kind", "isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyOffer_restaurantId_code_key" ON "LoyaltyOffer"("restaurantId", "code");
CREATE INDEX IF NOT EXISTS "LoyaltyPurchase_restaurantId_completedAt_idx" ON "LoyaltyPurchase"("restaurantId", "completedAt");
CREATE INDEX IF NOT EXISTS "LoyaltyPurchase_customerId_completedAt_idx" ON "LoyaltyPurchase"("customerId", "completedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyPurchase_orderId_customerId_key" ON "LoyaltyPurchase"("orderId", "customerId");
CREATE INDEX IF NOT EXISTS "Voucher_customerId_status_idx" ON "Voucher"("customerId", "status");
CREATE INDEX IF NOT EXISTS "Voucher_restaurantId_status_expiresAt_idx" ON "Voucher"("restaurantId", "status", "expiresAt");
CREATE INDEX IF NOT EXISTS "Voucher_orderId_idx" ON "Voucher"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "Voucher_restaurantId_key_key" ON "Voucher"("restaurantId", "key");
CREATE INDEX IF NOT EXISTS "OrderBenefit_restaurantId_kind_refId_status_idx" ON "OrderBenefit"("restaurantId", "kind", "refId", "status");
CREATE INDEX IF NOT EXISTS "OrderBenefit_restaurantId_createdAt_idx" ON "OrderBenefit"("restaurantId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "OrderBenefit_orderId_kind_refId_key" ON "OrderBenefit"("orderId", "kind", "refId");
CREATE UNIQUE INDEX IF NOT EXISTS "StampCard_restaurantId_name_key" ON "StampCard"("restaurantId", "name");
CREATE INDEX IF NOT EXISTS "StampEvent_restaurantId_idx" ON "StampEvent"("restaurantId");
CREATE INDEX IF NOT EXISTS "StampEvent_customerId_idx" ON "StampEvent"("customerId");
CREATE UNIQUE INDEX IF NOT EXISTS "StampEvent_cardId_customerId_orderId_key" ON "StampEvent"("cardId", "customerId", "orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "Referral_refereeId_key" ON "Referral"("refereeId");
CREATE INDEX IF NOT EXISTS "Referral_restaurantId_createdAt_idx" ON "Referral"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Referral_referrerId_idx" ON "Referral"("referrerId");
CREATE INDEX IF NOT EXISTS "MarketingConsent_restaurantId_channel_granted_idx" ON "MarketingConsent"("restaurantId", "channel", "granted");
CREATE UNIQUE INDEX IF NOT EXISTS "MarketingConsent_customerId_channel_key" ON "MarketingConsent"("customerId", "channel");
CREATE INDEX IF NOT EXISTS "MarketingConsentEvent_customerId_createdAt_idx" ON "MarketingConsentEvent"("customerId", "createdAt");
CREATE INDEX IF NOT EXISTS "MarketingConsentEvent_restaurantId_idx" ON "MarketingConsentEvent"("restaurantId");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerSegment_restaurantId_name_key" ON "CustomerSegment"("restaurantId", "name");
CREATE UNIQUE INDEX IF NOT EXISTS "MessageTemplate_restaurantId_name_key" ON "MessageTemplate"("restaurantId", "name");
CREATE INDEX IF NOT EXISTS "Campaign_restaurantId_status_scheduledAt_idx" ON "Campaign"("restaurantId", "status", "scheduledAt");
CREATE UNIQUE INDEX IF NOT EXISTS "Automation_restaurantId_name_key" ON "Automation"("restaurantId", "name");
CREATE INDEX IF NOT EXISTS "LoyaltyEvent_restaurantId_processedAt_createdAt_idx" ON "LoyaltyEvent"("restaurantId", "processedAt", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyEvent_restaurantId_key_key" ON "LoyaltyEvent"("restaurantId", "key");
CREATE INDEX IF NOT EXISTS "AutomationRun_restaurantId_createdAt_idx" ON "AutomationRun"("restaurantId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "AutomationRun_automationId_key_key" ON "AutomationRun"("automationId", "key");
CREATE INDEX IF NOT EXISTS "MarketingMessage_restaurantId_status_dueAt_idx" ON "MarketingMessage"("restaurantId", "status", "dueAt");
CREATE INDEX IF NOT EXISTS "MarketingMessage_campaignId_status_idx" ON "MarketingMessage"("campaignId", "status");
CREATE INDEX IF NOT EXISTS "MarketingMessage_customerId_sentAt_idx" ON "MarketingMessage"("customerId", "sentAt");
CREATE UNIQUE INDEX IF NOT EXISTS "MarketingMessage_restaurantId_key_key" ON "MarketingMessage"("restaurantId", "key");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyJob_restaurantId_name_key" ON "LoyaltyJob"("restaurantId", "name");
CREATE INDEX IF NOT EXISTS "Order_customerId_idx" ON "Order"("customerId");

-- Live updates, when prisma/realtime.sql is installed.
DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regproc('tableos_notify_change') IS NULL THEN RETURN; END IF;
  FOREACH table_name IN ARRAY ARRAY[
    'LoyaltyProgram', 'MembershipLevel', 'Membership', 'LoyaltyReward',
    'LoyaltyOffer', 'Voucher', 'StampCard', 'StampEvent',
    'Referral', 'MarketingConsent', 'CustomerSegment', 'MessageTemplate',
    'Campaign', 'Automation', 'AutomationRun', 'MarketingMessage'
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
