import { fromMinor, toMinor } from "@/lib/finance/money";
import { areaKm2, insidePolygon, straightKm, type Pair, type Point } from "./geo";
import { describeHours, isOpenAt, type DeliverySettingsData, type Hours } from "./settings";

export interface FeeRule {
  baseFee: number;
  includedKm: number;
  perKm: number;
  minFee: number | null;
  maxFee: number | null;
  freeAbove: number | null;
}

export interface Zone extends FeeRule {
  id: string;
  name: string;
  kind: "RADIUS" | "POLYGON" | "AREA";
  isActive: boolean;
  priority: number;
  center: Point | null;
  radiusKm: number | null;
  polygon: Pair[];
  localities: string[];
  minOrder: number;
  maxKm: number | null;
  paymentMethods: string[];
  hours: Hours | null;
  minMinutes: number | null;
  maxMinutes: number | null;
}

/** The fee before free-delivery offers. An unknown distance charges the base fee only. */
export function distanceFee(rule: FeeRule, km: number | null, roundTo = 1): number {
  const extraKm = Math.max(0, (km ?? 0) - rule.includedKm);
  const raw = Math.round(toMinor(rule.baseFee) + extraKm * toMinor(rule.perKm));
  const step = roundTo * 100;
  const rounded = Math.ceil((raw - 1) / step) * step;
  const limited = Math.min(Math.max(rounded, toMinor(rule.minFee ?? 0)), rule.maxFee === null ? Infinity : toMinor(rule.maxFee));
  return fromMinor(limited);
}

const plain = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
/** Straight-line tolerance of one metre, so a pin on the edge counts as inside. */
const EDGE_KM = 0.001;

export interface Place {
  point: Point | null;
  area: string;
}

function covers(zone: Zone, place: Place, pickup: Point | null): boolean {
  if (zone.kind === "AREA") return zone.localities.some((name) => plain(name) === plain(place.area));
  if (!place.point) return false;
  if (zone.kind === "POLYGON") return insidePolygon(place.point, zone.polygon);
  const center = zone.center ?? pickup;
  return !!center && zone.radiusKm !== null && straightKm(center, place.point) <= zone.radiusKm + EDGE_KM;
}

const sizeOf = (zone: Zone) => (zone.kind === "AREA" ? 0 : zone.kind === "POLYGON" ? areaKm2(zone.polygon) : Math.PI * (zone.radiusKm ?? 0) ** 2);

/** Where zones overlap the higher priority wins, then the smaller zone, then the name, so the answer never changes by itself. */
export function findZone(zones: Zone[], place: Place, pickup: Point | null): Zone | null {
  return zones
    .filter((zone) => zone.isActive && covers(zone, place, pickup))
    .sort((a, b) => b.priority - a.priority || sizeOf(a) - sizeOf(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))[0] ?? null;
}

export type ProblemCode = "DISABLED" | "PIN_NEEDED" | "OUTSIDE" | "TOO_FAR" | "CLOSED" | "MIN_ORDER" | "PAYMENT" | "COD_LIMIT";

export interface Quote {
  ok: boolean;
  problems: { code: ProblemCode; message: string }[];
  zone: { id: string; name: string } | null;
  /** The fee before anything made it free. */
  originalFee: number;
  fee: number;
  freeReason: string | null;
  distanceKm: number | null;
  distanceSource: "ROAD" | "ESTIMATED" | null;
  minOrder: number;
  methods: string[];
  minutes: { min: number; max: number } | null;
}

export interface QuoteInput {
  place: Place;
  subtotal: number;
  /** When the food should arrive, in the restaurant's own time. */
  at: { day: number; minute: number };
  distance: { km: number; source: "ROAD" | "ESTIMATED" } | null;
  payment?: string | null;
  /** What the customer pays in total, for cash limits. */
  total?: number;
}

export interface QuoteRules {
  enabled: boolean;
  pickup: Point | null;
  zones: Zone[];
  standard: FeeRule & { minOrder: number; methods: string[]; areaFees: { area: string; fee: number }[] };
  settings: DeliverySettingsData;
  money: (value: number) => string;
}

export function quoteDelivery(input: QuoteInput, rules: QuoteRules): Quote {
  const { settings, standard, money } = rules;
  const problems: Quote["problems"] = [];
  const refuse = (code: ProblemCode, message: string) => problems.push({ code, message });

  const active = rules.zones.filter((z) => z.isActive);
  const zone = findZone(active, input.place, rules.pickup);
  const useZones = active.length > 0;

  if (!rules.enabled) refuse("DISABLED", "Delivery is paused at the moment.");
  if (!input.place.point && (settings.requirePin || (useZones && !zone && active.some((z) => z.kind !== "AREA")))) {
    refuse("PIN_NEEDED", "Mark your place on the map so we can check that we deliver there.");
  } else if (useZones && !zone && settings.outsideZones === "REFUSE") {
    refuse("OUTSIDE", "Sorry, this address is outside our delivery area.");
  }

  const km = input.distance?.km ?? null;
  const maxKm = [zone?.maxKm, settings.maxKm].filter((v): v is number => !!v).sort((a, b) => a - b)[0] ?? null;
  if (km !== null && maxKm !== null && km > maxKm) refuse("TOO_FAR", `This address is about ${km.toFixed(1)} km away. We deliver up to ${maxKm} km.`);

  const hours = zone?.hours ?? settings.hours;
  if (!isOpenAt(hours, input.at)) refuse("CLOSED", `We do not deliver at that time. Delivery hours: ${describeHours(hours)}.`);

  const minOrder = Math.max(zone?.minOrder ?? 0, standard.minOrder);
  if (input.subtotal < minOrder) refuse("MIN_ORDER", `The smallest order for delivery here is ${money(minOrder)}.`);

  const areaFee = standard.areaFees.find((a) => plain(a.area) === plain(input.place.area));
  const rule: FeeRule = zone ?? (areaFee ? { ...standard, baseFee: areaFee.fee } : standard);
  const originalFee = distanceFee(rule, km, settings.pricing.roundTo);
  const freeAbove = zone ? zone.freeAbove : standard.freeAbove;
  const free = freeAbove !== null && freeAbove > 0 && input.subtotal >= freeAbove;

  let methods = standard.methods.filter((m) => !zone?.paymentMethods.length || zone.paymentMethods.includes(m));
  if (!settings.cod.enabled) methods = methods.filter((m) => m !== "CASH");
  if (input.payment && !methods.includes(input.payment)) {
    refuse("PAYMENT", input.payment === "CASH" ? "Cash on delivery is not available for this address." : "This payment method is not available for this address.");
  } else if (input.payment === "CASH" && input.total !== undefined) {
    if (input.total < settings.cod.min) refuse("COD_LIMIT", `Cash on delivery starts at ${money(settings.cod.min)}.`);
    if (settings.cod.max && input.total > settings.cod.max) refuse("COD_LIMIT", `Cash on delivery is available up to ${money(settings.cod.max)}. Please pay online.`);
  }

  return {
    ok: problems.length === 0,
    problems,
    zone: zone && { id: zone.id, name: zone.name },
    originalFee,
    fee: free ? 0 : originalFee,
    freeReason: free && originalFee > 0 ? `Free delivery from ${money(freeAbove)}` : null,
    distanceKm: km,
    distanceSource: input.distance?.source ?? null,
    minOrder,
    methods,
    minutes: zone?.minMinutes && zone.maxMinutes ? { min: zone.minMinutes, max: zone.maxMinutes } : null,
  };
}
