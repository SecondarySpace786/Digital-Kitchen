import "server-only";
import { alertsResource } from "./alerts.service";
import type { Resource } from "./context";
import { dishResource } from "./dish.service";
import { exportsResource } from "./export.service";
import { recordsResource } from "./records.service";
import { reportsResource } from "./reports.service";
import { scenariosResource } from "./scenarios.service";
import { schedulesResource } from "./schedules.service";
import { settingsResource } from "./settings.service";
import { targetsResource } from "./targets.service";

/** Every kind of analytics data the browser may ask for, by name. */
export const RESOURCES: Record<string, Resource> = {
  alerts: alertsResource, dish: dishResource, exports: exportsResource, records: recordsResource, reports: reportsResource, scenarios: scenariosResource, schedules: schedulesResource, settings: settingsResource, targets: targetsResource,
};
