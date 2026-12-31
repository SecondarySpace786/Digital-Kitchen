import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck(["AnalyticsSettings", "SavedReport", "BusinessAlert", "ReportSchedule", "ReportRun", "ReportExport"], "prisma/phase09.sql", "ANALYTICS_SETUP_NEEDED");

export const analyticsReady = check.isReady;
export const requireAnalytics = check.require;
