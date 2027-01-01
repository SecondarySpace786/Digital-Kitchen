import type { Card, Chart, Notice, Table } from "@/lib/analytics/sheet";
import type { Ask } from "./ask";
import type { Language } from "./language";

export type Tone = "good" | "warning" | "bad" | "plain";
export interface Item { id: string; title: string; subtitle?: string; badge?: string; tone?: Tone; href?: string }
export interface QrLink { label: string; link: string; image: string }

/** Where the words of an answer come from. Figures always come from the restaurant's records. */
export type Origin = "records" | "gemini" | "sample" | "app";

export interface Field { key: string; label: string; type: "text" | "number" | "date" | "datetime" | "select" | "textarea" | "tel" | "checkbox"; required?: boolean; options?: { value: string; label: string }[]; min?: number; max?: number; hint?: string }
/** Something the assistant has prepared and a person has to confirm. */
export interface Draft { id: string; kind: string; title: string; note: string; fields: Field[]; values: Record<string, string | number | boolean>; expiresAt: string; state: "DRAFT" | "DONE" | "CANCELLED" | "EXPIRED" | "FAILED"; result?: { text: string; href?: string } }

export interface Answer {
  language: Language;
  text: string;
  origin: Origin;
  ask?: Ask;
  cards?: Card[];
  charts?: Chart[];
  table?: Table;
  items?: Item[];
  notices?: Notice[];
  qr?: QrLink[];
  draft?: Draft;
  source?: { label: string; href: string };
  /** What the figures cover: the days, the clock, the currency and when they were read. */
  basis?: { period?: string; from?: string; to?: string; running?: boolean; timezone: string; currency: string; updatedAt: string; filters?: string[] };
  suggestions?: string[];
}
export type AnswerPart = Omit<Answer, "language" | "origin"> & { origin?: Origin };
/** The parts of an answer around its text. */
export type Frame = Omit<AnswerPart, "text">;
