import { query, route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { deleteConversations, listConversations } from "@/services/ai/conversations.service";

/** The signed-in person's own conversations. */
export const GET = route(async (request) => listConversations(await requireApiPermission("ai.use"), (query(request).search ?? "").slice(0, 80)));
export const DELETE = route(async () => deleteConversations(await requireApiPermission("ai.use")));
