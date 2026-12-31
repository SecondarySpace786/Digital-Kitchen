import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { getSettings, saveSettings, settingsInput } from "@/services/delivery/config.service";
import { mapConfig } from "@/services/delivery/maps.service";
import { requireDelivery } from "@/services/delivery/ready";

export const GET = route(async () => {
  const { restaurantId } = await requireApiPermission("delivery.approve");
  await requireDelivery();
  return { ...(await getSettings(restaurantId)), map: mapConfig() };
});

export const PUT = route(async (request) => {
  const viewer = await requireApiPermission("delivery.approve");
  await requireDelivery();
  return { ...(await saveSettings(viewer, settingsInput.parse(await request.json()))), map: mapConfig() };
});
