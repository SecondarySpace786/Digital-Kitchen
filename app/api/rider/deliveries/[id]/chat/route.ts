import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireDelivery } from "@/services/delivery/ready";
import { requireRider } from "@/services/delivery/rider-identity.service";
import { messageInput, riderChat } from "@/services/delivery/rider-work.service";

type Params = { id: string };

async function me() {
  const viewer = await requireApiPermission("delivery.rider_only");
  await requireDelivery();
  return requireRider(viewer);
}

export const GET = route<Params>(async (_request, { id }) => riderChat(await me(), id));
export const POST = route<Params>(async (request, { id }) => riderChat(await me(), id, messageInput.parse(await request.json()).message));
