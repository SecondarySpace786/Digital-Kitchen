export interface Point {
  lat: number;
  lng: number;
}

export type Pair = [lat: number, lng: number];

const EARTH_KM = 6371.0088;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

export const isPoint = (value: unknown): value is Point => {
  const { lat, lng } = (value ?? {}) as Partial<Point>;
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat!) <= 90 && Math.abs(lng!) <= 180 && !(lat === 0 && lng === 0);
};

export const pointOf = (lat?: number | null, lng?: number | null): Point | null => {
  const point = { lat: lat ?? NaN, lng: lng ?? NaN };
  return isPoint(point) ? point : null;
};

/** Distance along the ground in a straight line, never the length of a road. */
export function straightKm(a: Point, b: Point): number {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const EDGE = 1e-9;

function onSegment(p: Point, a: Pair, b: Pair) {
  const cross = (p.lng - a[1]) * (b[0] - a[0]) - (p.lat - a[0]) * (b[1] - a[1]);
  if (Math.abs(cross) > EDGE) return false;
  return p.lat >= Math.min(a[0], b[0]) - EDGE && p.lat <= Math.max(a[0], b[0]) + EDGE && p.lng >= Math.min(a[1], b[1]) - EDGE && p.lng <= Math.max(a[1], b[1]) + EDGE;
}

/** A point exactly on the edge counts as inside. */
export function insidePolygon(p: Point, polygon: Pair[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (onSegment(p, a, b)) return true;
    if (a[0] > p.lat !== b[0] > p.lat && p.lng < ((b[1] - a[1]) * (p.lat - a[0])) / (b[0] - a[0]) + a[1]) inside = !inside;
  }
  return inside;
}

const side = (a: Pair, b: Pair, c: Pair) => Math.sign((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]));
const crosses = (a: Pair, b: Pair, c: Pair, d: Pair) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

const MAX_CORNERS = 100;

/** Why a drawn area cannot be used, or null when it is fine. */
export function polygonProblem(polygon: Pair[]): string | null {
  if (polygon.length < 3) return "Draw at least three corners.";
  if (polygon.length > MAX_CORNERS) return `Use at most ${MAX_CORNERS} corners.`;
  if (polygon.some(([lat, lng]) => !isPoint({ lat, lng }))) return "A corner has an invalid position.";
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const next = polygon[(i + 1) % n];
    if (polygon[i][0] === next[0] && polygon[i][1] === next[1]) return "Two corners are in the same place.";
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (crosses(polygon[i], next, polygon[j], polygon[(j + 1) % n])) return "The edges of the area cross each other.";
    }
  }
  if (areaKm2(polygon) < 0.001) return "The area is too small.";
  return null;
}

/** Good enough for city-sized areas; used to prefer the more specific of two zones. */
export function areaKm2(polygon: Pair[]): number {
  if (polygon.length < 3) return 0;
  const [lat0] = polygon[0];
  const flat = polygon.map(([lat, lng]) => [radians(lng) * EARTH_KM * Math.cos(radians(lat0)), radians(lat) * EARTH_KM]);
  const twice = flat.reduce((sum, [x, y], i) => {
    const [nx, ny] = flat[(i + 1) % flat.length];
    return sum + x * ny - nx * y;
  }, 0);
  return Math.abs(twice / 2);
}

export const roundKm = (km: number) => Math.round(km * 100) / 100;

/** A visiting order that keeps going to the closest remaining stop. A suggestion, not the shortest possible route. */
export function nearestOrder<T extends { point: Point | null }>(from: Point | null, stops: T[]): T[] {
  const left = stops.filter((s) => s.point);
  const result: T[] = [];
  let here = from ?? left[0]?.point ?? null;
  while (left.length && here) {
    const at = here;
    const index = left.reduce((best, s, i) => (straightKm(at, s.point!) < straightKm(at, left[best].point!) ? i : best), 0);
    const [next] = left.splice(index, 1);
    result.push(next);
    here = next.point;
  }
  return [...result, ...stops.filter((s) => !s.point)];
}

export const pathKm = (points: Point[]) => points.slice(1).reduce((sum, p, i) => sum + straightKm(points[i], p), 0);
