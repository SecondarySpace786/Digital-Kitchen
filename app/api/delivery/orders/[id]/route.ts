import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { getDelivery } from "@/services/delivery/board.service";
import { staffAction, staffActionInput } from "@/services/delivery/lifecycle.service";
import { requireDelivery } from "@/services/delivery/ready";

type Params = { id: string };

export const GET = route<Params>(async (_request, { id }) => {
  const viewer = await requireApiPermission("delivery.manage");
  await requireDelivery();
  return getDelivery(viewer, id);
});

export const POST = route<Params>(async (request, { id }) => {
  const viewer = await requireApiPermission("delivery.manage");
  await requireDelivery();
  await staffAction(viewer, id, staffActionInput.parse(await request.json()));
  return getDelivery(viewer, id);
});
