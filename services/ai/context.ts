import "server-only";
import type { Answer, AnswerPart } from "@/lib/ai/answer";
import type { Ask } from "@/lib/ai/ask";
import { pick } from "@/lib/ai/phrases";
import type { Language } from "@/lib/ai/language";
import { can } from "@/lib/access";
import { show, type Card, type Unit } from "@/lib/analytics/sheet";
import type { PermissionKey } from "@/lib/rbac";
import type { Profile } from "@/services/analytics/context";
import type { Actor } from "@/services/inventory/context";
import type { OrgActor } from "@/services/organization/context";

/** Who is asking, about which restaurant, at what moment and in which language. */
export interface Asking { actor: Actor; profile: Profile; now: Date; language: Language; origin: string; /** Set when the person may see more than one branch. */ organization?: OrgActor }
export type Tool = (asking: Asking, ask: Ask) => Promise<AnswerPart>;

export const tell = (asking: Asking) => (en: string, roman: string, ur: string) => pick(asking.language, en, roman, ur);
export const amount = (asking: Asking, value: number | null, unit: Unit = "MONEY") => show(value, unit, asking.profile.currency);
export const allowed = (asking: Asking, ...keys: PermissionKey[]) => can(asking.actor, ...keys);
export const plainCard = (key: string, label: string, value: number | null, help: string, more: Partial<Card> = {}): Card => ({ key, label, unit: "NUMBER", value, help, ...more });
export const clock = (asking: Asking, at: Date) => at.toLocaleTimeString("en-GB", { timeZone: asking.profile.timezone, hour: "2-digit", minute: "2-digit" });
export const dayAndTime = (asking: Asking, at: Date) => at.toLocaleString("en-GB", { timeZone: asking.profile.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const basisOf = ({ profile, now }: Asking, more: Partial<NonNullable<Answer["basis"]>> = {}): NonNullable<Answer["basis"]> => ({ timezone: profile.timezone, currency: profile.currency, updatedAt: now.toISOString(), ...more });
