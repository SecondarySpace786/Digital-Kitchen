import "server-only";
import type { AiAction, Prisma } from "@prisma/client";
import { ZodError } from "zod";
import type { Draft } from "@/lib/ai/answer";
import type { ActionKind, Command } from "@/lib/ai/commands";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { Actor } from "@/services/inventory/context";
import { ACTIONS, type Values } from "./actions";
import { requireAssistantTables } from "./ready";
import type { Asking } from "./context";

/** A prepared action is good for fifteen minutes. After that prices, stock or roles may have changed. */
const VALID_MS = 15 * 60_000;
const upper = (text: string) => text.replace(/^./, (c) => c.toUpperCase());

const own = (actor: Actor) => ({ restaurantId: actor.restaurantId, userId: actor.userId });
const stateOf = (row: AiAction, now = new Date()): Draft["state"] => (row.status === "DRAFT" ? (row.expiresAt < now ? "EXPIRED" : "DRAFT") : row.status === "RUNNING" ? "FAILED" : (row.status as Draft["state"]));

async function view(actor: Actor, row: AiAction): Promise<Draft> {
  const action = ACTIONS[row.kind as ActionKind];
  const state = stateOf(row);
  return { id: row.id, kind: row.kind, title: action.title, note: action.note, fields: state === "DRAFT" && can(actor, ...action.any) ? await action.fields(actor) : [], values: row.values as Values, expiresAt: row.expiresAt.toISOString(), state, result: (row.result as Draft["result"]) ?? undefined };
}

export async function draftsOf(actor: Actor, ids: string[]) {
  if (!ids.length) return new Map<string, Draft>();
  const rows = await prisma.aiAction.findMany({ where: { id: { in: ids }, ...own(actor) } });
  return new Map(await Promise.all(rows.map(async (row) => [row.id, await view(actor, row)] as const)));
}

/** Writes down what was asked for, without doing any of it. */
export async function prepare(asking: Asking, command: Command): Promise<Draft> {
  const { actor, now } = asking;
  const action = ACTIONS[command.kind];
  if (actor.previewLabel || !can(actor, ...action.any)) throw new ForbiddenError("Your role cannot do this.");
  await requireAssistantTables();
  const empty = (await action.fields(actor)).find((f) => f.required && f.type === "select" && !f.options?.length);
  if (empty) throw new ConflictError(action.before ?? `There is no ${empty.label.toLowerCase()} to choose from yet. Add one first.`);
  const values = await action.start(asking, { ...command, about: upper(command.about) });
  const row = await prisma.aiAction.create({ data: { ...own(actor), kind: command.kind, values: values as Prisma.InputJsonValue, expiresAt: new Date(now.getTime() + VALID_MS) } });
  return view(actor, row);
}

/** Runs a prepared action once, for the person who asked for it, with the permissions they have now. */
export async function confirm(actor: Actor, id: string, values: Values): Promise<Draft> {
  await requireAssistantTables();
  if (actor.previewLabel) throw new ForbiddenError("A previewed role cannot change anything.");
  const row = await prisma.aiAction.findFirst({ where: { id, ...own(actor) } });
  if (!row) throw new NotFoundError("This prepared action no longer exists.");
  const action = ACTIONS[row.kind as ActionKind];
  if (!can(actor, ...action.any)) throw new ForbiddenError("Your role can no longer do this.");
  const input = action.schema.parse(values);

  // Only one request can move it out of DRAFT, so a double click or a second tab changes nothing.
  const claimed = await prisma.aiAction.updateMany({ where: { id, ...own(actor), status: "DRAFT", expiresAt: { gt: new Date() } }, data: { status: "RUNNING", values: input as Prisma.InputJsonValue } });
  if (!claimed.count) {
    const current = await prisma.aiAction.findFirstOrThrow({ where: { id, ...own(actor) } });
    if (current.status === "DONE") return view(actor, current);
    throw new ConflictError(stateOf(current) === "EXPIRED" ? "This draft is older than 15 minutes. Ask again to get a new one." : "This action was already handled.");
  }
  try {
    const result = await action.run(actor, input);
    const done = await prisma.aiAction.update({ where: { id }, data: { status: "DONE", result } });
    await recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: `Confirmed with the assistant: ${action.title}`, entityType: "AiAction", entityId: id });
    return view(actor, done);
  } catch (error) {
    // A refused input can be corrected and confirmed again. Anything else ends the draft, because part of it may have happened.
    const again = error instanceof ZodError || (error instanceof AppError && error.statusCode < 500);
    await prisma.aiAction.update({ where: { id }, data: again ? { status: "DRAFT" } : { status: "FAILED", result: { text: "This could not be completed. Check the page before you try again." } } });
    throw error;
  }
}

export async function cancel(actor: Actor, id: string): Promise<Draft> {
  await requireAssistantTables();
  await prisma.aiAction.updateMany({ where: { id, ...own(actor), status: "DRAFT" }, data: { status: "CANCELLED" } });
  const row = await prisma.aiAction.findFirst({ where: { id, ...own(actor) } });
  if (!row) throw new NotFoundError("This prepared action no longer exists.");
  return view(actor, row);
}
