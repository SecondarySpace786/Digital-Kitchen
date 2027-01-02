import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck(["LocalHub", "LocalHubPairing", "LocalHubDevice", "LocalHubOperation", "LocalHubEvent", "LocalHubSettings"], "LOCAL_HUB_SETUP_NEEDED");

export const localHubReady = check.isReady;
export const requireLocalHub = check.require;
