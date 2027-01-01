import "server-only";
import { tableCheck } from "@/lib/table-check";

const check = tableCheck(["AiSettings", "AiConversation", "AiMessage", "AiAction"], "prisma/phase10.sql", "ASSISTANT_SETUP_NEEDED");

export const assistantReady = check.isReady;
export const requireAssistantTables = check.require;
