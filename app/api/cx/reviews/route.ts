import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { reviewBoard } from "@/services/cx/review-complaint.service";

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("complaints.view");
  await requireCx();
  return reviewBoard(restaurantId);
});
