import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck(["Complaint", "StaffAlert"], "CX_SETUP_NEEDED");

export const cxReady = check.isReady;
export const cxReadyNow = check.readyNow;
export const requireCx = check.require;
