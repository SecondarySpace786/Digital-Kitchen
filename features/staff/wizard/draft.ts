import type { CountryCode } from "libphonenumber-js";
import { normalizePhoneToE164 } from "@/components/ui/InternationalPhoneInput";
import { PIN_LENGTH } from "@/lib/credentials";
import { contactEmail, type EmployeeDocument, type WorkSchedule } from "@/lib/employee";
import { resolveEmail } from "@/lib/email-address";
import type { PermissionMap } from "@/lib/rbac";
import {
  accessSchema,
  assignmentSchema,
  passwordSchema,
  personalSchema,
  pinSchema,
  STAFF_ROLES,
} from "@/lib/validations/employee";
import type { StaffMember } from "@/services/staff.service";

export type StaffRoleKey = (typeof STAFF_ROLES)[number];

export interface Draft {
  name: string;
  email: string;
  phone: string;
  country: CountryCode;
  avatarUrl: string;
  joinedAt: string;
  address: string;
  documents: EmployeeDocument[];
  role: StaffRoleKey;
  customRoleId: string | null;
  permissionOverrides: PermissionMap;
  tableIds: string[];
  zones: string[];
  stationIds: string[];
  riderCode: string | null;
  schedule: WorkSchedule | null;
  usePin: boolean;
  usePassword: boolean;
  pin: string;
  confirmPin: string;
  password: string;
  confirmPassword: string;
  mustChangeCredential: boolean;
  status: "ACTIVE" | "INACTIVE" | "PENDING";
  sendInvite: boolean;
}

export type Errors = Partial<Record<string, string>>;
export type Update = (patch: Partial<Draft>) => void;

export const emptyDraft = (): Draft => ({
  name: "",
  email: "",
  phone: "",
  country: "PK",
  avatarUrl: "",
  joinedAt: new Date().toLocaleDateString("en-CA"),
  address: "",
  documents: [],
  role: "WAITER",
  customRoleId: null,
  permissionOverrides: {},
  tableIds: [],
  zones: [],
  stationIds: [],
  riderCode: null,
  schedule: null,
  usePin: true,
  usePassword: false,
  pin: "",
  confirmPin: "",
  password: "",
  confirmPassword: "",
  mustChangeCredential: true,
  status: "ACTIVE",
  sendInvite: false,
});

export function draftFrom(member: StaffMember): Draft {
  const { workProfile } = member;
  return {
    ...emptyDraft(),
    name: member.name,
    email: contactEmail(member.email),
    phone: member.phone ?? "",
    avatarUrl: member.avatarUrl ?? "",
    joinedAt: member.joinedAt?.slice(0, 10) ?? "",
    address: member.address ?? "",
    documents: workProfile.documents ?? [],
    role: (STAFF_ROLES as readonly string[]).includes(member.role) ? (member.role as StaffRoleKey) : "MANAGER",
    customRoleId: member.customRoleId,
    permissionOverrides: (member.permissionOverrides ?? {}) as PermissionMap,
    tableIds: member.assignedTables.map((t) => t.id),
    zones: workProfile.zones,
    stationIds: workProfile.stationIds.length
      ? workProfile.stationIds
      : member.assignedStationId ? [member.assignedStationId] : [],
    riderCode: workProfile.riderCode,
    schedule: workProfile.schedule,
  };
}

const personal = (draft: Draft) => ({
  name: draft.name,
  email: draft.email.trim() ? resolveEmail(draft.email) : "",
  phone: draft.phone.trim() ? (normalizePhoneToE164(draft.phone, draft.country) ?? draft.phone) : "",
  avatarUrl: draft.avatarUrl,
  joinedAt: draft.joinedAt,
  address: draft.address,
  documents: draft.documents,
});

/** The fields shared by creating and editing. */
export function profilePayload(draft: Draft, isOwner: boolean) {
  const access = isOwner
    ? {
        customRoleId: draft.customRoleId,
        permissionOverrides: Object.keys(draft.permissionOverrides).length ? draft.permissionOverrides : null,
      }
    : {};
  return {
    ...personal(draft),
    ...access,
    role: draft.role,
    tableIds: draft.role === "WAITER" ? draft.tableIds : [],
    zones: draft.zones,
    stationIds: draft.stationIds,
    riderCode: draft.role === "RIDER" ? draft.riderCode : null,
    schedule: draft.schedule,
  };
}

export function createPayload(draft: Draft, isOwner: boolean) {
  const pending = draft.status === "PENDING";
  return {
    customRoleId: null,
    permissionOverrides: null,
    ...profilePayload(draft, isOwner),
    pin: !pending && draft.usePin ? draft.pin : null,
    password: !pending && draft.usePassword ? draft.password : null,
    mustChangeCredential: draft.mustChangeCredential,
    status: draft.status,
    sendInvite: draft.sendInvite,
  };
}

function issues(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }): Errors {
  if (result.success) return {};
  return Object.fromEntries(result.error!.issues.map((i) => [String(i.path[0]), i.message]));
}

function credentialErrors(draft: Draft): Errors {
  const errors: Errors = {};
  const invited = draft.status === "PENDING" || draft.sendInvite;
  if (invited && !draft.email.trim()) errors.status = "Add an email in step 1 to send an invitation.";
  if (draft.status === "PENDING") return errors;
  if (!draft.usePin && !draft.usePassword) errors.method = "Choose at least one way to sign in.";
  if (draft.usePin) {
    const pin = pinSchema.safeParse(draft.pin);
    if (!pin.success) errors.pin = pin.error.issues[0].message;
    else if (draft.pin !== draft.confirmPin) errors.confirmPin = `Enter the same ${PIN_LENGTH} digits.`;
  }
  if (draft.usePassword) {
    const password = passwordSchema.safeParse(draft.password);
    if (!password.success) errors.password = password.error.issues[0].message;
    else if (draft.password !== draft.confirmPassword) errors.confirmPassword = "The passwords differ.";
  }
  return errors;
}

export const STEPS = ["personal", "role", "assignments", "credentials", "review"] as const;
export type StepId = (typeof STEPS)[number];

export function validateStep(step: StepId, draft: Draft): Errors {
  if (step === "personal") return issues(personalSchema.safeParse(personal(draft)));
  if (step === "role") {
    return issues(accessSchema.safeParse({ role: draft.role, customRoleId: draft.customRoleId, permissionOverrides: draft.permissionOverrides }));
  }
  if (step === "assignments") {
    return issues(assignmentSchema.safeParse({ ...draft, riderCode: draft.riderCode }));
  }
  return step === "credentials" ? credentialErrors(draft) : {};
}
