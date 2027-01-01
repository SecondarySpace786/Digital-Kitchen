-- Removes the Phase 10 tables.
-- WARNING: this deletes the assistant's settings, saved conversations and the history of prepared actions.
-- Take a backup first. Records made through the assistant, such as expenses, stay where they are.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "AiAction";
DROP TABLE IF EXISTS "AiMessage";
DROP TABLE IF EXISTS "AiConversation";
DROP TABLE IF EXISTS "AiSettings";
COMMIT;
