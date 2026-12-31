import { pathKm, straightKm, type Point } from "@/lib/delivery/geo";

/** Made-up addresses and routes. Riders in the demo move along these, never along a real person's track. */
export const DEMO_PICKUP: Point = { lat: 32.5731, lng: 74.0789 };

const at = (lat: number, lng: number): Point => ({ lat, lng });

export const DEMO_PLACES = [
  { area: "Model Town", street: "Street 4", path: [DEMO_PICKUP, at(32.5752, 74.0801), at(32.5771, 74.0842), at(32.5793, 74.0868), at(32.5814, 74.0861)] },
  { area: "Shadman Colony", street: "Street 7", path: [DEMO_PICKUP, at(32.5718, 74.0752), at(32.5691, 74.0721), at(32.5668, 74.0709), at(32.5641, 74.0672)] },
  { area: "Demo Colony", street: "Example Street", path: [DEMO_PICKUP, at(32.5725, 74.0823), at(32.5702, 74.0881), at(32.5694, 74.0934), at(32.5671, 74.0978)] },
  { area: "Garden View", street: "Road 2", path: [DEMO_PICKUP, at(32.5768, 74.0771), at(32.5822, 74.0744), at(32.5881, 74.0729), at(32.5934, 74.0683), at(32.5976, 74.0651)] },
  { area: "Canal Side", street: "Lane 9", path: [DEMO_PICKUP, at(32.5702, 74.0806), at(32.5641, 74.0831), at(32.5578, 74.0869), at(32.5521, 74.0912), at(32.5467, 74.0987)] },
] as const;

export type DemoPlace = (typeof DEMO_PLACES)[number];
export const endOf = (place: DemoPlace): Point => place.path[place.path.length - 1];
export const DEMO_NEARBY = DEMO_PLACES.slice(0, 3);

/** The predefined way to an address, or a simple bend for an address typed in by hand. */
export function pathTo(home: Point): Point[] {
  const known = DEMO_PLACES.find((p) => straightKm(endOf(p), home) < 0.15);
  return known ? [...known.path.slice(0, -1), home] : [DEMO_PICKUP, { lat: home.lat, lng: DEMO_PICKUP.lng }, home];
}

/** The place after `part` (0 to 1) of the way. */
export function pointAlong(path: Point[], part: number): Point {
  let left = pathKm(path) * Math.min(1, Math.max(0, part));
  for (const [i, to] of path.slice(1).entries()) {
    const from = path[i];
    const length = straightKm(from, to);
    if (left <= length && length > 0) return { lat: from.lat + ((to.lat - from.lat) * left) / length, lng: from.lng + ((to.lng - from.lng) * left) / length };
    left -= length;
  }
  return path[path.length - 1];
}

export interface Ride {
  /** 0 at the restaurant, 1 at the door. */
  part: number;
  /** Steps during which the phone sends nothing. */
  silent: number;
  /** Steps during which the rider stands still. */
  waiting: number;
}

export const newRide = (): Ride => ({ part: 0, silent: 0, waiting: 0 });
export const RIDE_STEP = 0.1;

export function advance(ride: Ride): Ride {
  if (ride.waiting > 0) return { ...ride, waiting: ride.waiting - 1 };
  return { part: Math.min(1, Math.round((ride.part + RIDE_STEP) * 1000) / 1000), silent: Math.max(0, ride.silent - 1), waiting: 0 };
}
