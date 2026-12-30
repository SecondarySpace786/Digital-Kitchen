import { can } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { query, route } from "@/lib/route";
import { exportMembers, getMember, listCandidates, listMembers, memberActionSchema, memberQuery, runMemberAction } from "@/services/loyalty/members.service";
import { requireLoyalty } from "@/services/loyalty/ready";

const csv = (text: string, name: string) => new Response(`\uFEFF${text}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` } });

export const GET = route(async (request) => {
  const staff = await requireApiPermission("customers.view");
  await requireLoyalty();
  const { id, format, ...rest } = query(request);
  if (id) return getMember(staff, id);
  if (rest.view === "candidates") return listCandidates(staff, (rest.search ?? "").trim().slice(0, 100));
  const q = memberQuery.parse(rest);
  return format === "csv" ? csv(await exportMembers(staff, q), "members.csv") : listMembers(staff, q);
});

export const POST = route(async (request) => {
  const staff = await requireApiPermission("customers.loyalty", "customers.manage");
  await requireLoyalty();
  const input = memberActionSchema.parse(await request.json());
  if (input.action === "enroll" && !can(staff, "customers.view")) throw new ForbiddenError();
  await runMemberAction(staff, input);
  return getMember(staff, input.customerId);
});
