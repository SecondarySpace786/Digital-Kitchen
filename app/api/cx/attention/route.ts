import { route } from "@/lib/route";
import { requireTenantApiSession } from "@/lib/tenant";
import { activeAttention } from "@/services/cx/recognition.service";

export const GET = route(async () => ({ rows: await activeAttention(await requireTenantApiSession()) }));
