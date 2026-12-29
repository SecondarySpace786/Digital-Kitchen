-- Removes the Marketing Studio tables, including saved designs and AI usage history.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "MarketingDesign";
DROP TABLE IF EXISTS "MarketingUsage";
DROP TABLE IF EXISTS "MarketingSettings";
COMMIT;
