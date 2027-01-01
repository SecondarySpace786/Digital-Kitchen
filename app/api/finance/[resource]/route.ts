import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { once } from "@/lib/idempotency";
import { requireApiPermission } from "@/lib/tenant";
import { RESOURCES } from "@/services/finance";
import { assertCan } from "@/services/finance/context";

export const maxDuration = 300;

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
    const actor = await requireApiPermission(resource.permission);
    return NextResponse.json(await resource.read(actor, request.nextUrl.searchParams));
  } catch (error) {
    return handleApiError(error);
  }
}

const bodySchema = z.object({ action: z.string(), data: z.unknown() });

export async function POST(request: NextRequest, context: Context) {
  try {
    const resource = await open(context);
    const actor = await requireApiPermission("finance.view", "finance.submit", "finance.drawer", "finance.post");
    const { action: name, data } = bodySchema.parse(await request.json());
    const action = resource.actions && Object.hasOwn(resource.actions, name) ? resource.actions[name] : null;
    if (!action) throw new NotFoundError();
    assertCan(actor, action.permission);
    return await once(actor, request, () => action.run(actor, data ?? {}));
  } catch (error) {
    return handleApiError(error);
  }
}
