-- Removes the demo tables. Delete demo workspaces from the app first, or their restaurants remain as ordinary ones.
BEGIN;
DROP TABLE IF EXISTS "DemoMessage";
DROP TABLE IF EXISTS "DemoWorkspace";
COMMIT;
