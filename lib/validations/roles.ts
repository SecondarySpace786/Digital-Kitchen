import { z } from "zod";
import { PERMISSION_DEFINITIONS } from "@/lib/rbac";

export const createCustomRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).optional(),
  baseRole: z.enum([
    "MANAGER",
    "KITCHEN",
    "WAITER",
    "CASHIER",
    "RIDER",
    "RECEPTIONIST",
    "CLEANING",
    "ACCOUNTANT",
  ]),
  color: z.string().trim().max(20).optional(),
  scope: z
    .enum([
      "ENTIRE_RESTAURANT",
      "ASSIGNED_ZONE",
      "ASSIGNED_TABLES",
      "ASSIGNED_STATION",
      "ASSIGNED_DELIVERIES",
      "OWN_RECORDS",
      "CURRENT_SHIFT",
      "NO_ACCESS",
    ])
    .optional(),
  permissions: z
    .partialRecord(z.enum(PERMISSION_DEFINITIONS.map((p) => p.key)), z.boolean())
    .optional(),
});

export const updateCustomRoleSchema = createCustomRoleSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });
