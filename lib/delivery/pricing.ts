/**
 * Phase 08 — Distance-Based Delivery Zone & Fee Calculation Engine
 */

export interface DeliveryZoneConfig {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  priority: number;
  minKm: number;
  maxKm: number;
  minOrderAmount: number;
  baseCharge: number;
  includedKm: number;
  extraPerKm: number;
  freeDeliveryThreshold?: number | null;
  codAllowed: boolean;
  estimatedMinutesMin: number;
  estimatedMinutesMax: number;
}

export const DEFAULT_DELIVERY_ZONES: DeliveryZoneConfig[] = [
  {
    id: "zone_a",
    name: "Zone A (0–3 km)",
    description: "Immediate neighborhood",
    isActive: true,
    priority: 1,
    minKm: 0,
    maxKm: 3,
    minOrderAmount: 500,
    baseCharge: 100,
    includedKm: 2,
    extraPerKm: 30,
    freeDeliveryThreshold: 3000,
    codAllowed: true,
    estimatedMinutesMin: 20,
    estimatedMinutesMax: 30,
  },
  {
    id: "zone_b",
    name: "Zone B (3–6 km)",
    description: "Extended city zone",
    isActive: true,
    priority: 2,
    minKm: 3,
    maxKm: 6,
    minOrderAmount: 800,
    baseCharge: 150,
    includedKm: 3,
    extraPerKm: 30,
    freeDeliveryThreshold: 5000,
    codAllowed: true,
    estimatedMinutesMin: 30,
    estimatedMinutesMax: 45,
  },
  {
    id: "zone_c",
    name: "Zone C (6–10 km)",
    description: "Outer delivery zone",
    isActive: true,
    priority: 3,
    minKm: 6,
    maxKm: 10,
    minOrderAmount: 1200,
    baseCharge: 220,
    includedKm: 6,
    extraPerKm: 35,
    freeDeliveryThreshold: null,
    codAllowed: true,
    estimatedMinutesMin: 40,
    estimatedMinutesMax: 60,
  },
];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Straight-line Haversine distance in kilometers (always labeled as estimated). */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return round2(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export interface DeliveryFeeQuote {
  eligible: boolean;
  reason?: string;
  zone: DeliveryZoneConfig | null;
  distanceKm: number;
  distanceMethod: "ESTIMATED_STRAIGHT_LINE" | "CONFIGURED_ZONE";
  baseCharge: number;
  distanceSurcharge: number;
  originalFee: number;
  discountApplied: number;
  finalFee: number;
  etaText: string;
}

export function calculateDeliveryFee(params: {
  distanceKm: number;
  orderSubtotal: number;
  zones?: readonly DeliveryZoneConfig[];
  membershipFreeDelivery?: boolean;
  promoFreeDelivery?: boolean;
  distanceMethod?: "ESTIMATED_STRAIGHT_LINE" | "CONFIGURED_ZONE";
}): DeliveryFeeQuote {
  const zones = (params.zones ?? DEFAULT_DELIVERY_ZONES)
    .filter((z) => z.isActive)
    .sort((a, b) => a.priority - b.priority);

  const dist = Math.max(0, round2(params.distanceKm));
  const zone = zones.find((z) => dist >= z.minKm && dist <= z.maxKm) ?? null;

  if (!zone) {
    return {
      eligible: false,
      reason: `Address (${dist} km) is outside our active delivery zones.`,
      zone: null,
      distanceKm: dist,
      distanceMethod: params.distanceMethod ?? "ESTIMATED_STRAIGHT_LINE",
      baseCharge: 0,
      distanceSurcharge: 0,
      originalFee: 0,
      discountApplied: 0,
      finalFee: 0,
      etaText: "Unavailable",
    };
  }

  if (params.orderSubtotal < zone.minOrderAmount) {
    return {
      eligible: false,
      reason: `Minimum order of ${zone.minOrderAmount} required for ${zone.name}.`,
      zone,
      distanceKm: dist,
      distanceMethod: params.distanceMethod ?? "ESTIMATED_STRAIGHT_LINE",
      baseCharge: zone.baseCharge,
      distanceSurcharge: 0,
      originalFee: zone.baseCharge,
      discountApplied: 0,
      finalFee: zone.baseCharge,
      etaText: `${zone.estimatedMinutesMin}–${zone.estimatedMinutesMax} min`,
    };
  }

  const extraKm = Math.max(0, dist - zone.includedKm);
  const distanceSurcharge = round2(extraKm * zone.extraPerKm);
  const originalFee = round2(zone.baseCharge + distanceSurcharge);

  const meetsFreeThreshold =
    zone.freeDeliveryThreshold != null && params.orderSubtotal >= zone.freeDeliveryThreshold;
  const isFree = Boolean(
    params.membershipFreeDelivery || params.promoFreeDelivery || meetsFreeThreshold
  );

  const discountApplied = isFree ? originalFee : 0;
  const finalFee = round2(originalFee - discountApplied);

  return {
    eligible: true,
    zone,
    distanceKm: dist,
    distanceMethod: params.distanceMethod ?? "ESTIMATED_STRAIGHT_LINE",
    baseCharge: zone.baseCharge,
    distanceSurcharge,
    originalFee,
    discountApplied,
    finalFee,
    etaText: `${zone.estimatedMinutesMin}–${zone.estimatedMinutesMax} min`,
  };
}
