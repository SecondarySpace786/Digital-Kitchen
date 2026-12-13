export type TableShape = "ROUND" | "SQUARE" | "RECTANGLE";

export type TableStatusValue =
  | "AVAILABLE"
  | "OCCUPIED"
  | "RESERVED"
  | "NEEDS_CLEANING";

export interface FloorZoneBoundary {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloorPlanTableItem {
  id: string;
  number: string;
  name: string | null;
  qrCodeToken: string;
  capacity: number;
  zone: string;
  status: TableStatusValue;
  posX: number;
  posY: number;
  rotation: number;
  shape: TableShape;
  isPlaced: boolean;
  assignedWaiterId: string | null;
  assignedWaiter: { id: string; name: string; role: string } | null;
  activeOrdersCount?: number;
  openRequestsCount?: number;
  activeBill?: number;
}

export const GRID_SIZE = 20;
export const TABLE_GAP = 18;
export const ZONE_PADDING = 32;

export function snapToGrid(value: number, grid = GRID_SIZE): number {
  return Math.round(value / grid) * grid;
}

export function normalizeTableShape(raw?: string | null): TableShape {
  if (raw === "SQUARE" || raw === "RECTANGLE" || raw === "ROUND") {
    return raw;
  }
  return "ROUND";
}

/**
 * Computes the outer bounding box (including surrounding chairs) for a table.
 */
export function getTableFootprint(
  capacity: number,
  shape: TableShape,
  rotation = 0
): { width: number; height: number } {
  const cap = Math.max(1, Math.min(40, capacity));
  let baseW = 110;
  let baseH = 110;

  if (shape === "ROUND") {
    const diameter =
      cap <= 2 ? 54 : cap <= 4 ? 66 : cap <= 6 ? 78 : cap <= 8 ? 90 : 104;
    const total = diameter + 42;
    baseW = total;
    baseH = total;
  } else if (shape === "SQUARE") {
    const side = cap <= 4 ? 64 : cap <= 8 ? 78 : 92;
    const total = side + 42;
    baseW = total;
    baseH = total;
  } else {
    const seatsPerLongSide = Math.max(2, Math.ceil((cap - 2) / 2));
    const rectW = Math.max(96, seatsPerLongSide * 34 + 16);
    const rectH = 60;
    baseW = rectW + 42;
    baseH = rectH + 42;
  }

  const normalizedRot = ((rotation % 180) + 180) % 180;
  if (normalizedRot >= 45 && normalizedRot <= 135) {
    return { width: baseH, height: baseW };
  }
  return { width: baseW, height: baseH };
}

/**
 * Checks whether a candidate (x, y) center position collides with any other placed table.
 */
export function hasTableCollision(
  candidate: {
    id: string;
    x: number;
    y: number;
    capacity: number;
    shape: TableShape;
    rotation: number;
  },
  others: FloorPlanTableItem[]
): boolean {
  const fpA = getTableFootprint(
    candidate.capacity,
    candidate.shape,
    candidate.rotation
  );
  const halfAW = fpA.width / 2 + TABLE_GAP / 2;
  const halfAH = fpA.height / 2 + TABLE_GAP / 2;

  for (const other of others) {
    if (other.id === candidate.id || !other.isPlaced) continue;
    const fpB = getTableFootprint(
      other.capacity,
      other.shape,
      other.rotation
    );
    const halfBW = fpB.width / 2 + TABLE_GAP / 2;
    const halfBH = fpB.height / 2 + TABLE_GAP / 2;

    if (
      Math.abs(candidate.x - other.posX) < halfAW + halfBW &&
      Math.abs(candidate.y - other.posY) < halfAH + halfBH
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Generates clean architectural zone boundaries from existing table zones.
 */
export function buildDefaultZonesLayout(
  zoneNames: string[]
): FloorZoneBoundary[] {
  const unique = Array.from(
    new Set(zoneNames.map((z) => z.trim()).filter(Boolean))
  );
  if (unique.length === 0) {
    unique.push("Main Hall");
  }

  const cols = unique.length === 1 ? 1 : 2;
  const zoneW = unique.length === 1 ? 760 : 480;
  const zoneH = 340;
  const gap = 20;

  return unique.map((name, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      id: `zone-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${idx}`,
      name,
      x: 40 + col * (zoneW + gap),
      y: 40 + row * (zoneH + gap),
      width: zoneW,
      height: zoneH,
    };
  });
}

/**
 * Finds the next collision-free snap-to-grid position inside the given zone,
 * expanding the zone height automatically if additional space is needed.
 */
export function findNextAvailablePosition(params: {
  table: FloorPlanTableItem;
  zone: FloorZoneBoundary;
  placedTables: FloorPlanTableItem[];
}): { x: number; y: number; updatedZone: FloorZoneBoundary } {
  const fp = getTableFootprint(
    params.table.capacity,
    params.table.shape,
    params.table.rotation
  );
  const padX = Math.ceil(fp.width / 2) + ZONE_PADDING;
  const padY = Math.ceil(fp.height / 2) + ZONE_PADDING;
  const stepX = Math.max(GRID_SIZE * 2, snapToGrid(fp.width + TABLE_GAP));
  const stepY = Math.max(GRID_SIZE * 2, snapToGrid(fp.height + TABLE_GAP));

  let zone = { ...params.zone };
  for (let expandPass = 0; expandPass < 6; expandPass++) {
    const startX = snapToGrid(zone.x + padX);
    const endX = zone.x + zone.width - padX;
    const startY = snapToGrid(zone.y + padY);
    const endY = zone.y + zone.height - padY;

    for (let y = startY; y <= endY; y += stepY) {
      for (let x = startX; x <= endX; x += stepX) {
        if (
          !hasTableCollision(
            {
              id: params.table.id,
              x,
              y,
              capacity: params.table.capacity,
              shape: params.table.shape,
              rotation: params.table.rotation,
            },
            params.placedTables
          )
        ) {
          return { x, y, updatedZone: zone };
        }
      }
    }

    // Automatically expand zone height to accommodate more tables
    zone = { ...zone, height: zone.height + 160 };
  }

  return {
    x: snapToGrid(zone.x + zone.width / 2),
    y: snapToGrid(zone.y + zone.height / 2),
    updatedZone: zone,
  };
}

/**
 * Ensures every placed table with (0,0) coordinates gets a valid non-overlapping
 * spot inside its assigned zone while preserving all manually positioned tables.
 */
export function resolveInitialFloorLayout(params: {
  tables: FloorPlanTableItem[];
  savedZones?: FloorZoneBoundary[] | null;
}): {
  tables: FloorPlanTableItem[];
  zones: FloorZoneBoundary[];
} {
  const zoneNames = params.tables.map((t) => t.zone || "Main Hall");
  let zones: FloorZoneBoundary[] =
    params.savedZones && params.savedZones.length > 0
      ? params.savedZones.map((z) => ({ ...z }))
      : buildDefaultZonesLayout(zoneNames);

  // Add any newly introduced table zones not yet in savedZones
  for (const name of Array.from(new Set(zoneNames))) {
    if (!zones.some((z) => z.name.toLowerCase() === name.toLowerCase())) {
      const maxBottom = zones.reduce(
        (m, z) => Math.max(m, z.y + z.height),
        40
      );
      zones.push({
        id: `zone-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${zones.length}`,
        name,
        x: 40,
        y: maxBottom + 20,
        width: 480,
        height: 320,
      });
    }
  }

  // Keep manually placed tables as-is; auto-place only tables at (0,0)
  const resolved: FloorPlanTableItem[] = params.tables.map((t) => ({ ...t }));
  const placedSoFar = resolved.filter(
    (t) => t.isPlaced && (t.posX > 0 || t.posY > 0)
  );

  for (let i = 0; i < resolved.length; i++) {
    const t = resolved[i];
    if (!t.isPlaced || (t.posX > 0 || t.posY > 0)) continue;

    const zIdx = zones.findIndex(
      (z) => z.name.toLowerCase() === (t.zone || "Main Hall").toLowerCase()
    );
    const targetZone = zones[zIdx >= 0 ? zIdx : 0];
    const placed = findNextAvailablePosition({
      table: t,
      zone: targetZone,
      placedTables: placedSoFar,
    });

    resolved[i] = { ...t, posX: placed.x, posY: placed.y };
    if (zIdx >= 0) {
      zones = zones.map((z, idx) => (idx === zIdx ? placed.updatedZone : z));
    }
    placedSoFar.push(resolved[i]);
  }

  return { tables: resolved, zones };
}

/**
 * Cleanly auto-arranges all placed tables within their respective zones.
 */
export function autoArrangeAllTables(params: {
  tables: FloorPlanTableItem[];
  zones: FloorZoneBoundary[];
}): { tables: FloorPlanTableItem[]; zones: FloorZoneBoundary[] } {
  let nextZones = params.zones.map((z) => ({ ...z }));
  const placedSoFar: FloorPlanTableItem[] = [];
  const nextTables = params.tables.map((t) => {
    if (!t.isPlaced) return t;
    const zIdx = nextZones.findIndex(
      (z) => z.name.toLowerCase() === (t.zone || "Main Hall").toLowerCase()
    );
    const zone = nextZones[zIdx >= 0 ? zIdx : 0];
    const spot = findNextAvailablePosition({
      table: t,
      zone,
      placedTables: placedSoFar,
    });
    if (zIdx >= 0) {
      nextZones = nextZones.map((z, idx) =>
        idx === zIdx ? spot.updatedZone : z
      );
    }
    const updated = { ...t, posX: spot.x, posY: spot.y, rotation: 0 };
    placedSoFar.push(updated);
    return updated;
  });

  return { tables: nextTables, zones: nextZones };
}
