import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireDelivery } from "@/services/delivery/ready";
import { changeRider, getRider, riderChangeInput } from "@/services/delivery/riders.service";

type Params = { id: string };

export const GET = route<Params>(async (_request, { id }) => {
  const viewer = await requireApiPermission("delivery.manage", "delivery.settle");
  await requireDelivery();
  return getRider(viewer, id);
});

export const POST = route<Params>(async (request, { id }) => {
  const viewer = await requireApiPermission("delivery.manage");
  await requireDelivery();
  await changeRider(viewer, id, riderChangeInput.parse(await request.json()));
  return getRider(viewer, id);
});
