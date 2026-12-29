/**
 * Smart Customer Recognition & Service Attention Engine (Phase 06.5)
 *
 * Rules:
 * - Never matches customers solely on name, table number, IP, or device fingerprint.
 * - Normalizes Pakistani (0300..., +92300..., 0092300...) and international phone numbers.
 * - Flags duplicate/shared contacts as UNCERTAIN so staff verify before revealing history.
 * - Classifies service attention states strictly around staff actions, never punitive labels.
 */

export type MatchConfidence = "HIGH" | "UNCERTAIN" | "NONE";

export type ServiceAttentionState =
  | "CRITICAL"
  | "ATTENTION_REQUIRED"
  | "FOLLOW_UP_PENDING"
  | "RECOVERED"
  | "NORMAL";

export interface RecognizableCustomer {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  totalVisits: number;
}

export interface RecognitionMatch {
  confidence: MatchConfidence;
  matchedBy: "CUSTOMER_ID" | "PHONE" | "EMAIL" | "NONE";
  requiresVerification: boolean;
  reason: string;
  customer: RecognizableCustomer | null;
  candidates: RecognizableCustomer[];
}

export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D+/g, "");
  if (!digits) return "";

  // Pakistani formats: 03001234567 -> +923001234567, 00923001234567 -> +923001234567
  if (digits.startsWith("0092") && digits.length === 14) {
    return `+${digits.slice(2)}`;
  }
  if (digits.startsWith("92") && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.startsWith("0") && digits.length === 11) {
    return `+92${digits.slice(1)}`;
  }
  if (digits.startsWith("3") && digits.length === 10) {
    return `+92${digits}`;
  }
  return `+${digits}`;
}

export function normalizeEmail(raw: string | null | undefined): string {
  if (!raw) return "";
  const clean = raw.trim().toLowerCase();
  if (!clean.includes("@") || clean.length < 5) return "";
  return clean;
}

export function matchCustomer(
  input: {
    customerId?: string | null;
    phone?: string | null;
    email?: string | null;
    isVerifiedIdentity?: boolean;
  },
  directory: readonly RecognizableCustomer[]
): RecognitionMatch {
  if (input.customerId) {
    const exact = directory.find((c) => c.id === input.customerId) ?? null;
    if (exact) {
      return {
        confidence: "HIGH",
        matchedBy: "CUSTOMER_ID",
        requiresVerification: false,
        reason: "Matched by authenticated customer ID.",
        customer: exact,
        candidates: [exact],
      };
    }
  }

  const normPhone = normalizePhone(input.phone);
  if (normPhone) {
    const phoneHits = directory.filter((c) => normalizePhone(c.phone) === normPhone);
    if (phoneHits.length === 1) {
      return {
        confidence: input.isVerifiedIdentity ? "HIGH" : "UNCERTAIN",
        matchedBy: "PHONE",
        requiresVerification: !input.isVerifiedIdentity,
        reason: input.isVerifiedIdentity
          ? "Matched uniquely by verified phone number."
          : "Phone matches one customer record; staff confirmation required before showing history.",
        customer: phoneHits[0],
        candidates: phoneHits,
      };
    }
    if (phoneHits.length > 1) {
      return {
        confidence: "UNCERTAIN",
        matchedBy: "PHONE",
        requiresVerification: true,
        reason: "Multiple customer profiles share this phone number (e.g. family contact).",
        customer: null,
        candidates: phoneHits,
      };
    }
  }

  const normEmail = normalizeEmail(input.email);
  if (normEmail) {
    const emailHits = directory.filter((c) => normalizeEmail(c.email) === normEmail);
    if (emailHits.length === 1) {
      return {
        confidence: input.isVerifiedIdentity ? "HIGH" : "UNCERTAIN",
        matchedBy: "EMAIL",
        requiresVerification: !input.isVerifiedIdentity,
        reason: input.isVerifiedIdentity
          ? "Matched uniquely by verified email address."
          : "Email matches one customer record; verify identity before revealing complaint history.",
        customer: emailHits[0],
        candidates: emailHits,
      };
    }
    if (emailHits.length > 1) {
      return {
        confidence: "UNCERTAIN",
        matchedBy: "EMAIL",
        requiresVerification: true,
        reason: "Multiple customer profiles share this email address.",
        customer: null,
        candidates: emailHits,
      };
    }
  }

  return {
    confidence: "NONE",
    matchedBy: "NONE",
    requiresVerification: false,
    reason: "No reliable identifier matched an existing customer.",
    customer: null,
    candidates: [],
  };
}

export function classifyServiceAttention(complaints: readonly {
  status: string;
  priority: string;
  followUpCompleted?: boolean;
}[]): ServiceAttentionState {
  if (complaints.length === 0) return "NORMAL";

  const unresolved = complaints.filter(
    (c) => c.status !== "RESOLVED" && c.status !== "CLOSED"
  );
  if (unresolved.some((c) => c.priority === "CRITICAL")) return "CRITICAL";
  if (unresolved.length > 0) return "ATTENTION_REQUIRED";

  const needsFollowUp = complaints.some(
    (c) => (c.status === "RESOLVED" || c.status === "CLOSED") && !c.followUpCompleted
  );
  if (needsFollowUp) return "FOLLOW_UP_PENDING";

  return "RECOVERED";
}

export const SERVICE_ATTENTION_META: Record<
  ServiceAttentionState,
  { label: string; badgeClass: string; guidance: string }
> = {
  CRITICAL: {
    label: "Critical Attention",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300",
    guidance: "Escalate immediately to manager on duty and verify order quality personally.",
  },
  ATTENTION_REQUIRED: {
    label: "Service Attention Required",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300",
    guidance: "Double-check preparation, temperature, packaging, and timing before serving.",
  },
  FOLLOW_UP_PENDING: {
    label: "Follow-up Pending",
    badgeClass: "bg-yellow-50 text-yellow-800 border-yellow-300 dark:bg-yellow-950/40 dark:text-yellow-300",
    guidance: "Check in politely with the guest to confirm their experience improved.",
  },
  RECOVERED: {
    label: "Recovered",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300",
    guidance: "Previous service recovery completed successfully. Maintain great service.",
  },
  NORMAL: {
    label: "Normal",
    badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300",
    guidance: "No active service attention requirements.",
  },
};
