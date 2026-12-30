-- Removes the Phase 06 and 06.5 tables.
-- WARNING: this deletes the complaints, recoveries, group orders and preferences stored in them.
-- Take a backup first. Orders, payments, customers and every other table are untouched.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "ComplaintFollowUp";
DROP TABLE IF EXISTS "ServiceRecovery";
DROP TABLE IF EXISTS "ComplaintAttachment";
DROP TABLE IF EXISTS "ComplaintEvent";
DROP TABLE IF EXISTS "StaffAlert";
DROP TABLE IF EXISTS "Complaint";
DROP TABLE IF EXISTS "ComplaintCategory";
DROP TABLE IF EXISTS "CustomerRecognition";
DROP TABLE IF EXISTS "CustomerPreference";
DROP TABLE IF EXISTS "ReviewScreening";
DROP TABLE IF EXISTS "CustomerSession";
DROP TABLE IF EXISTS "ContactVerification";
DROP TABLE IF EXISTS "ServiceRequestDetail";
DROP TABLE IF EXISTS "PaymentRefund";
DROP TABLE IF EXISTS "PaymentShare";
DROP TABLE IF EXISTS "OrderItemShare";
DROP TABLE IF EXISTS "SharedCartItem";
DROP TABLE IF EXISTS "GuestParticipant";
COMMIT;
