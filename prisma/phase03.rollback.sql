-- Undo for phase03.sql. Deletes all finance records; take a backup first.
-- The ACCOUNTANT role value stays: PostgreSQL cannot drop an enum value.
BEGIN;
DROP TABLE IF EXISTS "FinanceSettings" CASCADE;
DROP TABLE IF EXISTS "Budget" CASCADE;
DROP TABLE IF EXISTS "CashSession" CASCADE;
DROP TABLE IF EXISTS "RecurringExpense" CASCADE;
DROP TABLE IF EXISTS "ExpensePayment" CASCADE;
DROP TABLE IF EXISTS "Expense" CASCADE;
DROP TABLE IF EXISTS "JournalLine" CASCADE;
DROP TABLE IF EXISTS "JournalEntry" CASCADE;
DROP TABLE IF EXISTS "FinanceAccount" CASCADE;
DROP TYPE IF EXISTS "AccountType";
DROP TYPE IF EXISTS "ExpenseStatus";
DROP TYPE IF EXISTS "Recurrence";
COMMIT;
