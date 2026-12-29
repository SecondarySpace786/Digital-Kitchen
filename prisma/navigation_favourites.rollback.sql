-- Removes the sidebar favourites table. No other data is touched.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "NavigationPreference";
COMMIT;
