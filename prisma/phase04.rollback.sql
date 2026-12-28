-- Removes the Phase 04 tables, including held carts and POS settings. Orders and payments are not touched.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "PosHeldOrder";
DROP TABLE IF EXISTS "PosSettings";
COMMIT;
