import { z } from "zod";
import { isStrongPassword, isWeakPin, PIN_LENGTH } from "@/lib/credentials";
import {
  EMPLOYEE_DOCUMENT_CATEGORIES,
  SHIFT_PRESETS,
  WEEK_DAYS,
  type EmployeeDocumentCategory,
  type ShiftKey,
} from "@/lib/employee";
import { PERMISSION_DEFINITIONS, type PermissionKey } from "@/lib/rbac";

export const STAFF_ROLES = [
  "MANAGER",
  "KITCHEN",
  "WAITER",
  "CASHIER",
  "RIDER",
  "RECEPTIONIST",
  "CLEANING",
  "ACCOUNTANT",
] as const;

const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((p) => p.key) as [PermissionKey, ...PermissionKey[]];
const time = z.string().regex(/^\d{2}:\d{2}$/, "Use a 24-hour time.");

export const pinSchema = z
  .string()
  .regex(new RegExp(`^\\d{${PIN_LENGTH}}$`), `Use ${PIN_LENGTH} digits.`)
  .refine((pin) => !isWeakPin(pin), "Choose a less predictable PIN.");

export const passwordSchema = z
  .string()
  .max(100)
  .refine(isStrongPassword, "Use 8+ characters with upper and lower case letters and a number.");

export const employeeDocumentSchema = z.object({
  id: z.string().min(1).max(80),
  category: z.enum(
    Object.keys(EMPLOYEE_DOCUMENT_CATEGORIES) as [
      EmployeeDocumentCategory,
      ...EmployeeDocumentCategory[],
    ]
  ),
  label: z.string().trim().max(120),
  originalName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(120),
  ext: z.string().trim().min(1).max(12),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
  uploadedAt: z.string().min(1).max(60),
  publicId: z.string().min(1).max(300),
  provider: z.enum(["cloudinary", "local"]),
});

export const personalSchema = z.object({
  name: z.string().trim().min(2, "Full name is required.").max(80),
  email: z.union([z.literal(""), z.email("Enter a valid email.").max(200)]),
  phone: z.union([z.literal(""), z.string().regex(/^\+\d{7,15}$/, "Enter a valid phone number.")]),
  avatarUrl: z.union([z.literal(""), z.url().max(500)]),
  joinedAt: z.union([z.literal(""), z.iso.date("Choose a date.")]),
  address: z.string().trim().max(200),
  documents: z.array(employeeDocumentSchema).max(20).optional(),
});

export const accessSchema = z.object({
  role: z.enum(STAFF_ROLES),
  customRoleId: z.string().nullable(),
  permissionOverrides: z.partialRecord(z.enum(PERMISSION_KEYS), z.boolean()).nullable(),
});

export const assignmentSchema = z.object({
  tableIds: z.array(z.string()).max(500),
  zones: z.array(z.string().max(60)).max(50),
  stationIds: z.array(z.string()).max(50),
  riderCode: z.string().max(30).nullable(),
  schedule: z
    .object({
      shift: z.enum(Object.keys(SHIFT_PRESETS) as [ShiftKey, ...ShiftKey[]]),
      start: time,
      end: time,
      days: z.array(z.enum(WEEK_DAYS)),
    })
    .nullable(),
});

export const credentialSchema = z.object({
  pin: pinSchema.nullable(),
  password: passwordSchema.nullable(),
  mustChangeCredential: z.boolean(),
});

export const createEmployeeSchema = personalSchema
  .extend(accessSchema.shape)
  .extend(assignmentSchema.shape)
  .extend(credentialSchema.shape)
  .extend({
    status: z.enum(["ACTIVE", "INACTIVE", "PENDING"]),
    sendInvite: z.boolean(),
  })
  .superRefine((value, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const invited = value.status === "PENDING" || value.sendInvite;
    if (invited && !value.email) fail("email", "An invitation needs an email address.");
    if (value.status !== "PENDING" && !value.pin && !value.password) {
      fail("pin", "Set a PIN or a password, or invite the employee to choose one.");
    }
  });

export const updateEmployeeSchema = personalSchema
  .extend(accessSchema.shape)
  .extend(assignmentSchema.shape)
  .partial();

export const employeeActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set-credentials"), ...credentialSchema.shape }),
  z.object({ action: z.literal("invite") }),
  z.object({ action: z.literal("revoke-sessions") }),
  z.object({ action: z.literal("deactivate") }),
  z.object({ action: z.literal("reactivate") }),
]);

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type EmployeeAction = z.infer<typeof employeeActionSchema>;
export type CredentialInput = z.infer<typeof credentialSchema>;
