-- Removes everything prisma/realtime.sql added: pnpm db:realtime:rollback
-- No tables or rows are touched.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT tgrelid::regclass AS table_name FROM pg_trigger WHERE tgname = 'tableos_realtime'
  LOOP
    EXECUTE format('DROP TRIGGER tableos_realtime ON %s', target.table_name);
  END LOOP;
END;
$$;

-- Without CASCADE: fails, and rolls back, if anything else depends on the function.
DROP FUNCTION IF EXISTS tableos_notify_change();

COMMIT;
