-- Real-time change signals. Safe to run repeatedly: pnpm db:realtime
--
-- Every committed write sends {"r": restaurantId, "t": table, "k": [related ids]}
-- on the "tableos_changes" channel. Postgres delivers it only after the
-- transaction commits. No row contents are sent.
--
-- Adds one function and its triggers. Reads and changes no rows.
-- Undo with: pnpm db:realtime:rollback

BEGIN;
-- Give up, instead of stalling live traffic, if a table is busy.
SET LOCAL lock_timeout = '5s';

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
    'AnalyticsSettings', 'SavedReport', 'BusinessTarget', 'SavedScenario', 'BusinessAlert', 'ReportSchedule', 'ReportRun',
    'Branch', 'BranchEntry', 'PurchaseRequest'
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

COMMIT;
