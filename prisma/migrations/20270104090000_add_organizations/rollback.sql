-- Undoes this migration: removes the seventeen organization tables.
-- It refuses to run once a branch was added or anything was recorded in them, so nothing entered by people is lost.
-- Run it only after a version of the app without organizations is live again.
-- Apply: pnpm exec prisma db execute --file prisma/migrations/20270104090000_add_organizations/rollback.sql --schema prisma/schema.prisma

SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  name text;
  used boolean;
  recorded text[] := ARRAY['StaffMove', 'OrganizationCustomerLink', 'OrganizationCustomer', 'BranchEntry', 'BranchFundsTransfer',
    'PurchaseRequestItem', 'PurchaseRequest', 'StockTransferEvent', 'StockTransferItem', 'StockTransfer', 'MenuUpdate',
    'SharedRecord', 'OrganizationAlert', 'OrganizationEvent'];
  prepared text[] := ARRAY['OrganizationGrant', 'Branch', 'Organization'];
BEGIN
  FOREACH name IN ARRAY recorded || prepared LOOP
    CONTINUE WHEN to_regclass(format('%I', name)) IS NULL;
    EXECUTE format('LOCK TABLE %I IN ACCESS EXCLUSIVE MODE', name);
  END LOOP;
  FOREACH name IN ARRAY recorded LOOP
    CONTINUE WHEN to_regclass(format('%I', name)) IS NULL;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', name) INTO used;
    IF used THEN RAISE EXCEPTION 'Nothing was removed: table % holds data. Keep the update, or restore a backup instead.', name; END IF;
  END LOOP;
  IF to_regclass('"Branch"') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM "Branch" WHERE NOT "isMain")' INTO used;
    IF used THEN RAISE EXCEPTION 'Nothing was removed: an organization has more than one branch. Keep the update, or restore a backup instead.'; END IF;
  END IF;
  FOREACH name IN ARRAY recorded || prepared LOOP
    EXECUTE format('DROP TABLE IF EXISTS %I', name);
  END LOOP;
END;
$$;

DO $$
BEGIN
  IF to_regclass('_prisma_migrations') IS NOT NULL THEN
    DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270104090000_add_organizations';
  END IF;
END;
$$;
