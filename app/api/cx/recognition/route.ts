import { z } from "zod";
import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { requireCx } from "@/services/cx/ready";
import { lookupCustomer } from "@/services/cx/recognition.service";

const schema = z.object({ customerId: z.string().max(60).optional(), phone: z.string().max(30).optional(), email: z.string().max(120).optional() });

export const GET = route(async (request) => {
  const viewer = await requireApiPermission("customers.view");
  await requireCx();
  return lookupCustomer(viewer, schema.parse(query(request)));
});
