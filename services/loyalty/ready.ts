import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck(["LoyaltyProgram", "LoyaltyJob", "StaffAlert", "CustomerPreference", "ServiceRecovery"], "prisma/phase07.sql", "LOYALTY_SETUP_NEEDED");

export const loyaltyReady = check.isReady;
export const loyaltyReadyIn = check.isReadyIn;
export const requireLoyalty = check.require;
