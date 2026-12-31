import { z } from "zod";
import { NotFoundError } from "@/lib/errors";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { RESOURCES } from "@/services/analytics";
import { assertCan } from "@/services/analytics/context";

export const maxDuration = 60;

type Params = { resource: string };

function resourceOf({ resource }: Params) {
  if (!Object.hasOwn(RESOURCES, resource)) throw new NotFoundError();
  return RESOURCES[resource];
}

export const GET = route<Params>(async (request, params) => {
  const resource = resourceOf(params);
  return resource.read(await requireApiPermission(...resource.any), request.nextUrl.searchParams);
});

const body = z.object({ action: z.string().max(30), data: z.unknown() });

export const POST = route<Params>(async (request, params) => {
  const resource = resourceOf(params);
  const actor = await requireApiPermission(...resource.any);
  const { action: name, data } = body.parse(await request.json());
  const action = resource.actions && Object.hasOwn(resource.actions, name) ? resource.actions[name] : null;
  if (!action) throw new NotFoundError();
  if (action.permission) assertCan(actor, action.permission);
  return action.run(actor, data ?? {});
});
