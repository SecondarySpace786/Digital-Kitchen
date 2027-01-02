-- Undoes this migration: removes the six Local Hub tables.
-- It refuses to run once a Hub was paired or used, so no restaurant loses its history.
-- Run it only after a version of the app without the Local Hub is live again.
-- Apply: pnpm exec prisma db execute --file prisma/migrations/20270103090000_add_local_hub/rollback.sql --schema prisma/schema.prisma

SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  name text;
  used boolean;
  names text[] := ARRAY['LocalHubEvent', 'LocalHubOperation', 'LocalHubDevice', 'LocalHubPairing', 'LocalHubSettings', 'LocalHub'];
BEGIN
  FOREACH name IN ARRAY names LOOP
    CONTINUE WHEN to_regclass(format('%I', name)) IS NULL;
    EXECUTE format('LOCK TABLE %I IN ACCESS EXCLUSIVE MODE', name);
    -- Pairing codes end after minutes and can be made again.
    CONTINUE WHEN name = 'LocalHubPairing';
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', name) INTO used;
    IF used THEN RAISE EXCEPTION 'Nothing was removed: table % holds data. Keep the update, or restore a backup instead.', name; END IF;
  END LOOP;
  FOREACH name IN ARRAY names LOOP
    EXECUTE format('DROP TABLE IF EXISTS %I', name);
  END LOOP;
END;
$$;

DO $$
BEGIN
  IF to_regclass('_prisma_migrations') IS NOT NULL THEN
    DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270103090000_add_local_hub';
  END IF;
END;
$$;
