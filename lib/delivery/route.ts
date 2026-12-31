import { pathKm, roundKm, type Point } from "./geo";

interface Stop { point: Point | null }

const points = (from: Point | null, stops: Stop[]) => [from, ...stops.map((s) => s.point)].filter((p): p is Point => !!p);

/** Straight lines between stops, stretched to be closer to the road. An estimate only. */
export const stopsKm = (from: Point | null, stops: Stop[], roadFactor: number) => roundKm(pathKm(points(from, stops)) * roadFactor);
export const formatRoute = (from: Point | null, stops: Stop[]) => points(from, stops).map((p): [number, number] => [p.lat, p.lng]);
