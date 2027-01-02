import "server-only";
import { campaignsResource } from "./campaigns.service";
import { customersResource } from "./customers.service";
import { backupResource } from "./backup.service";
import { branchesResource } from "./branches.service";
import type { OrgResource } from "./context";
import { fundsResource } from "./funds.service";
import { healthResource } from "./health.service";
import { historyResource } from "./history.service";
import { menuResource } from "./menu.service";
import { purchasesResource } from "./purchases.service";
import { routingResource } from "./routing.service";
import { settingsResource } from "./settings.service";
import { sheetResource } from "./sheets.service";
import { staffResource } from "./staff.service";
import { stockResource } from "./stock.service";
import { transfersResource } from "./transfers.service";

/** Adding a head office screen's data means adding one entry here. */
export const RESOURCES: Record<string, OrgResource> = {
  sheet: sheetResource,
  branches: branchesResource,
  staff: staffResource,
  settings: settingsResource,
  menu: menuResource,
  history: historyResource,
  transfers: transfersResource,
  funds: fundsResource,
  stock: stockResource,
  purchases: purchasesResource,
  health: healthResource,
  customers: customersResource,
  routing: routingResource,
  campaigns: campaignsResource,
  backup: backupResource,
};
