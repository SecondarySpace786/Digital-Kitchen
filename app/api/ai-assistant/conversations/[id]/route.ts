import { z } from "zod";
import { route } from "@/lib/route";
import { requireApiPermission } from "@/lib/tenant";
import { deleteConversations, openConversation, renameConversation } from "@/services/ai/conversations.service";

type Params = { id: string };
const rename = z.object({ title: z.string().trim().min(1, "Write a name.").max(60) });

export const GET = route<Params>(async (_, { id }) => openConversation(await requireApiPermission("ai.use"), id));
export const PATCH = route<Params>(async (request, { id }) => renameConversation(await requireApiPermission("ai.use"), id, rename.parse(await request.json()).title));
export const DELETE = route<Params>(async (_, { id }) => deleteConversations(await requireApiPermission("ai.use"), id));
