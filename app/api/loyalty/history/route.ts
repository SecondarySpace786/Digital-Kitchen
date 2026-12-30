import { can } from "@/lib/access";
import { toCsv } from "@/lib/csv";
import { ForbiddenError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { query, route } from "@/lib/route";
import { entryLabel } from "@/services/loyalty/ledger.service";
import { historyQuery, listReferrals, pointsHistory } from "@/services/loyalty/members.service";
import { requireLoyalty } from "@/services/loyalty/ready";

export const GET = route(async (request) => {
  const staff = await requireApiPermission("customers.view");
  await requireLoyalty();
  const { view, format, ...rest } = query(request);
  if (view === "referrals") return listReferrals(staff);
  const q = historyQuery.parse(rest);
  if (format !== "csv") return pointsHistory(staff, q);
  if (!can(staff, "customers.manage")) throw new ForbiddenError("Your role cannot export customer data.");
  const { rows } = await pointsHistory(staff, q, true);
  const text = toCsv(["Date", "Member ID", "Customer", "Type", "Points", "Before", "After", "Reason", "By"], rows.map((r) => [r.at.toISOString(), r.number, r.name, entryLabel(r.type), r.points, r.before, r.after, r.reason, r.by]));
  return new Response(`\uFEFF${text}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="points-history.csv"' } });
});
