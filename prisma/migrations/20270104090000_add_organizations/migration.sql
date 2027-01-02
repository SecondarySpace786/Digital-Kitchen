-- Organizations: head office, branches, warehouses, access, transfers, shared menus and shared customers.
-- It adds 17 tables and fills three of them. No existing table, row or id is changed.
-- Every restaurant becomes the main branch of an organization of its own. Restaurants are never joined here.
-- Undo: rollback.sql in this folder.

-- Give up, instead of stalling live traffic, if a table is busy.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logoUrl" TEXT,
    "currency" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Branch" (
    "restaurantId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'BRANCH',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "statusNote" TEXT,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "city" TEXT,
    "province" TEXT,
    "country" TEXT,
    "region" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "mapUrl" TEXT,
    "opensOn" TIMESTAMP(3),
    "managerId" TEXT,
    "whatsapp" TEXT,
    "ntn" TEXT,
    "holidays" JSONB NOT NULL DEFAULT '[]',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("restaurantId")
);

CREATE TABLE "OrganizationGrant" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'BRANCHES',
    "branchIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "region" TEXT,
    "permissions" JSONB NOT NULL DEFAULT '{}',
    "endsAt" TIMESTAMP(3),
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" TEXT,
    "createdBy" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationGrant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "kind" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "refId" TEXT,
    "details" JSONB,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationAlert" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "kind" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'warning',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "href" TEXT,
    "details" JSONB,
    "seenBy" TEXT,
    "seenAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationAlert_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SharedRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "published" JSONB NOT NULL DEFAULT '{}',
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SharedRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MenuUpdate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "branchIds" TEXT[],
    "input" JSONB NOT NULL,
    "changes" JSONB NOT NULL DEFAULT '[]',
    "applyAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdById" TEXT,
    "createdBy" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MenuUpdate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StockTransfer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT,
    "notes" TEXT,
    "neededBy" TIMESTAMP(3),
    "expectedAt" TIMESTAMP(3),
    "driver" TEXT,
    "vehicle" TEXT,
    "transportCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "requestedById" TEXT,
    "requestedBy" TEXT NOT NULL DEFAULT 'System',
    "approvedById" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "dispatchedById" TEXT,
    "dispatchedBy" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "receivedBy" TEXT,
    "receivedAt" TIMESTAMP(3),
    "completedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StockTransferItem" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "fromIngredientId" TEXT NOT NULL,
    "toIngredientId" TEXT,
    "name" TEXT NOT NULL,
    "sku" TEXT,
    "unit" TEXT NOT NULL,
    "requested" DECIMAL(14,3) NOT NULL,
    "approved" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "dispatched" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "received" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "damaged" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "missing" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "returned" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unitCost" DECIMAL(14,6) NOT NULL DEFAULT 0,
    "lots" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT,

    CONSTRAINT "StockTransferItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StockTransferEvent" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "requestKey" TEXT,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "details" JSONB,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockTransferEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PurchaseRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "neededBy" TIMESTAMP(3),
    "note" TEXT,
    "requestedById" TEXT,
    "requestedBy" TEXT NOT NULL DEFAULT 'System',
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "purchaseOrderId" TEXT,
    "buyerId" TEXT,
    "transferId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PurchaseRequestItem" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "approved" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "purchaseOrderItemId" TEXT,

    CONSTRAINT "PurchaseRequestItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BranchFundsTransfer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "received" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "fromAccount" TEXT NOT NULL,
    "toAccount" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "purpose" TEXT NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "requestedById" TEXT,
    "requestedBy" TEXT NOT NULL DEFAULT 'System',
    "approvedBy" TEXT,
    "sentAt" TIMESTAMP(3),
    "receivedBy" TEXT,
    "receivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BranchFundsTransfer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BranchEntry" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "counterpartId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "refNumber" TEXT NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "accountCode" TEXT,
    "createdBy" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BranchEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationCustomer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationCustomer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationCustomerLink" (
    "customerId" TEXT NOT NULL,
    "organizationCustomerId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "provedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationCustomerLink_pkey" PRIMARY KEY ("customerId")
);

CREATE TABLE "StaffMove" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userName" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "fromName" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "toName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DONE',
    "effectiveOn" TIMESTAMP(3) NOT NULL,
    "role" TEXT NOT NULL,
    "note" TEXT,
    "createdBy" TEXT NOT NULL DEFAULT 'System',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "StaffMove_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

CREATE INDEX "Branch_organizationId_status_idx" ON "Branch"("organizationId", "status");

CREATE UNIQUE INDEX "Branch_organizationId_code_key" ON "Branch"("organizationId", "code");

CREATE INDEX "OrganizationGrant_userId_revokedAt_idx" ON "OrganizationGrant"("userId", "revokedAt");

CREATE INDEX "OrganizationGrant_organizationId_revokedAt_idx" ON "OrganizationGrant"("organizationId", "revokedAt");

CREATE INDEX "OrganizationEvent_organizationId_createdAt_idx" ON "OrganizationEvent"("organizationId", "createdAt");

CREATE INDEX "OrganizationEvent_organizationId_branchId_createdAt_idx" ON "OrganizationEvent"("organizationId", "branchId", "createdAt");

CREATE INDEX "OrganizationAlert_organizationId_endedAt_createdAt_idx" ON "OrganizationAlert"("organizationId", "endedAt", "createdAt");

CREATE UNIQUE INDEX "OrganizationAlert_organizationId_dedupeKey_key" ON "OrganizationAlert"("organizationId", "dedupeKey");

CREATE INDEX "SharedRecord_organizationId_kind_idx" ON "SharedRecord"("organizationId", "kind");

CREATE UNIQUE INDEX "SharedRecord_kind_sourceId_restaurantId_key" ON "SharedRecord"("kind", "sourceId", "restaurantId");

CREATE UNIQUE INDEX "SharedRecord_kind_targetId_key" ON "SharedRecord"("kind", "targetId");

CREATE INDEX "MenuUpdate_organizationId_createdAt_idx" ON "MenuUpdate"("organizationId", "createdAt");

CREATE INDEX "MenuUpdate_status_applyAt_idx" ON "MenuUpdate"("status", "applyAt");

CREATE INDEX "StockTransfer_organizationId_status_createdAt_idx" ON "StockTransfer"("organizationId", "status", "createdAt");

CREATE INDEX "StockTransfer_fromId_status_idx" ON "StockTransfer"("fromId", "status");

CREATE INDEX "StockTransfer_toId_status_idx" ON "StockTransfer"("toId", "status");

CREATE UNIQUE INDEX "StockTransfer_organizationId_number_key" ON "StockTransfer"("organizationId", "number");

CREATE INDEX "StockTransferItem_transferId_idx" ON "StockTransferItem"("transferId");

CREATE INDEX "StockTransferItem_fromIngredientId_idx" ON "StockTransferItem"("fromIngredientId");

CREATE INDEX "StockTransferEvent_transferId_createdAt_idx" ON "StockTransferEvent"("transferId", "createdAt");

CREATE UNIQUE INDEX "StockTransferEvent_transferId_requestKey_key" ON "StockTransferEvent"("transferId", "requestKey");

CREATE INDEX "PurchaseRequest_organizationId_status_createdAt_idx" ON "PurchaseRequest"("organizationId", "status", "createdAt");

CREATE INDEX "PurchaseRequest_restaurantId_createdAt_idx" ON "PurchaseRequest"("restaurantId", "createdAt");

CREATE INDEX "PurchaseRequest_purchaseOrderId_idx" ON "PurchaseRequest"("purchaseOrderId");

CREATE UNIQUE INDEX "PurchaseRequest_organizationId_number_key" ON "PurchaseRequest"("organizationId", "number");

CREATE INDEX "PurchaseRequestItem_requestId_idx" ON "PurchaseRequestItem"("requestId");

CREATE INDEX "PurchaseRequestItem_purchaseOrderItemId_idx" ON "PurchaseRequestItem"("purchaseOrderItemId");

CREATE INDEX "BranchFundsTransfer_organizationId_status_createdAt_idx" ON "BranchFundsTransfer"("organizationId", "status", "createdAt");

CREATE UNIQUE INDEX "BranchFundsTransfer_organizationId_number_key" ON "BranchFundsTransfer"("organizationId", "number");

CREATE UNIQUE INDEX "BranchEntry_key_key" ON "BranchEntry"("key");

CREATE INDEX "BranchEntry_restaurantId_createdAt_idx" ON "BranchEntry"("restaurantId", "createdAt");

CREATE INDEX "BranchEntry_organizationId_createdAt_idx" ON "BranchEntry"("organizationId", "createdAt");

CREATE INDEX "BranchEntry_refId_idx" ON "BranchEntry"("refId");

CREATE UNIQUE INDEX "OrganizationCustomer_organizationId_phone_key" ON "OrganizationCustomer"("organizationId", "phone");

CREATE UNIQUE INDEX "OrganizationCustomer_organizationId_email_key" ON "OrganizationCustomer"("organizationId", "email");

CREATE INDEX "OrganizationCustomerLink_restaurantId_idx" ON "OrganizationCustomerLink"("restaurantId");

CREATE UNIQUE INDEX "OrganizationCustomerLink_organizationCustomerId_restaurantI_key" ON "OrganizationCustomerLink"("organizationCustomerId", "restaurantId");

CREATE INDEX "StaffMove_organizationId_createdAt_idx" ON "StaffMove"("organizationId", "createdAt");

CREATE INDEX "StaffMove_status_effectiveOn_idx" ON "StaffMove"("status", "effectiveOn");

CREATE INDEX "StaffMove_userId_idx" ON "StaffMove"("userId");

ALTER TABLE "Branch" ADD CONSTRAINT "Branch_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Branch" ADD CONSTRAINT "Branch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationGrant" ADD CONSTRAINT "OrganizationGrant_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationGrant" ADD CONSTRAINT "OrganizationGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationEvent" ADD CONSTRAINT "OrganizationEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationAlert" ADD CONSTRAINT "OrganizationAlert_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SharedRecord" ADD CONSTRAINT "SharedRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SharedRecord" ADD CONSTRAINT "SharedRecord_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MenuUpdate" ADD CONSTRAINT "MenuUpdate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StockTransferEvent" ADD CONSTRAINT "StockTransferEvent_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PurchaseRequestItem" ADD CONSTRAINT "PurchaseRequestItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BranchFundsTransfer" ADD CONSTRAINT "BranchFundsTransfer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BranchFundsTransfer" ADD CONSTRAINT "BranchFundsTransfer_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BranchFundsTransfer" ADD CONSTRAINT "BranchFundsTransfer_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BranchEntry" ADD CONSTRAINT "BranchEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BranchEntry" ADD CONSTRAINT "BranchEntry_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BranchEntry" ADD CONSTRAINT "BranchEntry_counterpartId_fkey" FOREIGN KEY ("counterpartId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationCustomer" ADD CONSTRAINT "OrganizationCustomer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationCustomerLink" ADD CONSTRAINT "OrganizationCustomerLink_organizationCustomerId_fkey" FOREIGN KEY ("organizationCustomerId") REFERENCES "OrganizationCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationCustomerLink" ADD CONSTRAINT "OrganizationCustomerLink_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationCustomerLink" ADD CONSTRAINT "OrganizationCustomerLink_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Branch"("restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StaffMove" ADD CONSTRAINT "StaffMove_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Each existing restaurant gets its own organization, and is its main branch.
INSERT INTO "Organization" ("id", "name", "slug", "logoUrl", "currency", "timezone", "updatedAt")
SELECT 'org_' || r."id", r."name", r."slug", r."logoUrl", r."currency", r."timezone", CURRENT_TIMESTAMP
FROM "Restaurant" r
ON CONFLICT DO NOTHING;

INSERT INTO "Branch" ("restaurantId", "organizationId", "code", "status", "isMain", "updatedAt")
SELECT r."id", 'org_' || r."id",
       rpad(upper(left(regexp_replace(lower(r."slug"), '[^a-z]', '', 'g'), 3)), 3, 'X') || '-01',
       CASE WHEN r."isActive" THEN 'ACTIVE' ELSE 'SUSPENDED' END, true, CURRENT_TIMESTAMP
FROM "Restaurant" r
ON CONFLICT DO NOTHING;

-- Owners keep everything they could do, and may now add branches.
INSERT INTO "OrganizationGrant" ("id", "organizationId", "userId", "role", "scope", "updatedAt")
SELECT 'grant_' || u."id", 'org_' || u."restaurantId", u."id", 'ORGANIZATION_OWNER', 'ALL', CURRENT_TIMESTAMP
FROM "User" u
WHERE u."role" = 'OWNER' AND u."restaurantId" IS NOT NULL
ON CONFLICT DO NOTHING;

-- Real-time change signals, the same as prisma/realtime.sql. The function exists only where that file was applied.
DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regproc('tableos_notify_change') IS NULL THEN RETURN; END IF;
  FOREACH table_name IN ARRAY ARRAY['Branch', 'BranchEntry', 'PurchaseRequest'] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER tableos_realtime AFTER INSERT OR UPDATE OR DELETE ON %I
       FOR EACH ROW EXECUTE FUNCTION tableos_notify_change()',
      table_name
    );
  END LOOP;
END;
$$;
