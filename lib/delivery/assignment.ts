import { canTakeWork, RIDER_STATUS, type RiderStatusKey } from "./stages";

export interface Candidate {
  id: string;
  name: string;
  isActive: boolean;
  status: string;
  /** Has a staff account that is switched off. */
  accountOff?: boolean;
  onShift: boolean;
  activeJobs: number;
  maxActive: number;
  /** Straight-line distance from the restaurant, only when the position is recent. */
  pickupKm: number | null;
  positionAge: "FRESH" | "STALE" | "NONE";
  zoneIds: string[];
  vehicle: string;
  cashHeld: number;
  cashLimit: number | null;
  deliveriesToday: number;
  refused: boolean;
  /** Already carrying an order to the same zone. */
  sameWay: boolean;
}

export interface JobNeeds {
  zoneId: string | null;
  tripKm: number | null;
  /** Cash the rider would have to collect. */
  cash: number;
  needsShift: boolean;
  maxPickupKm: number | null;
}

export interface Ranked { id: string; name: string; score: number; why: string }
export interface Ranking {
  best: Ranked | null;
  ranked: Ranked[];
  excluded: { id: string; name: string; why: string }[];
  message: string;
}

const SHORT_RANGE: Record<string, number> = { Bicycle: 5, Walking: 2 };

/** Kilometres each factor is worth, so every reason can be compared with distance. */
const PER_JOB = 1.5;
const PER_DELIVERY_TODAY = 0.05;
const SAME_WAY = 1;
/** A rider whose position is unknown is placed behind riders who are nearby, never in front. */
const UNKNOWN_KM = 5;

function whyNot(rider: Candidate, job: JobNeeds): string | null {
  if (!rider.isActive || rider.accountOff) return "is switched off";
  if (job.needsShift && !rider.onShift) return "is not on shift";
  if (!canTakeWork(rider.status)) return `is ${(RIDER_STATUS[rider.status as RiderStatusKey] ?? rider.status).toLowerCase()}`;
  if (rider.refused) return "already declined this order";
  if (rider.activeJobs >= rider.maxActive) return `already has ${rider.activeJobs} of ${rider.maxActive} deliveries`;
  if (job.zoneId && rider.zoneIds.length && !rider.zoneIds.includes(job.zoneId)) return "does not serve this zone";
  const reach = SHORT_RANGE[rider.vehicle];
  if (reach && job.tripKm !== null && job.tripKm > reach) return `cannot go ${job.tripKm.toFixed(1)} km by ${rider.vehicle.toLowerCase()}`;
  if (job.cash > 0 && rider.cashLimit !== null && rider.cashHeld + job.cash > rider.cashLimit) return "would hold more cash than allowed";
  if (job.maxPickupKm && rider.pickupKm !== null && rider.pickupKm > job.maxPickupKm) return `is ${rider.pickupKm.toFixed(1)} km from the restaurant`;
  return null;
}

function describe(rider: Candidate): string {
  const place = rider.pickupKm !== null
    ? `${rider.pickupKm < 1 ? `${Math.round(rider.pickupKm * 1000)} m` : `${rider.pickupKm.toFixed(1)} km`} from the restaurant`
    : rider.positionAge === "STALE" ? "last position is too old to use" : "position unknown";
  const load = rider.activeJobs ? `${rider.activeJobs} active` : "no active deliveries";
  return [place, load, ...(rider.sameWay ? ["already going that way"] : [])].join(", ");
}

export function rankRiders(riders: Candidate[], job: JobNeeds): Ranking {
  const excluded = riders.flatMap((r) => {
    const why = whyNot(r, job);
    return why ? [{ id: r.id, name: r.name, why }] : [];
  });
  const out = new Set(excluded.map((r) => r.id));
  const ranked = riders
    .filter((r) => !out.has(r.id))
    .map((r) => ({
      id: r.id, name: r.name, why: describe(r),
      score: (r.pickupKm ?? UNKNOWN_KM) + r.activeJobs * PER_JOB + r.deliveriesToday * PER_DELIVERY_TODAY - (r.sameWay ? SAME_WAY : 0),
    }))
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const [best = null] = ranked;
  const message = best
    ? `${best.name}: ${best.why}`
    : riders.length
      ? `No rider can take this order now. ${excluded.slice(0, 4).map((r) => `${r.name} ${r.why}`).join("; ")}${excluded.length > 4 ? "; and others" : ""}.`
      : "There are no riders yet. Add one under Riders.";
  return { best, ranked, excluded, message };
}
