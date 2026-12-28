import "server-only";
import { z } from "zod";
import { can } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import type { PermissionKey } from "@/lib/rbac";
import type { TenantSession } from "@/types";

export type Actor = TenantSession & { restaurantId: string };

export interface Action {
  permission: PermissionKey;
  run: (actor: Actor, body: unknown) => Promise<unknown>;
}

/** One inventory screen's data and the changes it may request. */
export interface Resource {
  permission: PermissionKey;
  read: (actor: Actor, query: URLSearchParams) => Promise<unknown>;
  actions?: Record<string, Action>;
}

export function action<S extends z.ZodType>(
  permission: PermissionKey,
  schema: S,
  run: (actor: Actor, input: z.infer<S>) => Promise<unknown>
): Action {
  return { permission, run: (actor, body) => run(actor, schema.parse(body)) };
}

export const seesCosts = (actor: Actor) => can(actor, "inventory.costs");

export function assertCan(actor: Actor, permission: PermissionKey) {
  if (!can(actor, permission)) throw new ForbiddenError();
}

export const id = z.string().min(1).max(40);
export const text = z.string().trim().max(500);
export const optionalText = text.transform((v) => v || null).nullish();
export const quantity = z.coerce.number().min(0).max(1_000_000_000);
export const positive = quantity.refine((v) => v > 0, "Enter a value above zero.");
export const money = z.coerce.number().min(0).max(100_000_000);
export const optionalDate = z
  .union([z.literal(""), z.iso.date("Choose a date.")])
  .nullish()
  .transform((v) => (v ? new Date(v) : null));
export const optionalId = z.union([z.literal(""), id]).nullish().transform((v) => v || null);
export const imageUrl = z.union([z.literal(""), z.url().max(500)]).nullish().transform((v) => v || null);
