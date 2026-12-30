-- Phase 06 and 06.5: customer experience, complaints and service recovery.
-- Adds 18 tables. Changes, reads and locks no existing rows. Safe to run twice.
-- Until it is applied, table ordering keeps working and complaint screens say an update is needed.
-- Apply:  pnpm exec prisma db execute --file prisma/phase06.sql --schema prisma/schema.prisma
-- Undo:   prisma/phase06.rollback.sql

BEGIN;
SET LOCAL lock_timeout = '5s';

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

-- Live updates, when prisma/realtime.sql is installed.
DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regproc('tableos_notify_change') IS NULL THEN RETURN; END IF;
  FOREACH table_name IN ARRAY ARRAY[
    'GuestParticipant', 'SharedCartItem', 'ServiceRequestDetail', 'CustomerPreference',
    'CustomerRecognition', 'ComplaintCategory', 'Complaint', 'ComplaintEvent',
    'ServiceRecovery', 'ComplaintFollowUp', 'PaymentRefund', 'StaffAlert',
    'ReviewScreening'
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
