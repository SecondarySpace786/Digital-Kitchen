import { z } from "zod";
import { FORMATS, type Format } from "@/lib/analytics/files";
import { query, route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { exportTab } from "@/services/analytics/export.service";
import { openTab } from "@/services/analytics/sheets.service";

export const maxDuration = 60;

const input = z.object({ page: z.string().max(30), tab: z.string().max(30), format: z.enum(Object.keys(FORMATS) as [Format, ...Format[]]).optional() });

/** One analytics tab, on screen or as a file. Both come from the same figures. */
export const GET = route(async (request) => {
  const { page, tab, format } = input.parse(query(request));
  const actor = await requireTenantApiSession();
  const params = request.nextUrl.searchParams;
  return format ? exportTab(actor, page, tab, params, format) : openTab(actor, page, tab, params);
});
