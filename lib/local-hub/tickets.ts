import type { BoardOrder, Station } from "./model";

export const stationName = (station: Pick<Station, "name"> | null) => (station ? station.name : "Kitchen");

/** One ticket per station. Dishes without a station go on a ticket of their own. */
export function ticketsOf(order: BoardOrder, stations: Station[]) {
  const groups = new Map<string | null, BoardOrder["items"]>();
  for (const item of order.items) groups.set(item.stationId, [...(groups.get(item.stationId) ?? []), item]);
  return [...groups].map(([id, items]) => ({ station: stations.find((s) => s.id === id) ?? null, key: id ?? "ALL", order: { ...order, items } }));
}
