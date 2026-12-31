import type { Cell } from "@/lib/csv";
import { growth, type Growth } from "./growth";

export type Unit = "MONEY" | "NUMBER" | "PERCENT" | "MINUTES" | "HOURS" | "DAYS" | "KM" | "RATING" | "TEXT" | "DATE";
/** Opens the records behind a figure. */
export interface Drill { list: string; params?: Record<string, string> }

export interface Card {
  key: string;
  label: string;
  unit: Unit;
  value: number | null;
  /** What the figure counts, in one or two plain sentences. */
  help: string;
  growth?: Growth;
  lowerIsBetter?: boolean;
  /** An answer in words, such as a weekday. The value then stands beside it. */
  text?: string;
  /** Set when the figure is an estimate or misses something. */
  caution?: string;
  spark?: number[];
  drill?: Drill;
  href?: string;
}

export interface Column { key: string; label: string; unit: Unit }
export type Row = Record<string, string | number | null> & { id: string };
export interface Table { id: string; title: string; note?: string; columns: Column[]; rows: Row[]; /** Total of all rows. */ total?: Record<string, number | null>; drill?: { list: string; param: string }; empty?: string }

export interface Series { key: string; label: string }
export interface Chart {
  id: string;
  title: string;
  note?: string;
  /** `columns` and `lines` run over time or an ordered scale; `bars` compares named things. */
  type: "columns" | "lines" | "bars";
  unit: Unit;
  series: Series[];
  rows: ({ at: string; label?: string } & Record<string, string | number | null | undefined>)[];
  drill?: { list: string; param: string };
  empty?: string;
}

export interface Notice { tone: "info" | "warning"; text: string }

export interface Sheet {
  notices: Notice[];
  cards: Card[];
  charts: Chart[];
  tables: Table[];
  /** Data for the tabs that have their own screen, such as the heatmap. */
  extra?: unknown;
}

export const sheet = (parts: Partial<Sheet>): Sheet => ({ notices: [], cards: [], charts: [], tables: [], ...parts });
export const col = (key: string, label: string, unit: Unit = "TEXT"): Column => ({ key, label, unit });
export const money = (key: string, label: string) => col(key, label, "MONEY");
export const count = (key: string, label: string) => col(key, label, "NUMBER");
export const share = (key: string, label: string) => col(key, label, "PERCENT");

/** A card with its change against the period before. */
export function kpi(key: string, label: string, unit: Unit, value: number | null, help: string, more: Partial<Card> & { previous?: number | null } = {}): Card {
  const { previous, ...rest } = more;
  return { key, label, unit, value, help, ...rest, ...(value !== null && previous !== null && previous !== undefined ? { growth: growth(value, previous) } : {}) };
}

const DIGITS: Partial<Record<Unit, number>> = { MONEY: 2, PERCENT: 2, HOURS: 2, KM: 2, RATING: 2, MINUTES: 1, DAYS: 1 };
const SUFFIX: Partial<Record<Unit, string>> = { PERCENT: "%", MINUTES: " min", HOURS: " h", DAYS: " days", KM: " km" };

export function show(value: string | number | null | undefined, unit: Unit, currency = "") {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") return value;
  const text = value.toLocaleString("en-US", { maximumFractionDigits: DIGITS[unit] ?? 2, minimumFractionDigits: unit === "MONEY" && !Number.isInteger(value) ? 2 : 0 });
  return unit === "MONEY" && currency ? `${currency} ${text}` : `${text}${SUFFIX[unit] ?? ""}`;
}

export interface Grid { title: string; columns: string[]; rows: Cell[][]; units: Unit[]; note?: string }

export const KEY_FIGURES = "Key figures";

/** Every figure of a sheet as plain tables, for CSV, Excel and PDF. */
export function gridsOf({ cards, charts, tables }: Sheet, currency: string): Grid[] {
  const heading = (label: string, unit: Unit) => (unit === "MONEY" ? `${label} (${currency})` : unit === "PERCENT" ? `${label} (%)` : unit === "MINUTES" ? `${label} (minutes)` : unit === "HOURS" ? `${label} (hours)` : label);
  return [
    ...(cards.length ? [{
      title: KEY_FIGURES, units: ["TEXT", "TEXT", "TEXT", "PERCENT", "TEXT"] as Unit[], columns: ["Figure", "Value", "Period before", "Change (%)", "Note"],
      rows: cards.map((c): Cell[] => [c.label, [c.text, show(c.value, c.unit, currency)].filter(Boolean).join(": "), c.growth ? show(c.growth.previous, c.unit, currency) : "", c.growth?.change ?? null, c.caution ?? ""]),
    }] : []),
    ...charts.filter((c) => c.rows.length).map((c) => ({ title: c.title, note: c.note, units: ["TEXT" as Unit, ...c.series.map(() => c.unit)], columns: ["", ...c.series.map((s) => heading(s.label, c.unit))], rows: c.rows.map((r): Cell[] => [r.label ?? r.at, ...c.series.map((s) => (r[s.key] as Cell) ?? null)]) })),
    ...tables.map((t) => ({
      title: t.title, note: t.note, units: t.columns.map((c) => c.unit), columns: t.columns.map((c) => heading(c.label, c.unit)),
      rows: [...t.rows.map((r) => t.columns.map((c): Cell => r[c.key] ?? null)), ...(t.total ? [t.columns.map((c, i): Cell => (i === 0 ? "Total" : t.total![c.key] ?? null))] : [])],
    })),
  ];
}
