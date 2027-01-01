import { z } from "zod";
import { assertSharedLimit } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { changeAddress } from "@/services/seo/address.service";

const schema = z.object({ slug: z.string().trim().min(1, "Type the new address.").max(120) });

/** Only the owner may change the address that is printed on every QR code. */
export const POST = route(async (request) => {
  const { restaurantId, userId } = await requireTenantApiSession(["OWNER"]);
  const { slug } = schema.parse(await request.json());
  await assertSharedLimit(`address:${restaurantId}`, 10, 60 * 60_000);
  return { slug: await changeAddress({ restaurantId, userId }, slug) };
});
