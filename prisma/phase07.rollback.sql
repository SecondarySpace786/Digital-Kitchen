-- Removes the Phase 07 tables.
-- WARNING: this deletes memberships, rewards, coupons, campaigns and the detail of points movements.
-- Take a backup first. Customers keep their points balance, and points movements, orders and payments are untouched.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "AutomationRun";
DROP TABLE IF EXISTS "StampEvent";
DROP TABLE IF EXISTS "LoyaltyJob";
DROP TABLE IF EXISTS "MarketingMessage";
DROP TABLE IF EXISTS "LoyaltyEvent";
DROP TABLE IF EXISTS "Automation";
DROP TABLE IF EXISTS "Campaign";
DROP TABLE IF EXISTS "MessageTemplate";
DROP TABLE IF EXISTS "CustomerSegment";
DROP TABLE IF EXISTS "MarketingConsentEvent";
DROP TABLE IF EXISTS "MarketingConsent";
DROP TABLE IF EXISTS "Referral";
DROP TABLE IF EXISTS "StampCard";
DROP TABLE IF EXISTS "OrderBenefit";
DROP TABLE IF EXISTS "Voucher";
DROP TABLE IF EXISTS "LoyaltyPurchase";
DROP TABLE IF EXISTS "LoyaltyOffer";
DROP TABLE IF EXISTS "LoyaltyReward";
DROP TABLE IF EXISTS "LoyaltyEntry";
DROP TABLE IF EXISTS "MembershipEvent";
DROP TABLE IF EXISTS "Membership";
DROP TABLE IF EXISTS "MembershipLevel";
DROP TABLE IF EXISTS "LoyaltyProgram";
DROP INDEX IF EXISTS "Order_customerId_idx";
COMMIT;
