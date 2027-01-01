import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { customerDirectory, customerQuerySchema, EMPTY_DIRECTORY } from "@/services/customer.service";

export const GET = route(async (request) => {
  const session = await requireApiPermission("customers.view");
  if (!session.restaurantId) return EMPTY_DIRECTORY;
  return customerDirectory(session.restaurantId, customerQuerySchema.parse(query(request)));
});
