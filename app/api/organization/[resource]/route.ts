import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { once } from "@/lib/idempotency";
import { RESOURCES } from "@/services/organization";
import { requireAny } from "@/services/organization/context";
import { requireOrganizationActor } from "@/services/organization/session";

export const maxDuration = 120;

type Context = { params: Promise<{ resource: string }> };

async function open(context: Context) {
  await connection();
  const { resource: name } = await context.params;
  const resource = Object.hasOwn(RESOURCES, name) ? RESOURCES[name] : null;
  if (!resource) throw new NotFoundError();
  return resource;
}

export async function GET(request: NextRequest, context: Context) {
  try {
    const resource = await open(context);
    const actor = await requireOrganizationActor();
    requireAny(actor, resource.any);
    const result = await resource.read(actor, request.nextUrl.searchParams);
    return result instanceof Response ? result : NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

const bodySchema = z.object({ action: z.string(), data: z.unknown() });

export async function POST(request: NextRequest, context: Context) {
  try {
    const resource = await open(context);
    const actor = await requireOrganizationActor();
    const { action: name, data } = bodySchema.parse(await request.json());
    const action = resource.actions && Object.hasOwn(resource.actions, name) ? resource.actions[name] : null;
    if (!action) throw new NotFoundError();
    requireAny(actor, action.any);
    return await once(actor, request, () => action.run(actor, data ?? {}));
  } catch (error) {
    return handleApiError(error);
  }
}
