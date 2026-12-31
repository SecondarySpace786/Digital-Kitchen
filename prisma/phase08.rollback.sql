-- Removes the Phase 08 tables.
-- WARNING: this deletes delivery zones, dispatch history, rider cash, earnings and settlements, delivery proofs and saved addresses.
-- Take a backup first. Orders, payments, deliveries and riders are untouched.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "CustomerAddress";
DROP TABLE IF EXISTS "RiderEarning";
DROP TABLE IF EXISTS "RiderCash";
DROP TABLE IF EXISTS "RiderSettlement";
DROP TABLE IF EXISTS "DeliveryTrackPoint";
DROP TABLE IF EXISTS "RiderLocation";
DROP TABLE IF EXISTS "RiderProfile";
DROP TABLE IF EXISTS "DeliveryProof";
DROP TABLE IF EXISTS "DeliveryCode";
DROP TABLE IF EXISTS "DeliveryEvent";
DROP TABLE IF EXISTS "DeliveryAssignment";
DROP TABLE IF EXISTS "DeliveryJob";
DROP TABLE IF EXISTS "DeliveryZone";
DROP TABLE IF EXISTS "DeliveryConfig";
DROP TABLE IF EXISTS "DemoRides";
COMMIT;
