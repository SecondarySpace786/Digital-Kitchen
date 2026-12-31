import "server-only";
import { AppError } from "@/lib/errors";
import { isPoint, roundKm, straightKm, type Point } from "@/lib/delivery/geo";
import { travelMinutes } from "@/lib/delivery/timing";
import type { DeliverySettingsData } from "@/lib/delivery/settings";

export interface Trip {
  km: number;
  source: "ROAD" | "ESTIMATED";
  minutes: number;
  /** Points along the road, only from a routing service. */
  path: [number, number][] | null;
}

const TIMEOUT_MS = 2_500;
const KEEP_MS = 24 * 3_600_000;
const MAX_ENTRIES = 500;

function memory<T>() {
  const store = new Map<string, { at: number; value: T }>();
  return {
    get: (key: string) => {
      const hit = store.get(key);
      return hit && Date.now() - hit.at < KEEP_MS ? hit.value : undefined;
    },
    set: (key: string, value: T) => {
      if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value!);
      store.set(key, { at: Date.now(), value });
    },
  };
}

/** Sends at most one request per second to a shared public service, and none at all when the queue is long. */
function paced(gapMs: number, maxWaitMs: number) {
  let next = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, next);
    if (at - now > maxWaitMs) return false;
    next = at + gapMs;
    if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
    return true;
  };
}

const trips = memory<Trip>();
const routeTurn = paced(1_000, 2_000);
const near = (p: Point) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;

async function askJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", headers: { "User-Agent": "TableOS-Delivery/1.0", Accept: "application/json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

interface RouteAnswer { routes?: { distance: number; duration: number; geometry?: { coordinates: [number, number][] } }[] }

async function roadTrip(from: Point, to: Point): Promise<Trip | null> {
  const base = process.env.DELIVERY_ROUTING_URL?.trim().replace(/\/+$/, "");
  if (!base || !(await routeTurn())) return null;
  try {
    const answer = (await askJson(`${base}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=geojson`)) as RouteAnswer;
    const [best] = answer.routes ?? [];
    if (!best || !Number.isFinite(best.distance)) return null;
    return { km: roundKm(best.distance / 1000), source: "ROAD", minutes: Math.max(1, Math.ceil(best.duration / 60)), path: best.geometry?.coordinates.map(([lng, lat]) => [lat, lng]) ?? null };
  } catch (error) {
    console.warn("[ROUTING_UNAVAILABLE]", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

export function estimateTrip(from: Point, to: Point, settings: DeliverySettingsData): Trip {
  const km = roundKm(straightKm(from, to) * settings.roadFactor);
  return { km, source: "ESTIMATED", minutes: travelMinutes(km, settings.speedKmh, 0), path: null };
}

/** Road distance when a routing service is set up and answers in time, otherwise a marked estimate. */
export async function measureTrip(from: Point | null, to: Point | null, settings: DeliverySettingsData): Promise<Trip | null> {
  if (!from || !to) return null;
  if (settings.routing !== "ROAD") return estimateTrip(from, to, settings);
  const key = `${near(from)}|${near(to)}`;
  const known = trips.get(key);
  if (known) return known;
  const road = await roadTrip(from, to);
  if (road) trips.set(key, road);
  return road ?? estimateTrip(from, to, settings);
}

export interface FoundPlace extends Point { label: string; area: string; city: string; street: string }

const places = memory<FoundPlace[]>();
const searchTurn = paced(1_000, 3_000);

interface PlaceAnswer { lat: string; lon: string; display_name: string; address?: Record<string, string> }

const toPlace = (row: PlaceAnswer): FoundPlace => {
  const a = row.address ?? {};
  return {
    lat: Number(row.lat), lng: Number(row.lon), label: row.display_name, street: a.road ?? "",
    area: a.suburb ?? a.neighbourhood ?? a.quarter ?? a.residential ?? "", city: a.city ?? a.town ?? a.village ?? "",
  };
};

async function lookUp(path: string, key: string): Promise<FoundPlace[]> {
  const known = places.get(key);
  if (known) return known;
  const base = process.env.DELIVERY_GEOCODING_URL?.trim().replace(/\/+$/, "");
  if (!base) throw new AppError("Address search is not set up. Move the pin on the map instead.", 503, "GEOCODING_NOT_CONFIGURED");
  if (!(await searchTurn())) throw new AppError("Address search is busy. Try again in a moment or move the pin.", 429, "GEOCODING_BUSY");
  try {
    const answer = await askJson(`${base}${path}`);
    const found = (Array.isArray(answer) ? answer : answer?.lat ? [answer] : []).map(toPlace).filter(isPoint) as FoundPlace[];
    places.set(key, found);
    return found;
  } catch {
    throw new AppError("Address search is not answering. Move the pin on the map instead.", 503, "GEOCODING_UNAVAILABLE");
  }
}

/** Runs only when someone presses Search, never while they type. */
export const searchPlaces = (text: string) =>
  lookUp(`/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(text)}`, `q:${text.trim().toLowerCase()}`);
export const placeAt = async (point: Point) =>
  (await lookUp(`/reverse?format=jsonv2&addressdetails=1&lat=${point.lat}&lon=${point.lng}`, `r:${near(point)}`))[0] ?? null;

/** What the browser needs to draw a map. */
export const mapConfig = () => ({
  tileUrl: process.env.DELIVERY_MAP_TILE_URL?.trim() || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: process.env.DELIVERY_MAP_ATTRIBUTION?.trim() || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
});
export type MapConfig = ReturnType<typeof mapConfig>;
