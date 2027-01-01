-- Removes the Phase 11 tables. Orders, payments and their numbers stay where they are.
-- WARNING: this deletes the record of who took each offline sale and how each problem was solved.
-- Take a backup first. Sync every device before you run it: selling without a connection is switched off afterwards.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "OfflineSale";
DROP TABLE IF EXISTS "IssuedOrderNumber";
COMMIT;
