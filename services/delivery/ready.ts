import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck(["DeliveryJob", "RiderSettlement", "CustomerAddress", "StaffAlert"], "prisma/phase08.sql", "DELIVERY_SETUP_NEEDED");

export const deliveryReady = check.isReady;
export const deliveryReadyNow = check.readyNow;
export const deliveryReadyIn = check.isReadyIn;
export const requireDelivery = check.require;
