import { z } from "zod";
import { RULE_KEYS, RULES, type RuleKey } from "./alerts";
import { HEALTH_KEYS, HEALTH_RULES, type HealthKey, type HealthRules } from "./health";
import { MENU_RULES } from "./menu-engineering";

const number = (min: number, max: number, fallback: number) => z.coerce.number().min(min).max(max).catch(fallback);

const healthRule = (key: HealthKey) => z.object({ weight: number(0, 100, HEALTH_RULES[key].weight), bad: number(-1000, 1000, HEALTH_RULES[key].bad), good: number(-1000, 1000, HEALTH_RULES[key].good) }).catch(HEALTH_RULES[key]);
const alertRule = (key: RuleKey) => z.object({ on: z.boolean().catch(true), limit: number(0, 100_000_000, RULES[key].limit) }).catch({ on: true, limit: RULES[key].limit });
const record = <K extends string, V extends z.ZodType>(keys: readonly K[], make: (key: K) => V) => z.object(Object.fromEntries(keys.map((k) => [k, make(k)])) as Record<K, V>);

/** Reads any stored version: a missing or damaged part falls back to its default. */
export const settingsSchema = z.object({
  health: record(HEALTH_KEYS, healthRule).catch(HEALTH_RULES).default(HEALTH_RULES),
  alerts: z.preprocess((v) => v ?? {}, z.object(Object.fromEntries(RULE_KEYS.map((k) => [k, z.preprocess((v) => v ?? {}, alertRule(k))])) as unknown as Record<RuleKey, z.ZodType<{ on: boolean; limit: number }>>)),
  menu: z.preprocess((v) => v ?? {}, z.object({ popularity: number(10, 200, MENU_RULES.popularity), minGroupSales: number(0, 100_000, MENU_RULES.minGroupSales), newDays: number(0, 365, MENU_RULES.newDays), byCategory: z.boolean().catch(MENU_RULES.byCategory) })),
  forecast: z.preprocess((v) => v ?? {}, z.object({
    /** Days the owner marked as unusual, such as a wedding order or a power cut. */
    excluded: z.array(z.iso.date()).max(400).catch([]),
    safetyPercent: number(0, 200, 0),
  })),
});
export type AnalyticsSettings = z.infer<typeof settingsSchema>;
export const DEFAULT_SETTINGS: AnalyticsSettings = settingsSchema.parse({});

/** What the settings form may send. Weights must make a whole. */
export const settingsInput = settingsSchema.partial().superRefine((input, ctx) => {
  if (!input.health) return;
  const sum = HEALTH_KEYS.reduce((total, k) => total + (input.health as HealthRules)[k].weight, 0);
  if (Math.round(sum * 100) !== 10_000) ctx.addIssue({ code: "custom", path: ["health"], message: `The weights must add up to 100. They add up to ${Math.round(sum * 100) / 100}.` });
  for (const k of HEALTH_KEYS) if ((input.health as HealthRules)[k].bad === (input.health as HealthRules)[k].good) ctx.addIssue({ code: "custom", path: ["health"], message: "The lowest and the highest score need different values." });
});
