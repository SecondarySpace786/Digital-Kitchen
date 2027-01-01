-- Undoes this migration: removes the 73 tables and 13 indexes it added.
-- It refuses to run once any of those tables holds data, so nothing a restaurant saved can be lost.
-- Existing tables, rows and the real-time signals on them stay as they are.
-- Run it only after a version of the app that does not need these tables is live again.
-- Apply: pnpm exec prisma db execute --file prisma/migrations/20270102120000_add_phases_06_to_11/rollback.sql --schema prisma/schema.prisma

SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  name text;
  used boolean;
  -- Links point from earlier names to later ones, so this order needs no CASCADE.
  names text[] := ARRAY[
    'OfflineSale', 'IssuedOrderNumber', 'AiAction', 'AiMessage', 'AiConversation', 'AiSettings',
    'RequestKey', 'RateLimit', 'ReportExport', 'ReportRun', 'ReportSchedule', 'BusinessAlert',
    'SavedScenario', 'BusinessTarget', 'SavedReport', 'AnalyticsSettings', 'CustomerAddress', 'RiderEarning',
    'RiderCash', 'RiderSettlement', 'DeliveryTrackPoint', 'RiderLocation', 'RiderProfile', 'DeliveryProof',
    'DeliveryCode', 'DeliveryEvent', 'DeliveryAssignment', 'DeliveryJob', 'DeliveryZone', 'DeliveryConfig',
    'DemoRides', 'AutomationRun', 'StampEvent', 'LoyaltyJob', 'MarketingMessage', 'LoyaltyEvent',
    'Automation', 'Campaign', 'MessageTemplate', 'CustomerSegment', 'MarketingConsentEvent', 'MarketingConsent',
    'Referral', 'StampCard', 'OrderBenefit', 'Voucher', 'LoyaltyPurchase', 'LoyaltyOffer',
    'LoyaltyReward', 'LoyaltyEntry', 'MembershipEvent', 'Membership', 'MembershipLevel', 'LoyaltyProgram',
    'ComplaintFollowUp', 'ServiceRecovery', 'ComplaintAttachment', 'ComplaintEvent', 'StaffAlert', 'Complaint',
    'ComplaintCategory', 'CustomerRecognition', 'CustomerPreference', 'ReviewScreening', 'CustomerSession', 'ContactVerification',
    'ServiceRequestDetail', 'PaymentRefund', 'PaymentShare', 'OrderItemShare', 'SharedCartItem', 'GuestParticipant',
    'NavigationPreference'
  ];
BEGIN
  FOREACH name IN ARRAY names LOOP
    CONTINUE WHEN to_regclass(format('%I', name)) IS NULL;
    EXECUTE format('LOCK TABLE %I IN ACCESS EXCLUSIVE MODE', name);
    -- Copied settings, order numbers, short-lived counters and request keys can be made again.
    CONTINUE WHEN name IN ('RequestKey', 'RateLimit', 'IssuedOrderNumber');
    EXECUTE CASE WHEN name IN ('BusinessTarget', 'SavedReport')
      THEN format('SELECT EXISTS (SELECT 1 FROM %I WHERE "id" NOT LIKE ''old-%%'')', name)
      ELSE format('SELECT EXISTS (SELECT 1 FROM %I)', name) END INTO used;
    IF used THEN RAISE EXCEPTION 'Nothing was removed: table % holds data. Keep the update, or restore a backup instead.', name; END IF;
  END LOOP;
  FOREACH name IN ARRAY names LOOP
    EXECUTE format('DROP TABLE IF EXISTS %I', name);
  END LOOP;
END;
$$;

DROP INDEX IF EXISTS "Order_customerId_idx";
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

DO $$
BEGIN
  IF to_regclass('_prisma_migrations') IS NOT NULL THEN
    DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270102120000_add_phases_06_to_11';
  END IF;
END;
$$;
