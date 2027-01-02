/** Remembers the branch a person worked in last. Access is checked again on every request. */
export const BRANCH_COOKIE = "tableos_branch";
/** Names the branch a browser tab was drawn for, so a tab never writes to the branch of another tab. */
export const BRANCH_HEADER = "x-branch";
/** Written by proxy.ts on every API request, whatever the browser sent. */
export const METHOD_HEADER = "x-tableos-method";

export const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const BRANCH_STATUSES = {
  ACTIVE: { label: "Open", tone: "green" },
  CLOSED: { label: "Temporarily closed", tone: "amber" },
  SUSPENDED: { label: "Suspended", tone: "red" },
  SCHEDULED: { label: "Opening soon", tone: "blue" },
  ARCHIVED: { label: "Archived", tone: "zinc" },
} as const;

export type BranchStatus = keyof typeof BRANCH_STATUSES;
export type BranchKind = "BRANCH" | "WAREHOUSE";

/** Staff can work in the branch. */
export const isOperating = (status: string) => status === "ACTIVE" || status === "CLOSED" || status === "SCHEDULED";

/** Which changes of status are allowed. */
export const NEXT_STATUS: Record<BranchStatus, BranchStatus[]> = {
  ACTIVE: ["CLOSED", "SUSPENDED", "ARCHIVED"],
  CLOSED: ["ACTIVE", "SUSPENDED", "ARCHIVED"],
  SUSPENDED: ["ACTIVE", "ARCHIVED"],
  SCHEDULED: ["ACTIVE", "ARCHIVED"],
  ARCHIVED: ["SUSPENDED"],
};

export interface BranchLike {
  restaurantId: string;
  organizationId: string;
  region: string | null;
}

export interface GrantLike {
  organizationId: string;
  scope: string;
  branchIds: string[];
  region: string | null;
}

const sameText = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export function covers(grant: GrantLike, branch: BranchLike) {
  if (grant.organizationId !== branch.organizationId) return false;
  if (grant.scope === "ALL") return true;
  if (grant.scope === "REGION") return sameText(grant.region, branch.region);
  return grant.branchIds.includes(branch.restaurantId);
}

/** The cookie belongs to one person, so the next one on the same device starts in their own branch. */
export const writeChoice = (userId: string, branchId: string) => `${userId}.${branchId}`;
export function readChoice(value: string | undefined, userId: string) {
  const [owner, branchId] = value?.split(".") ?? [];
  return owner === userId && branchId ? branchId : null;
}

/** Next free code such as GJT-02, from the city or the name. */
export function suggestCode(from: string, taken: string[]) {
  const letters = from.toUpperCase().replace(/[^A-Z]/g, "");
  const consonants = letters.slice(1).replace(/[AEIOU]/g, "");
  const prefix = (letters.slice(0, 1) + consonants + letters.slice(1) + "XXX").slice(0, 3);
  const used = new Set(taken.map((code) => code.toUpperCase()));
  for (let n = 1; ; n += 1) {
    const code = `${prefix}-${String(n).padStart(2, "0")}`;
    if (!used.has(code)) return code;
  }
}

/** The name of today's holiday in the branch's own calendar, or null on a working day. */
export function holidayOn(holidays: unknown, now: Date, timezone: string): string | null {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const found = (Array.isArray(holidays) ? holidays : []).find((h: { date?: string } | null) => h?.date === today) as { name?: string } | undefined;
  return found ? found.name || "holiday" : null;
}
