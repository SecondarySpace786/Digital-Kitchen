import { z } from "zod";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { importReviews, scanReviews } from "@/services/cx/review-complaint.service";

const importSchema = z.object({ reviewIds: z.array(z.string().min(1).max(60)).min(1).max(200) });

/** Preview only: nothing is saved. */
export const GET = route(async () => scanReviews((await requireApiPermission("complaints.approve")).restaurantId));
export const POST = route(async (request) =>
  importReviews(await requireApiPermission("complaints.approve"), importSchema.parse(await request.json()).reviewIds));
