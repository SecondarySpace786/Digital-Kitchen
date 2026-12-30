/**
 * Phase 08 — Intelligent Rider Assignment & Stale GPS Detection Engine
 */

export type RiderAvailability =
  | "OFFLINE"
  | "ONLINE"
  | "AVAILABLE"
  | "BUSY"
  | "PICKING_UP"
  | "OUT_FOR_DELIVERY"
  | "RETURNING"
  | "ON_BREAK"
  | "UNAVAILABLE";

export interface AssignableRider {
  id: string;
  name: string;
  availability: RiderAvailability;
  activeDeliveries: number;
  maxSimultaneousDeliveries: number;
  distanceFromRestaurantKm?: number | null;
  lastLocationAt?: string | null;
  declinedOrderIds?: string[];
}

export interface AssignmentRecommendation {
  riderId: string | null;
  riderName: string | null;
  mode: "GPS_DISTANCE" | "WORKLOAD_FALLBACK" | "NONE";
  reason: string;
  candidates: Array<{
    id: string;
    name: string;
    activeDeliveries: number;
    distanceKm: number | null;
    gpsFresh: boolean;
  }>;
}

export function isGpsLocationFresh(
  lastLocationAt: string | null | undefined,
  staleThresholdMinutes = 5,
  nowMs = Date.now()
): boolean {
  if (!lastLocationAt) return false;
  const ts = new Date(lastLocationAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= staleThresholdMinutes * 60_000;
}

export function recommendRiderForOrder(
  riders: readonly AssignableRider[],
  orderId: string,
  options?: { staleThresholdMinutes?: number; nowMs?: number }
): AssignmentRecommendation {
  const staleMin = options?.staleThresholdMinutes ?? 5;
  const nowMs = options?.nowMs ?? Date.now();

  const eligible = riders.filter((r) => {
    if (r.availability === "OFFLINE" || r.availability === "ON_BREAK" || r.availability === "UNAVAILABLE") {
      return false;
    }
    if (r.activeDeliveries >= Math.max(1, r.maxSimultaneousDeliveries)) {
      return false;
    }
    if (r.declinedOrderIds?.includes(orderId)) {
      return false;
    }
    return true;
  });

  if (eligible.length === 0) {
    return {
      riderId: null,
      riderName: null,
      mode: "NONE",
      reason: "No available riders within capacity limits.",
      candidates: [],
    };
  }

  const scored = eligible.map((r) => {
    const gpsFresh = isGpsLocationFresh(r.lastLocationAt, staleMin, nowMs);
    const hasReliableDistance =
      gpsFresh && typeof r.distanceFromRestaurantKm === "number" && r.distanceFromRestaurantKm >= 0;
    return {
      id: r.id,
      name: r.name,
      activeDeliveries: r.activeDeliveries,
      distanceKm: hasReliableDistance ? r.distanceFromRestaurantKm! : null,
      gpsFresh,
    };
  });

  const anyFreshGps = scored.some((c) => c.distanceKm !== null);
  scored.sort((a, b) => {
    if (anyFreshGps) {
      if (a.distanceKm !== null && b.distanceKm === null) return -1;
      if (a.distanceKm === null && b.distanceKm !== null) return 1;
      if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
        return a.distanceKm - b.distanceKm;
      }
    }
    return a.activeDeliveries - b.activeDeliveries || a.name.localeCompare(b.name);
  });

  const best = scored[0];
  return {
    riderId: best.id,
    riderName: best.name,
    mode: anyFreshGps && best.distanceKm !== null ? "GPS_DISTANCE" : "WORKLOAD_FALLBACK",
    reason:
      anyFreshGps && best.distanceKm !== null
        ? `Closest available rider (${best.distanceKm} km away, ${best.activeDeliveries} active).`
        : `Selected by lowest workload (${best.activeDeliveries} active; live GPS unavailable).`,
    candidates: scored,
  };
}
