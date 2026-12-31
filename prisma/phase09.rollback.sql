-- Removes the Phase 09 tables.
-- WARNING: this deletes analytics settings, saved reports, targets, scenarios, business alerts, report schedules and their history.
-- Take a backup first. Orders, payments, accounts and every other business record are untouched.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "ReportExport";
DROP TABLE IF EXISTS "ReportRun";
DROP TABLE IF EXISTS "ReportSchedule";
DROP TABLE IF EXISTS "BusinessAlert";
DROP TABLE IF EXISTS "SavedScenario";
DROP TABLE IF EXISTS "BusinessTarget";
DROP TABLE IF EXISTS "SavedReport";
DROP TABLE IF EXISTS "AnalyticsSettings";
COMMIT;
