export type ServiceAttentionState =
  | "CRITICAL"
  | "ATTENTION_REQUIRED"
  | "FOLLOW_UP_PENDING"
  | "RECOVERED"
  | "NORMAL";

/** Pakistani numbers in any common form, and other international numbers, as +<digits>. */
export function normalizePhone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D+/g, "").replace(/^00/, "");
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 11) return `+92${digits.slice(1)}`;
  if (digits.startsWith("3") && digits.length === 10) return `+92${digits}`;
  return `+${digits}`;
}

export function normalizeEmail(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim().toLowerCase();
  return /^\S+@\S+\.\S+$/.test(clean) ? clean : "";
}

export interface KnownCustomer {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
}

export interface Identity {
  /** A customer record staff chose themselves. */
  customerId?: string | null;
  /** An email this person proved they own. */
  verifiedEmail?: string | null;
  /** Contact details somebody typed. They only ever suggest a match. */
  phone?: string | null;
  email?: string | null;
}

export interface RecognitionMatch {
  confidence: "CONFIRMED" | "UNCERTAIN" | "NONE";
  matchedBy: "CUSTOMER_ID" | "VERIFIED_EMAIL" | "PHONE" | "EMAIL" | "NONE";
  customerId: string | null;
  candidates: string[];
}

/** Names, tables, addresses and devices are never considered. */
export function matchCustomer(identity: Identity, known: readonly KnownCustomer[]): RecognitionMatch {
  const chosen = identity.customerId && known.find((c) => c.id === identity.customerId);
  if (chosen) return { confidence: "CONFIRMED", matchedBy: "CUSTOMER_ID", customerId: chosen.id, candidates: [chosen.id] };

  const byEmail = (email: string) => (email ? known.filter((c) => normalizeEmail(c.email) === email) : []);
  const verified = byEmail(normalizeEmail(identity.verifiedEmail));
  if (verified.length === 1) {
    return { confidence: "CONFIRMED", matchedBy: "VERIFIED_EMAIL", customerId: verified[0].id, candidates: [verified[0].id] };
  }

  const phone = normalizePhone(identity.phone);
  const phoneHits = phone ? known.filter((c) => normalizePhone(c.phone) === phone) : [];
  const emailHits = verified.length ? verified : byEmail(normalizeEmail(identity.email));
  const candidates = [...new Set([...phoneHits, ...emailHits].map((c) => c.id))];
  if (!candidates.length) return { confidence: "NONE", matchedBy: "NONE", customerId: null, candidates };
  return { confidence: "UNCERTAIN", matchedBy: phoneHits.length ? "PHONE" : "EMAIL", customerId: null, candidates };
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
