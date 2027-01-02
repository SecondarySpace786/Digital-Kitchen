import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck([
  "Organization", "Branch", "OrganizationGrant", "OrganizationEvent", "OrganizationAlert", "SharedRecord", "MenuUpdate", "StockTransfer", "StockTransferItem",
  "StockTransferEvent", "PurchaseRequest", "PurchaseRequestItem", "BranchFundsTransfer", "BranchEntry", "OrganizationCustomer", "OrganizationCustomerLink", "StaffMove",
], "ORGANIZATION_SETUP_NEEDED");

export const organizationReady = check.isReady;
export const organizationReadyIn = check.isReadyIn;
export const organizationReadyNow = check.readyNow;
export const requireOrganizationTables = check.require;
