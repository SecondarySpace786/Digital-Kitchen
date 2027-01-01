-- Brings a database from the baseline to the current schema: 73 tables, their indexes and links,
-- 13 indexes on existing tables, and the real-time triggers.
-- It only adds. No existing column, row, link or type is changed or removed.
-- Everything below is one transaction: it either all applies or nothing does.
-- Parts that were already added by hand are skipped, so a half-updated database is completed.
-- Undo: rollback.sql in this folder.

-- Give up, instead of stalling live traffic, if a table is busy.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Sidebar favourites

CREATE TABLE IF NOT EXISTS "NavigationPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "favourites" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NavigationPreference_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NavigationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NavigationPreference_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "NavigationPreference_userId_restaurantId_key" ON "NavigationPreference"("userId", "restaurantId");
CREATE INDEX IF NOT EXISTS "NavigationPreference_restaurantId_idx" ON "NavigationPreference"("restaurantId");

-- Customer experience, complaints and service recovery

CREATE TABLE IF NOT EXISTS "GuestParticipant" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "guestKey" TEXT,
    "name" TEXT NOT NULL,
    "isOrganizer" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "customerId" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "GuestParticipant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GuestParticipant_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GuestParticipant_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DiningSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "SharedCartItem" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "isShared" BOOLEAN NOT NULL DEFAULT false,
    "sharedWith" JSONB NOT NULL DEFAULT '[]',
    "selection" JSONB NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SharedCartItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SharedCartItem_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SharedCartItem_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DiningSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "OrderItemShare" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "participantId" TEXT,
    "isShared" BOOLEAN NOT NULL DEFAULT false,
    "sharedWith" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "OrderItemShare_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrderItemShare_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderItemShare_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "PaymentShare" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "payerKey" TEXT,
    "participantId" TEXT,
    "ways" INTEGER,
    "itemAmounts" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentShare_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentShare_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentShare_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "PaymentRefund" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "recoveryId" TEXT,
    "amount" DECIMAL(10,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentRefund_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ServiceRequestDetail" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "serviceRequestId" TEXT NOT NULL,
    "sessionId" TEXT,
    "guestKey" TEXT,
    "kind" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'REQUESTED',
    "acknowledgedAt" TIMESTAMP(3),
    "onTheWayAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceRequestDetail_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ServiceRequestDetail_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServiceRequestDetail_serviceRequestId_fkey" FOREIGN KEY ("serviceRequestId") REFERENCES "ServiceRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ContactVerification" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'EMAIL',
    "contact" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactVerification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ContactVerification_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "CustomerSession" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT,
    "channel" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "remembered" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerSession_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CustomerSession_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReviewScreening" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "method" TEXT,
    "confidence" INTEGER NOT NULL DEFAULT 0,
    "categories" JSONB NOT NULL DEFAULT '[]',
    "title" TEXT,
    "summary" TEXT,
    "priority" TEXT,
    "dishName" TEXT,
    "reassess" BOOLEAN NOT NULL DEFAULT false,
    "guestKey" TEXT,
    "sessionId" TEXT,
    "guestName" TEXT,
    "textHash" TEXT NOT NULL DEFAULT '',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewScreening_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReviewScreening_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReviewScreening_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "CustomerPreference" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "language" TEXT,
    "allergies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "diets" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "favourites" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerPreference_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerPreference_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CustomerPreference_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "CustomerRecognition" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "contextType" TEXT NOT NULL,
    "contextId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "label" TEXT,
    "sessionId" TEXT,
    "orderId" TEXT,
    "deliveryId" TEXT,
    "bookingId" TEXT,
    "customerId" TEXT,
    "candidates" JSONB NOT NULL DEFAULT '[]',
    "confidence" TEXT NOT NULL,
    "matchedBy" TEXT NOT NULL,
    "confirmedBy" TEXT,
    "acknowledgedBy" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerRecognition_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerRecognition_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ComplaintCategory" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplaintCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ComplaintCategory_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Complaint" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "categoryGroup" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "source" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "publicResponse" TEXT,
    "customerId" TEXT,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "identityVerified" BOOLEAN NOT NULL DEFAULT false,
    "guestKey" TEXT,
    "sessionId" TEXT,
    "tableId" TEXT,
    "zone" TEXT,
    "orderId" TEXT,
    "deliveryId" TEXT,
    "bookingId" TEXT,
    "menuItemId" TEXT,
    "dishName" TEXT,
    "stationId" TEXT,
    "assignedToId" TEXT,
    "managerId" TEXT,
    "dueAt" TIMESTAMP(3),
    "firstResponseAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "reopenedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "satisfaction" TEXT,
    "escalation" TEXT NOT NULL DEFAULT 'NONE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "reviewId" TEXT,
    "reviewRating" INTEGER,
    "detectedBy" TEXT,
    "alsoCategories" JSONB NOT NULL DEFAULT '[]',
    "waiterId" TEXT,
    "onHold" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Complaint_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Complaint_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "StaffAlert" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "audience" TEXT[],
    "userId" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'warning',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "complaintId" TEXT,
    "contextId" TEXT,
    "readBy" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffAlert_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StaffAlert_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ComplaintEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "data" JSONB,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplaintEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ComplaintEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ComplaintEvent_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ComplaintAttachment" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplaintAttachment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ComplaintAttachment_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ComplaintAttachment_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ServiceRecovery" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "customerId" TEXT,
    "type" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "value" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "percent" DECIMAL(5,2),
    "adjustment" JSONB,
    "menuItemId" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "orderId" TEXT,
    "paymentId" TEXT,
    "resultOrderId" TEXT,
    "assignedToId" TEXT,
    "requestedById" TEXT,
    "requestedByName" TEXT NOT NULL,
    "reviewedByName" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceRecovery_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ServiceRecovery_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServiceRecovery_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ComplaintFollowUp" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "assignedToId" TEXT,
    "note" TEXT,
    "outcome" TEXT,
    "outcomeNote" TEXT,
    "completedAt" TIMESTAMP(3),
    "completedBy" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplaintFollowUp_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ComplaintFollowUp_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ComplaintFollowUp_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GuestParticipant_restaurantId_idx" ON "GuestParticipant"("restaurantId");
CREATE UNIQUE INDEX IF NOT EXISTS "GuestParticipant_sessionId_guestKey_key" ON "GuestParticipant"("sessionId", "guestKey");
CREATE INDEX IF NOT EXISTS "SharedCartItem_sessionId_idx" ON "SharedCartItem"("sessionId");
CREATE INDEX IF NOT EXISTS "SharedCartItem_restaurantId_idx" ON "SharedCartItem"("restaurantId");
CREATE UNIQUE INDEX IF NOT EXISTS "OrderItemShare_orderItemId_key" ON "OrderItemShare"("orderItemId");
CREATE INDEX IF NOT EXISTS "OrderItemShare_orderId_idx" ON "OrderItemShare"("orderId");
CREATE INDEX IF NOT EXISTS "OrderItemShare_restaurantId_idx" ON "OrderItemShare"("restaurantId");
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentShare_paymentId_key" ON "PaymentShare"("paymentId");
CREATE INDEX IF NOT EXISTS "PaymentShare_orderId_idx" ON "PaymentShare"("orderId");
CREATE INDEX IF NOT EXISTS "PaymentShare_restaurantId_idx" ON "PaymentShare"("restaurantId");
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentRefund_recoveryId_key" ON "PaymentRefund"("recoveryId");
CREATE INDEX IF NOT EXISTS "PaymentRefund_paymentId_idx" ON "PaymentRefund"("paymentId");
CREATE INDEX IF NOT EXISTS "PaymentRefund_restaurantId_createdAt_idx" ON "PaymentRefund"("restaurantId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ServiceRequestDetail_serviceRequestId_key" ON "ServiceRequestDetail"("serviceRequestId");
CREATE INDEX IF NOT EXISTS "ServiceRequestDetail_restaurantId_createdAt_idx" ON "ServiceRequestDetail"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "ServiceRequestDetail_sessionId_idx" ON "ServiceRequestDetail"("sessionId");
CREATE INDEX IF NOT EXISTS "ContactVerification_restaurantId_contact_idx" ON "ContactVerification"("restaurantId", "contact");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerSession_tokenHash_key" ON "CustomerSession"("tokenHash");
CREATE INDEX IF NOT EXISTS "CustomerSession_restaurantId_customerId_idx" ON "CustomerSession"("restaurantId", "customerId");
CREATE UNIQUE INDEX IF NOT EXISTS "ReviewScreening_reviewId_key" ON "ReviewScreening"("reviewId");
CREATE INDEX IF NOT EXISTS "ReviewScreening_restaurantId_status_idx" ON "ReviewScreening"("restaurantId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerPreference_customerId_key" ON "CustomerPreference"("customerId");
CREATE INDEX IF NOT EXISTS "CustomerPreference_restaurantId_idx" ON "CustomerPreference"("restaurantId");
CREATE INDEX IF NOT EXISTS "CustomerRecognition_restaurantId_customerId_createdAt_idx" ON "CustomerRecognition"("restaurantId", "customerId", "createdAt");
CREATE INDEX IF NOT EXISTS "CustomerRecognition_restaurantId_createdAt_idx" ON "CustomerRecognition"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "CustomerRecognition_sessionId_idx" ON "CustomerRecognition"("sessionId");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerRecognition_restaurantId_contextType_contextId_key" ON "CustomerRecognition"("restaurantId", "contextType", "contextId");
CREATE UNIQUE INDEX IF NOT EXISTS "ComplaintCategory_restaurantId_name_key" ON "ComplaintCategory"("restaurantId", "name");
CREATE UNIQUE INDEX IF NOT EXISTS "Complaint_reviewId_key" ON "Complaint"("reviewId");
CREATE INDEX IF NOT EXISTS "Complaint_restaurantId_status_createdAt_idx" ON "Complaint"("restaurantId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "Complaint_restaurantId_createdAt_idx" ON "Complaint"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "Complaint_restaurantId_customerId_idx" ON "Complaint"("restaurantId", "customerId");
CREATE INDEX IF NOT EXISTS "Complaint_restaurantId_guestKey_idx" ON "Complaint"("restaurantId", "guestKey");
CREATE UNIQUE INDEX IF NOT EXISTS "Complaint_restaurantId_reference_key" ON "Complaint"("restaurantId", "reference");
CREATE INDEX IF NOT EXISTS "ComplaintEvent_complaintId_createdAt_idx" ON "ComplaintEvent"("complaintId", "createdAt");
CREATE INDEX IF NOT EXISTS "ComplaintEvent_restaurantId_idx" ON "ComplaintEvent"("restaurantId");
CREATE INDEX IF NOT EXISTS "ComplaintAttachment_complaintId_idx" ON "ComplaintAttachment"("complaintId");
CREATE INDEX IF NOT EXISTS "ComplaintAttachment_restaurantId_idx" ON "ComplaintAttachment"("restaurantId");
CREATE INDEX IF NOT EXISTS "ServiceRecovery_complaintId_idx" ON "ServiceRecovery"("complaintId");
CREATE INDEX IF NOT EXISTS "ServiceRecovery_restaurantId_status_idx" ON "ServiceRecovery"("restaurantId", "status");
CREATE INDEX IF NOT EXISTS "ComplaintFollowUp_complaintId_idx" ON "ComplaintFollowUp"("complaintId");
CREATE INDEX IF NOT EXISTS "ComplaintFollowUp_restaurantId_completedAt_dueAt_idx" ON "ComplaintFollowUp"("restaurantId", "completedAt", "dueAt");
CREATE INDEX IF NOT EXISTS "StaffAlert_restaurantId_endedAt_createdAt_idx" ON "StaffAlert"("restaurantId", "endedAt", "createdAt");
CREATE INDEX IF NOT EXISTS "StaffAlert_complaintId_idx" ON "StaffAlert"("complaintId");
CREATE UNIQUE INDEX IF NOT EXISTS "StaffAlert_restaurantId_dedupeKey_key" ON "StaffAlert"("restaurantId", "dedupeKey");

-- Loyalty and marketing automation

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

-- Delivery and riders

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

-- Business intelligence and analytics

CREATE TABLE IF NOT EXISTS "AnalyticsSettings" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AnalyticsSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "SavedReport" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SavedReport_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "BusinessTarget" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "startDay" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessTarget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BusinessTarget_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "SavedScenario" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedScenario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SavedScenario_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "BusinessAlert" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "advice" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'NUMBER',
    "current" DECIMAL(14,2) NOT NULL,
    "comparison" DECIMAL(14,2),
    "day" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessAlert_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BusinessAlert_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReportSchedule" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "hour" INTEGER NOT NULL DEFAULT 8,
    "weekday" INTEGER NOT NULL DEFAULT 1,
    "monthDay" INTEGER NOT NULL DEFAULT 1,
    "sections" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "channels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recipientIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "pausedReason" TEXT,
    "nextRunAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportSchedule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReportSchedule_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReportRun" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "periodFrom" TEXT NOT NULL,
    "periodTo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "results" JSONB NOT NULL DEFAULT '[]',
    "error" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "nextTryAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReportRun_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReportRun_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "ReportSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReportExport" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "report" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "periodFrom" TEXT NOT NULL,
    "periodTo" TEXT NOT NULL,
    "rows" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT,
    "userName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportExport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReportExport_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "AnalyticsSettings_restaurantId_key" ON "AnalyticsSettings"("restaurantId");
CREATE INDEX IF NOT EXISTS "SavedReport_restaurantId_updatedAt_idx" ON "SavedReport"("restaurantId", "updatedAt");
CREATE INDEX IF NOT EXISTS "BusinessTarget_restaurantId_endDay_idx" ON "BusinessTarget"("restaurantId", "endDay");
CREATE INDEX IF NOT EXISTS "SavedScenario_restaurantId_kind_updatedAt_idx" ON "SavedScenario"("restaurantId", "kind", "updatedAt");
CREATE INDEX IF NOT EXISTS "BusinessAlert_restaurantId_status_createdAt_idx" ON "BusinessAlert"("restaurantId", "status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "BusinessAlert_restaurantId_dedupeKey_key" ON "BusinessAlert"("restaurantId", "dedupeKey");
CREATE INDEX IF NOT EXISTS "ReportSchedule_restaurantId_createdAt_idx" ON "ReportSchedule"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "ReportSchedule_active_nextRunAt_idx" ON "ReportSchedule"("active", "nextRunAt");
CREATE INDEX IF NOT EXISTS "ReportRun_restaurantId_createdAt_idx" ON "ReportRun"("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "ReportRun_status_nextTryAt_idx" ON "ReportRun"("status", "nextTryAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ReportRun_scheduleId_periodKey_key" ON "ReportRun"("scheduleId", "periodKey");
CREATE INDEX IF NOT EXISTS "ReportExport_restaurantId_createdAt_idx" ON "ReportExport"("restaurantId", "createdAt");

-- Goals and simple reports saved by the first version of the analytics page are copied. The old copy is left alone.
DO $$
DECLARE
  home RECORD;
  item JSONB;
BEGIN
  FOR home IN SELECT "id", "alertThresholds"->'analyticsHub' AS hub FROM "Restaurant" WHERE jsonb_typeof("alertThresholds"->'analyticsHub') = 'object' LOOP
    IF jsonb_typeof(home.hub->'targets') = 'array' AND NOT EXISTS (SELECT 1 FROM "BusinessTarget" WHERE "restaurantId" = home."id") THEN
      FOR item IN SELECT * FROM jsonb_array_elements(home.hub->'targets') LOOP
        IF item->>'metric' IN ('NET_SALES', 'ORDER_COUNT', 'AOV', 'FOOD_COST_PERCENT') AND jsonb_typeof(item->'targetValue') = 'number'
           AND item->>'startDate' ~ '^\d{4}-\d{2}-\d{2}$' AND item->>'endDate' ~ '^\d{4}-\d{2}-\d{2}$' AND COALESCE(item->>'id', '') <> '' THEN
          INSERT INTO "BusinessTarget" ("id", "restaurantId", "name", "metric", "value", "startDay", "endDay", "updatedAt")
          VALUES (
            'old-' || md5(home."id" || (item->>'id')), home."id", LEFT(COALESCE(NULLIF(item->>'name', ''), 'Goal'), 80),
            CASE item->>'metric' WHEN 'ORDER_COUNT' THEN 'ORDERS' WHEN 'AOV' THEN 'AVERAGE_ORDER' WHEN 'FOOD_COST_PERCENT' THEN 'FOOD_COST' ELSE 'NET_SALES' END,
            LEAST((item->>'targetValue')::numeric, 999999999999), item->>'startDate', item->>'endDate', CURRENT_TIMESTAMP
          ) ON CONFLICT ("id") DO NOTHING;
        END IF;
      END LOOP;
    END IF;

    IF jsonb_typeof(home.hub->'savedReports') = 'array' AND NOT EXISTS (SELECT 1 FROM "SavedReport" WHERE "restaurantId" = home."id") THEN
      FOR item IN SELECT * FROM jsonb_array_elements(home.hub->'savedReports') LOOP
        IF COALESCE(item->>'id', '') <> '' AND (
             (item->>'metric' IN ('Net Sales', 'Order Count', 'Avg Order Value', 'Discounts') AND item->>'dimension' IN ('Date', 'Order Channel'))
             OR (item->>'metric' = 'Operating Expenses' AND item->>'dimension' = 'Date')) THEN
          INSERT INTO "SavedReport" ("id", "restaurantId", "name", "definition", "shared", "updatedAt")
          VALUES (
            'old-' || md5(home."id" || (item->>'id')), home."id", LEFT(COALESCE(NULLIF(item->>'name', ''), 'Report'), 80),
            jsonb_build_object(
              'dataset', CASE item->>'metric' WHEN 'Operating Expenses' THEN 'finance' ELSE 'sales' END,
              'metrics', jsonb_build_array(CASE item->>'metric' WHEN 'Net Sales' THEN 'net' WHEN 'Order Count' THEN 'orders' WHEN 'Avg Order Value' THEN 'average' WHEN 'Discounts' THEN 'discount' ELSE 'expenses' END),
              'dimension', CASE item->>'dimension' WHEN 'Date' THEN 'day' ELSE 'channel' END,
              'filters', '{}'::jsonb, 'period', jsonb_build_object('key', 'this_month'), 'chart', 'columns'),
            true, CURRENT_TIMESTAMP
          ) ON CONFLICT ("id") DO NOTHING;
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END;
$$;

-- Repeat protection, shared request limits, and indexes for slow screens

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

-- AI assistant

CREATE TABLE IF NOT EXISTS "AiSettings" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "AiConversation" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiConversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiConversation_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "AiMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" JSONB NOT NULL,
    "topic" TEXT,
    "origin" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AiConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "AiAction" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "values" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "result" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiAction_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiSettings_restaurantId_key" ON "AiSettings"("restaurantId");
CREATE INDEX IF NOT EXISTS "AiConversation_restaurantId_userId_updatedAt_idx" ON "AiConversation"("restaurantId", "userId", "updatedAt");
CREATE INDEX IF NOT EXISTS "AiConversation_userId_idx" ON "AiConversation"("userId");
CREATE INDEX IF NOT EXISTS "AiConversation_updatedAt_idx" ON "AiConversation"("updatedAt");
CREATE INDEX IF NOT EXISTS "AiMessage_conversationId_createdAt_idx" ON "AiMessage"("conversationId", "createdAt");
CREATE INDEX IF NOT EXISTS "AiAction_restaurantId_userId_createdAt_idx" ON "AiAction"("restaurantId", "userId", "createdAt");
CREATE INDEX IF NOT EXISTS "AiAction_userId_idx" ON "AiAction"("userId");
CREATE INDEX IF NOT EXISTS "AiAction_createdAt_idx" ON "AiAction"("createdAt");

-- Order numbers and sales taken without a connection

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

-- Real-time change signals, the same as prisma/realtime.sql

CREATE OR REPLACE FUNCTION tableos_notify_change() RETURNS trigger AS $$
DECLARE
  rows jsonb[] := ARRAY[]::jsonb[];
  item jsonb;
  parent jsonb;
  restaurant_id text;
  keys text[] := ARRAY[]::text[];
  quiet text[] := ARRAY['failedLoginCount', 'lockedUntil', 'lastLoginAt', 'updatedAt'];
BEGIN
  -- Signing in only updates counters. Announcing it would redraw every open screen of the restaurant.
  IF TG_TABLE_NAME = 'User' AND TG_OP = 'UPDATE' THEN
    IF to_jsonb(NEW) - quiet = to_jsonb(OLD) - quiet THEN RETURN NULL; END IF;
  END IF;

  IF TG_OP <> 'DELETE' THEN rows := rows || to_jsonb(NEW); END IF;
  IF TG_OP <> 'INSERT' THEN rows := rows || to_jsonb(OLD); END IF;

  FOREACH item IN ARRAY rows LOOP
    parent := NULL;
    IF TG_TABLE_NAME IN ('OrderItem', 'Payment', 'DigitalReceipt', 'LoyaltyTransaction') THEN
      SELECT to_jsonb(o) INTO parent FROM "Order" o WHERE o.id = item->>'orderId';
    ELSIF TG_TABLE_NAME IN ('DeliveryStatusHistory', 'DeliveryMessage') THEN
      SELECT to_jsonb(d) INTO parent FROM "Delivery" d WHERE d.id = item->>'deliveryId';
    END IF;

    restaurant_id := COALESCE(
      restaurant_id,
      item->>'restaurantId',
      parent->>'restaurantId',
      CASE WHEN TG_TABLE_NAME = 'Restaurant' THEN item->>'id' END
    );

    keys := keys || ARRAY[
      item->>'id', item->>'tableId', item->>'hostTableId', item->>'guestTableId',
      item->>'orderId', item->>'deliveryId', item->>'riderId', item->>'userId', item->>'customerId',
      parent->>'id', parent->>'tableId', parent->>'orderId', parent->>'riderId'
    ];
  END LOOP;

  IF restaurant_id IS NOT NULL THEN
    PERFORM pg_notify('tableos_changes', json_build_object(
      'r', restaurant_id,
      't', TG_TABLE_NAME,
      'k', ARRAY(SELECT DISTINCT k FROM unnest(keys) AS k WHERE k IS NOT NULL ORDER BY k)
    )::text);
  END IF;

  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- A lost signal must never undo the write that caused it.
  RAISE WARNING 'tableos_notify_change on %: %', TG_TABLE_NAME, SQLERRM;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'Restaurant', 'User', 'StaffActivityLog', 'StaffShift', 'Table', 'KitchenStation',
    'MenuCategory', 'MenuItem', 'ComboDeal', 'Order', 'OrderItem', 'ServiceRequest',
    'Payment', 'DigitalReceipt', 'Customer', 'LoyaltyTransaction', 'Review',
    'GameSession', 'TableBooking', 'DeliveryRider', 'Delivery',
    'DeliveryStatusHistory', 'DeliveryMessage', 'DeliverySettings',
    'InventoryCategory', 'StorageLocation', 'Ingredient', 'IngredientBatch', 'StockMovement',
    'StockAdjustment', 'Recipe', 'Supplier', 'PurchaseOrder', 'SupplierPayment', 'Wastage',
    'Stocktake', 'InventorySettings',
    'FinanceAccount', 'JournalEntry', 'Expense', 'ExpensePayment', 'RecurringExpense',
    'CashSession', 'Budget', 'FinanceSettings', 'PosHeldOrder', 'PosSettings',
    'MarketingDesign', 'MarketingUsage', 'MarketingSettings', 'NavigationPreference',
    'GuestParticipant', 'SharedCartItem', 'ServiceRequestDetail', 'CustomerPreference', 'CustomerRecognition',
    'ComplaintCategory', 'Complaint', 'ComplaintEvent', 'ServiceRecovery', 'ComplaintFollowUp',
    'PaymentRefund', 'StaffAlert', 'ReviewScreening',
    'LoyaltyProgram', 'MembershipLevel', 'Membership', 'LoyaltyReward', 'LoyaltyOffer',
    'Voucher', 'StampCard', 'StampEvent', 'Referral', 'MarketingConsent',
    'CustomerSegment', 'MessageTemplate', 'Campaign', 'Automation', 'AutomationRun',
    'MarketingMessage',
    'DeliveryConfig', 'DeliveryZone', 'DeliveryJob', 'DeliveryAssignment',
    'DeliveryEvent', 'RiderProfile', 'RiderLocation', 'RiderSettlement',
    'RiderCash', 'RiderEarning', 'DemoRides',
    'AnalyticsSettings', 'SavedReport', 'BusinessTarget', 'SavedScenario', 'BusinessAlert', 'ReportSchedule', 'ReportRun'
  ] LOOP
    -- A table added by a later update may not exist here yet.
    CONTINUE WHEN to_regclass(format('%I', table_name)) IS NULL;
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER tableos_realtime AFTER INSERT OR UPDATE OR DELETE ON %I
       FOR EACH ROW EXECUTE FUNCTION tableos_notify_change()',
      table_name
    );
  END LOOP;
END;
$$;
