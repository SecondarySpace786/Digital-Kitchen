export type BaseUnit = "g" | "ml" | "pc";
export type PackSize = { unit: string; quantity: number };

const FACTORS: Record<string, { base: BaseUnit; factor: number }> = {
  kg: { base: "g", factor: 1000 },
  g: { base: "g", factor: 1 },
  mg: { base: "g", factor: 0.001 },
  L: { base: "ml", factor: 1000 },
  ml: { base: "ml", factor: 1 },
  pc: { base: "pc", factor: 1 },
  dozen: { base: "pc", factor: 12 },
};

export const PACK_UNITS = ["packet", "box", "carton", "bottle", "bag"] as const;
export const UNITS = [...Object.keys(FACTORS), ...PACK_UNITS];

export const round = (value: number, places = 3) => Math.round((value + Number.EPSILON) * 10 ** places) / 10 ** places;

export const baseUnitFor = (unit: string): BaseUnit => FACTORS[unit]?.base ?? "pc";

/** Base units in one `unit`. An ingredient's own pack size wins over the standard table. */
export function unitFactor(unit: string, base: string, packs: PackSize[] = []): number {
  const pack = packs.find((p) => p.unit === unit);
  if (pack) return pack.quantity;
  const standard = FACTORS[unit];
  if (standard?.base !== base) throw new Error(`Cannot convert ${unit} to ${base}. Add a pack size for it.`);
  return standard.factor;
}

export const toBase = (quantity: number, unit: string, base: string, packs?: PackSize[]) =>
  round(quantity * unitFactor(unit, base, packs));

/** 12500 g reads as "12.5 kg". */
export function formatQuantity(quantity: number, base: string): string {
  const large = base === "g" ? "kg" : base === "ml" ? "L" : null;
  if (large && Math.abs(quantity) >= 1000) return `${round(quantity / 1000)} ${large}`;
  return `${round(quantity)} ${base === "pc" ? "pcs" : base}`;
}
