import { z } from "zod";
import { COMPLAINT_PRIORITIES } from "@/lib/cx/complaints";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { decideReview } from "@/services/cx/review-complaint.service";

const decisionSchema = z.object({
  action: z.enum(["convert", "dismiss", "reassessed"]),
  category: z.string().trim().max(80).optional(),
  title: z.string().trim().max(140).optional(),
  priority: z.enum(COMPLAINT_PRIORITIES as [string, ...string[]]).optional(),
});

export const POST = route<{ id: string }>(async (request, { id }) => ({
  complaint: await decideReview(await requireApiPermission("complaints.manage"), id, decisionSchema.parse(await request.json())),
}));
