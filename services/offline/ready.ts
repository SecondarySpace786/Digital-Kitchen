import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck(["OfflineSale", "IssuedOrderNumber"], "OFFLINE_SETUP_NEEDED");

export const offlineReady = check.isReady;
export const offlineReadyIn = check.isReadyIn;
export const requireOffline = check.require;
