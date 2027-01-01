-- Undoes prisma/phase09_5.sql. No restaurant data is stored in what it removes.
-- Run it only after the previous version of the app is live again.

BEGIN;
SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS "Payment_restaurantId_createdAt_idx";
DROP INDEX IF EXISTS "Payment_restaurantId_status_createdAt_idx";
DROP INDEX IF EXISTS "Review_restaurantId_createdAt_idx";
DROP INDEX IF EXISTS "Review_orderId_idx";
DROP INDEX IF EXISTS "LoyaltyTransaction_orderId_idx";
DROP INDEX IF EXISTS "LoyaltyTransaction_customerId_idx";
DROP INDEX IF EXISTS "Customer_restaurantId_updatedAt_idx";
DROP INDEX IF EXISTS "Delivery_restaurantId_createdAt_idx";
DROP INDEX IF EXISTS "TableBooking_restaurantId_type_reservedFor_idx";
DROP INDEX IF EXISTS "TableBooking_restaurantId_createdAt_idx";
DROP INDEX IF EXISTS "StaffShift_restaurantId_clockOutAt_idx";
DROP INDEX IF EXISTS "OrderItem_menuItemId_idx";
DROP TABLE IF EXISTS "RequestKey";
DROP TABLE IF EXISTS "RateLimit";

COMMIT;
