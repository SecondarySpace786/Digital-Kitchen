"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Edit3,
  Eye,
  Layers,
  Maximize2,
  Move,
  PanelLeft,
  QrCode,
  Redo2,
  RotateCw,
  Save,
  Trash2,
  Undo2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TableSvgIllustration } from "@/components/domain/TableSvgIllustration";
import { useToast } from "@/components/ui/ToastProvider";
import {
  autoArrangeAllTables,
  findNextAvailablePosition,
  getTableFootprint,
  hasTableCollision,
  resolveInitialFloorLayout,
  snapToGrid,
  type FloorPlanTableItem,
  type FloorZoneBoundary,
  type TableShape,
  type TableStatusValue,
} from "@/lib/floor-plan";
import { cn, formatCurrency } from "@/lib/utils";

interface FloorPlanSnapshot {
  tables: FloorPlanTableItem[];
  zones: FloorZoneBoundary[];
}

interface FloorPlanDesignerProps {
  tables: FloorPlanTableItem[];
  savedZones?: FloorZoneBoundary[] | null;
  zoneFilter?: string;
  canManage: boolean;
  currency?: string;
  defaultMode?: "live" | "edit";
  onOpenQr?: (table: FloorPlanTableItem) => void;
  onEditTable?: (table: FloorPlanTableItem) => void;
  onCreateTableWithPreset?: (preset: {
    capacity: number;
    shape: TableShape;
    zone?: string;
  }) => void;
  onDeleteTable?: (table: FloorPlanTableItem) => void;
  onStatusChange?: (table: FloorPlanTableItem, nextStatus: TableStatusValue) => Promise<void>;
  onLayoutSaved?: () => void;
}

const TEMPLATE_PRESETS: Array<{
  label: string;
  capacity: number;
  shape: TableShape;
  tag: string;
}> = [
  { label: "2-Seat Round", capacity: 2, shape: "ROUND", tag: "2-seat" },
  { label: "4-Seat Square", capacity: 4, shape: "SQUARE", tag: "4-seat" },
  { label: "6-Seat Rect", capacity: 6, shape: "RECTANGLE", tag: "6-seat" },
  { label: "8-Seat Round", capacity: 8, shape: "ROUND", tag: "8-seat" },
  { label: "10-Seat Round", capacity: 10, shape: "ROUND", tag: "10-seat" },
];

export function FloorPlanDesigner({
  tables: incomingTables,
  savedZones = null,
  zoneFilter = "ALL",
  canManage,
  currency = "USD",
  defaultMode = "live",
  onOpenQr,
  onEditTable,
  onCreateTableWithPreset,
  onDeleteTable,
  onStatusChange,
  onLayoutSaved,
}: FloorPlanDesignerProps) {
  const { toast } = useToast();
  const initialResolved = useMemo(
    () => resolveInitialFloorLayout({ tables: incomingTables, savedZones }),
    [incomingTables, savedZones]
  );

  const [mode, setMode] = useState<"live" | "edit">(
    canManage ? defaultMode : "live"
  );
  const [draftTables, setDraftTables] = useState<FloorPlanTableItem[] | null>(
    null
  );
  const [draftZones, setDraftZones] = useState<FloorZoneBoundary[] | null>(
    null
  );
  const [history, setHistory] = useState<FloorPlanSnapshot[]>([]);
  const [future, setFuture] = useState<FloorPlanSnapshot[]>([]);
  const [savingLayout, setSavingLayout] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);

  const tables = useMemo(() => {
    if (!draftTables) return initialResolved.tables;
    const incomingMap = new Map(incomingTables.map((t) => [t.id, t]));
    return draftTables
      .filter((t) => incomingMap.has(t.id))
      .map((t) => {
        const fresh = incomingMap.get(t.id)!;
        return {
          ...t,
          status: fresh.status,
          number: fresh.number,
          name: fresh.name,
          capacity: fresh.capacity,
          zone: fresh.zone,
          assignedWaiter: fresh.assignedWaiter,
          assignedWaiterId: fresh.assignedWaiterId,
          activeOrdersCount: fresh.activeOrdersCount,
          openRequestsCount: fresh.openRequestsCount,
          activeBill: fresh.activeBill,
        };
      });
  }, [draftTables, incomingTables, initialResolved.tables]);

  const zones = useMemo(
    () => draftZones ?? initialResolved.zones,
    [draftZones, initialResolved.zones]
  );

  const setTables = useCallback(
    (
      updater:
        | FloorPlanTableItem[]
        | ((prev: FloorPlanTableItem[]) => FloorPlanTableItem[])
    ) => {
      setDraftTables((prev) => {
        const base = prev ?? initialResolved.tables;
        return typeof updater === "function" ? updater(base) : updater;
      });
    },
    [initialResolved.tables]
  );

  const setZones = useCallback(
    (
      updater:
        | FloorZoneBoundary[]
        | ((prev: FloorZoneBoundary[]) => FloorZoneBoundary[])
    ) => {
      setDraftZones((prev) => {
        const base = prev ?? initialResolved.zones;
        return typeof updater === "function" ? updater(base) : updater;
      });
    },
    [initialResolved.zones]
  );

  // Viewport & Palette state
  const [paletteOpen, setPaletteOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : false
  );

  const [zoom, setZoom] = useState(0.9);
  const [pan, setPan] = useState({ x: 16, y: 16 });
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [inspectingTableId, setInspectingTableId] = useState<string | null>(
    null
  );
  const [collidingId, setCollidingId] = useState<string | null>(null);

  const canvasViewportRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    type: "table" | "zone-move" | "zone-resize" | "pan";
    id?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW?: number;
    origH?: number;
    moved: boolean;
    snapshotPushed?: boolean;
  } | null>(null);

  const pinchRef = useRef<{
    dist: number;
    startZoom: number;
  } | null>(null);

  const pushHistory = useCallback(
    (currTables: FloorPlanTableItem[], currZones: FloorZoneBoundary[]) => {
      setHistory((prev) => [
        ...prev.slice(-24),
        {
          tables: currTables.map((t) => ({ ...t })),
          zones: currZones.map((z) => ({ ...z })),
        },
      ]);
      setFuture([]);
    },
    []
  );

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setFuture((f) => [
      {
        tables: tables.map((t) => ({ ...t })),
        zones: zones.map((z) => ({ ...z })),
      },
      ...f.slice(0, 24),
    ]);
    setHistory((h) => h.slice(0, -1));
    setTables(prev.tables);
    setZones(prev.zones);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setHistory((h) => [
      ...h.slice(-24),
      {
        tables: tables.map((t) => ({ ...t })),
        zones: zones.map((z) => ({ ...z })),
      },
    ]);
    setFuture((f) => f.slice(1));
    setTables(next.tables);
    setZones(next.zones);
  };

  const fitToScreen = useCallback(() => {
    const el = canvasViewportRef.current;
    if (!el || zones.length === 0) return;
    const maxX = Math.max(...zones.map((z) => z.x + z.width)) + 40;
    const maxY = Math.max(...zones.map((z) => z.y + z.height)) + 40;
    const rect = el.getBoundingClientRect();
    const scaleX = rect.width / maxX;
    const scaleY = rect.height / maxY;
    const nextZoom = Math.max(0.1, Math.min(2.0, Math.min(scaleX, scaleY)));
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({ x: 12, y: 12 });
  }, [zones]);

  useEffect(() => {
    fitToScreen();
  }, [fitToScreen]);

  const handleAutoArrange = () => {
    pushHistory(tables, zones);
    const arranged = autoArrangeAllTables({ tables, zones });
    setTables(arranged.tables);
    setZones(arranged.zones);
    toast({
      variant: "success",
      title: "Tables auto-arranged",
      description: "Placed without overlaps inside their assigned zones.",
    });
  };

  const handleResetLayout = () => {
    setResetConfirmOpen(false);
    pushHistory(tables, zones);
    const resetTables = incomingTables.map((t) => ({
      ...t,
      posX: 0,
      posY: 0,
      rotation: 0,
      isPlaced: true,
    }));
    const resolved = resolveInitialFloorLayout({
      tables: resetTables,
      savedZones: null,
    });
    setTables(resolved.tables);
    setZones(resolved.zones);
    toast({
      variant: "info",
      title: "Layout reset",
      description: "Click Save Layout to persist the reset.",
    });
  };

  const handleSaveLayout = async () => {
    setSavingLayout(true);
    try {
      const res = await fetch("/api/tables/layout", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zones,
          tables: tables.map((t) => ({
            id: t.id,
            posX: Math.max(0, Math.round(t.posX)),
            posY: Math.max(0, Math.round(t.posY)),
            rotation: ((Math.round(t.rotation) % 360) + 360) % 360,
            shape: t.shape,
            zone: t.zone,
            isPlaced: t.isPlaced,
          })),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not save layout",
          description: body?.error?.message ?? "Please try again.",
        });
        return;
      }
      setDraftTables(null);
      setDraftZones(null);
      toast({
        variant: "success",
        title: "Floor plan layout saved!",
        description: "Positions, shapes, rotations, and zones are persisted.",
      });
      onLayoutSaved?.();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to save floor plan layout.",
      });
    } finally {
      setSavingLayout(false);
    }
  };

  const updateSelectedTable = (
    id: string,
    patch: Partial<FloorPlanTableItem>
  ) => {
    pushHistory(tables, zones);
    setTables((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  };

  const placeFromPalette = (tableId: string, clientX?: number, clientY?: number) => {
    const target = tables.find((t) => t.id === tableId);
    if (!target || target.isPlaced) return;

    pushHistory(tables, zones);
    const zIdx = zones.findIndex(
      (z) => z.name.toLowerCase() === target.zone.toLowerCase()
    );
    const targetZone = zones[zIdx >= 0 ? zIdx : 0];
    let x = 0;
    let y = 0;

    if (
      typeof clientX === "number" &&
      typeof clientY === "number" &&
      canvasViewportRef.current
    ) {
      const rect = canvasViewportRef.current.getBoundingClientRect();
      x = snapToGrid((clientX - rect.left - pan.x) / zoom);
      y = snapToGrid((clientY - rect.top - pan.y) / zoom);
    }

    if (
      x <= 0 ||
      y <= 0 ||
      hasTableCollision(
        {
          id: target.id,
          x,
          y,
          capacity: target.capacity,
          shape: target.shape,
          rotation: target.rotation,
        },
        tables
      )
    ) {
      const spot = findNextAvailablePosition({
        table: target,
        zone: targetZone,
        placedTables: tables.filter((t) => t.isPlaced),
      });
      x = spot.x;
      y = spot.y;
      if (zIdx >= 0) {
        setZones((prev) =>
          prev.map((z, idx) => (idx === zIdx ? spot.updatedZone : z))
        );
      }
    }

    setTables((prev) =>
      prev.map((t) =>
        t.id === tableId ? { ...t, isPlaced: true, posX: x, posY: y } : t
      )
    );
    setSelectedTableId(tableId);
  };

  // Pointer handlers for drag, resize, pan, and pinch zoom
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      drag.moved = true;
    }

    if (drag.type === "pan") {
      setPan({ x: drag.origX + dx, y: drag.origY + dy });
      return;
    }

    if (mode !== "edit") return;

    if (!drag.snapshotPushed && drag.moved) {
      pushHistory(tables, zones);
      drag.snapshotPushed = true;
    }

    if (drag.type === "table" && drag.id) {
      const nextX = Math.max(40, snapToGrid(drag.origX + dx / zoom));
      const nextY = Math.max(40, snapToGrid(drag.origY + dy / zoom));
      const target = tables.find((t) => t.id === drag.id);
      if (!target) return;

      const collides = hasTableCollision(
        {
          id: target.id,
          x: nextX,
          y: nextY,
          capacity: target.capacity,
          shape: target.shape,
          rotation: target.rotation,
        },
        tables
      );
      setCollidingId(collides ? target.id : null);

      setTables((prev) =>
        prev.map((t) =>
          t.id === drag.id ? { ...t, posX: nextX, posY: nextY } : t
        )
      );
    } else if (drag.type === "zone-move" && drag.id) {
      const nextX = Math.max(20, snapToGrid(drag.origX + dx / zoom));
      const nextY = Math.max(20, snapToGrid(drag.origY + dy / zoom));
      setZones((prev) =>
        prev.map((z) =>
          z.id === drag.id ? { ...z, x: nextX, y: nextY } : z
        )
      );
    } else if (drag.type === "zone-resize" && drag.id) {
      const nextW = Math.max(
        220,
        snapToGrid((drag.origW ?? 400) + dx / zoom)
      );
      const nextH = Math.max(
        180,
        snapToGrid((drag.origH ?? 300) + dy / zoom)
      );
      setZones((prev) =>
        prev.map((z) =>
          z.id === drag.id ? { ...z, width: nextW, height: nextH } : z
        )
      );
    }
  };

  const handlePointerUp = () => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;

    if (drag?.type === "table" && drag.id) {
      if (collidingId === drag.id) {
        setTables((prev) =>
          prev.map((t) =>
            t.id === drag.id
              ? { ...t, posX: drag.origX, posY: drag.origY }
              : t
          )
        );
        toast({
          variant: "info",
          title: "Overlap prevented",
          description: "Tables cannot overlap. Moved back to previous spot.",
        });
      }
      setCollidingId(null);

      if (!drag.moved) {
        setSelectedTableId(drag.id);
        if (mode === "live") {
          setInspectingTableId(drag.id);
        }
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (!pinchRef.current) {
        pinchRef.current = { dist, startZoom: zoom };
      } else {
        const scale = dist / pinchRef.current.dist;
        const next = Math.max(
          0.1,
          Math.min(2.5, Number((pinchRef.current.startZoom * scale).toFixed(2)))
        );
        setZoom(next);
      }
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current = null;
  };

  const visibleZones = useMemo(
    () =>
      zoneFilter === "ALL"
        ? zones
        : zones.filter((z) => z.name === zoneFilter),
    [zones, zoneFilter]
  );

  const placedTables = useMemo(
    () =>
      tables.filter(
        (t) =>
          t.isPlaced && (zoneFilter === "ALL" || t.zone === zoneFilter)
      ),
    [tables, zoneFilter]
  );

  const unplacedTables = useMemo(
    () => tables.filter((t) => !t.isPlaced),
    [tables]
  );

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? null;
  const inspectingTable =
    tables.find((t) => t.id === inspectingTableId) ?? null;

  const canvasW = Math.max(
    1100,
    ...visibleZones.map((z) => z.x + z.width + 80)
  );
  const canvasH = Math.max(
    740,
    ...visibleZones.map((z) => z.y + z.height + 80)
  );

  return (
    <div className="space-y-3">
      {/* Top Designer Toolbar */}
      <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white p-2.5 sm:p-3 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setPaletteOpen((p) => !p)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors cursor-pointer",
              paletteOpen
                ? "border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            )}
          >
            <PanelLeft className="h-3.5 w-3.5" />
            Asset Palette
          </button>

          {canManage && (
            <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setMode("live")}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors cursor-pointer",
                  mode === "live"
                    ? "bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950"
                    : "text-zinc-600 dark:text-zinc-300"
                )}
              >
                <Eye className="h-3 w-3" />
                Live View
              </button>
              <button
                type="button"
                onClick={() => setMode("edit")}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors cursor-pointer",
                  mode === "edit"
                    ? "bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950"
                    : "text-zinc-600 dark:text-zinc-300"
                )}
              >
                <Move className="h-3 w-3" />
                Edit Layout
              </button>
            </div>
          )}

          {/* Compact Status Legend Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLegendOpen((p) => !p)}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 whitespace-nowrap transition-colors cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              title="Table Status Legend"
            >
              <span className="inline-flex items-center -space-x-0.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white dark:ring-zinc-800" />
                <span className="h-2 w-2 rounded-full bg-red-500 ring-1 ring-white dark:ring-zinc-800" />
                <span className="h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white dark:ring-zinc-800" />
                <span className="h-2 w-2 rounded-full bg-sky-500 ring-1 ring-white dark:ring-zinc-800" />
              </span>
              <span>Status</span>
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            </button>

            {legendOpen && (
              <div className="absolute left-0 z-30 mt-1.5 w-44 rounded-xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900 space-y-1 text-xs">
                <div className="flex items-center gap-2 rounded-lg px-2 py-1 text-zinc-700 dark:text-zinc-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  <span>Available</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2 py-1 text-zinc-700 dark:text-zinc-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  <span>Occupied</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2 py-1 text-zinc-700 dark:text-zinc-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  <span>Cleaning</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2 py-1 text-zinc-700 dark:text-zinc-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                  <span>Reserved</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Controls: Undo, Redo, Auto Arrange, Reset, Save, Zoom */}
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 shrink-0">
          {mode === "edit" && canManage && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2 text-xs"
                disabled={history.length === 0}
                onClick={handleUndo}
                title="Undo"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2 text-xs"
                disabled={future.length === 0}
                onClick={handleRedo}
                title="Redo"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2.5 text-xs"
                onClick={handleAutoArrange}
                leftIcon={<Wand2 className="h-3.5 w-3.5 text-amber-600" />}
              >
                Auto Arrange
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2.5 text-xs"
                onClick={() => setResetConfirmOpen(true)}
              >
                Reset
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="h-8 px-3 text-xs"
                isLoading={savingLayout}
                onClick={() => void handleSaveLayout()}
                leftIcon={<Save className="h-3.5 w-3.5" />}
              >
                Save Layout
              </Button>
            </>
          )}

          <div className="inline-flex items-center rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.1, Number((z - 0.1).toFixed(2))))}
              aria-label="Zoom out"
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-white dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[42px] text-center font-mono text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.1).toFixed(2))))}
              aria-label="Zoom in"
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-white dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={fitToScreen}
              title="Fit to Screen"
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-white dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Selected Table Edit Inspector Bar */}
      {mode === "edit" && selectedTable && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-2.5 text-xs dark:border-amber-500/40 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-zinc-900 dark:text-zinc-100">
              Selected: Table {selectedTable.number}
            </span>
            <Badge variant="neutral">{selectedTable.capacity} seats</Badge>
            <Badge variant="info">{selectedTable.zone}</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() =>
                updateSelectedTable(selectedTable.id, {
                  rotation: (selectedTable.rotation + 45) % 360,
                })
              }
              leftIcon={<RotateCw className="h-3 w-3" />}
            >
              Rotate 45°
            </Button>
            {(["ROUND", "SQUARE", "RECTANGLE"] as const).map((sh) => (
              <button
                key={sh}
                type="button"
                onClick={() =>
                  updateSelectedTable(selectedTable.id, { shape: sh })
                }
                className={cn(
                  "h-7 rounded-lg border px-2 text-[11px] font-semibold cursor-pointer",
                  selectedTable.shape === sh
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-amber-500 dark:bg-amber-500 dark:text-zinc-950"
                    : "border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                )}
              >
                {sh.charAt(0) + sh.slice(1).toLowerCase()}
              </button>
            ))}
            {onEditTable && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                onClick={() => onEditTable(selectedTable)}
                leftIcon={<Edit3 className="h-3 w-3" />}
              >
                Edit
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px]"
              onClick={() =>
                updateSelectedTable(selectedTable.id, { isPlaced: false })
              }
            >
              Unplace
            </Button>
          </div>
        </div>
      )}

      {/* Main Designer Area: Collapsible Asset Palette + Architectural Canvas */}
      <div className="relative flex flex-col gap-3 lg:flex-row">
        {paletteOpen && (
          <aside className="w-full shrink-0 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-950 lg:w-64 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2 dark:border-zinc-800">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-100">
                <Layers className="h-3.5 w-3.5 text-amber-600" />
                Asset Palette
              </h3>
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label="Collapse palette"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Unplaced Existing Tables */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Unplaced Tables ({unplacedTables.length})
              </p>
              {unplacedTables.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-200 p-2.5 text-[11px] text-zinc-400 dark:border-zinc-800">
                  All restaurant tables are placed on the floor plan.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {unplacedTables.map((t) => (
                    <div
                      key={t.id}
                      draggable={canManage}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/table-id", t.id);
                      }}
                      onClick={() => {
                        if (canManage) {
                          setMode("edit");
                          placeFromPalette(t.id);
                        }
                      }}
                      className="flex flex-col items-center rounded-xl border border-zinc-200 bg-zinc-50 p-2 hover:border-amber-400 cursor-pointer dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      <TableSvgIllustration
                        number={t.number}
                        capacity={t.capacity}
                        shape={t.shape}
                        status={t.status}
                        compact
                      />
                      <span className="mt-1 text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                        {t.capacity}-seat · {t.zone}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* New Table Presets */}
            {canManage && onCreateTableWithPreset && (
              <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Add Table Preset
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {TEMPLATE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        onCreateTableWithPreset({
                          capacity: preset.capacity,
                          shape: preset.shape,
                          zone: zoneFilter !== "ALL" ? zoneFilter : undefined,
                        })
                      }
                      className="flex flex-col items-center rounded-xl border border-zinc-200 bg-zinc-50 p-2 hover:border-amber-500 hover:bg-amber-50/40 transition-colors cursor-pointer dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-amber-500/60"
                    >
                      <TableSvgIllustration
                        number="+"
                        capacity={preset.capacity}
                        shape={preset.shape}
                        showStatusDot={false}
                        compact
                      />
                      <span className="mt-1 text-[10px] font-semibold text-zinc-700 dark:text-zinc-300">
                        {preset.tag}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Architectural CAD Canvas Viewport */}
        <div
          ref={canvasViewportRef}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const tableId = e.dataTransfer.getData("text/table-id");
            if (tableId && canManage) {
              setMode("edit");
              placeFromPalette(tableId, e.clientX, e.clientY);
            }
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === "true") {
              setSelectedTableId(null);
              dragStateRef.current = {
                type: "pan",
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
                moved: false,
              };
            }
          }}
          className="relative h-[540px] sm:h-[620px] flex-1 overflow-hidden rounded-2xl border border-zinc-300 bg-[#f6f5f0] dark:border-zinc-800 dark:bg-[#111114] touch-none select-none shadow-inner"
        >
          {/* Architectural Grid Layer */}
          <div
            data-canvas-bg="true"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "0 0",
              width: canvasW,
              height: canvasH,
              backgroundImage:
                "linear-gradient(to right, rgba(113,113,122,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(113,113,122,0.14) 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
            className="relative"
          >
            {/* Zone Boundaries */}
            {visibleZones.map((zone) => (
              <div
                key={zone.id}
                style={{
                  left: zone.x,
                  top: zone.y,
                  width: zone.width,
                  height: zone.height,
                }}
                className="absolute rounded-xl border border-zinc-400/70 bg-white/35 dark:border-zinc-600/80 dark:bg-zinc-900/35"
              >
                <div
                  onPointerDown={(e) => {
                    if (mode !== "edit") return;
                    e.stopPropagation();
                    dragStateRef.current = {
                      type: "zone-move",
                      id: zone.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: zone.x,
                      origY: zone.y,
                      moved: false,
                    };
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-br-xl border-b border-r border-zinc-400/60 bg-white/80 px-3 py-1 text-[11px] font-bold tracking-wide text-zinc-700 dark:border-zinc-600/70 dark:bg-zinc-900/90 dark:text-zinc-200",
                    mode === "edit" && "cursor-move"
                  )}
                >
                  {zone.name}
                </div>

                {/* Editable Zone Resize Handle */}
                {mode === "edit" && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragStateRef.current = {
                        type: "zone-resize",
                        id: zone.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: zone.x,
                        origY: zone.y,
                        origW: zone.width,
                        origH: zone.height,
                        moved: false,
                      };
                    }}
                    title="Drag to resize zone"
                    className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize rounded-tl-md bg-amber-500/80 hover:bg-amber-500"
                  />
                )}
              </div>
            ))}

            {/* Placed Tables */}
            {placedTables.map((t) => {
              const fp = getTableFootprint(t.capacity, t.shape, t.rotation);
              const isColliding = collidingId === t.id;
              return (
                <div
                  key={t.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    dragStateRef.current = {
                      type: "table",
                      id: t.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: t.posX,
                      origY: t.posY,
                      moved: false,
                    };
                  }}
                  style={{
                    left: t.posX,
                    top: t.posY,
                    width: fp.width,
                    height: fp.height,
                    transform: "translate(-50%, -50%)",
                  }}
                  className={cn(
                    "motion-pop absolute flex items-center justify-center rounded-2xl [&_*]:transition-colors [&_*]:duration-500",
                    mode === "edit" ? "transition-shadow" : "transition-[left,top,box-shadow] duration-500",
                    mode === "edit" ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                    isColliding && "ring-2 ring-rose-500 bg-rose-500/10"
                  )}
                >
                  <TableSvgIllustration
                    number={t.number}
                    capacity={t.capacity}
                    shape={t.shape}
                    status={t.status}
                    rotation={t.rotation}
                    selected={selectedTableId === t.id}
                  />
                </div>
              );
            })}
          </div>

          {/* Mobile Compact Status Legend */}
          <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/80 bg-white/90 px-2.5 py-1.5 text-[10px] font-semibold text-zinc-700 backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-200 xl:hidden">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Available
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              Occupied
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Cleaning
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-sky-500" />
              Reserved
            </span>
          </div>
        </div>
      </div>

      {/* Table Details Management Modal */}
      <Modal
        open={inspectingTable !== null}
        onClose={() => setInspectingTableId(null)}
        title={
          inspectingTable
            ? `Table ${inspectingTable.number}${
                inspectingTable.name ? ` — ${inspectingTable.name}` : ""
              }`
            : "Table Details"
        }
        description={
          inspectingTable
            ? `${inspectingTable.zone} · ${inspectingTable.capacity} Seats · ${inspectingTable.shape}`
            : undefined
        }
      >
        {inspectingTable && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase text-zinc-500">
                  Current Status
                </p>
                <Badge
                  variant={
                    inspectingTable.status === "AVAILABLE"
                      ? "success"
                      : inspectingTable.status === "OCCUPIED"
                      ? "danger"
                      : inspectingTable.status === "NEEDS_CLEANING"
                      ? "warning"
                      : "info"
                  }
                >
                  {inspectingTable.status.replaceAll("_", " ")}
                </Badge>
              </div>
              {typeof inspectingTable.activeOrdersCount === "number" && (
                <div className="text-right">
                  <p className="font-bold text-zinc-900">
                    {inspectingTable.activeOrdersCount} active order(s)
                  </p>
                  {typeof inspectingTable.activeBill === "number" &&
                    inspectingTable.activeBill > 0 && (
                      <p className="text-amber-700 font-semibold">
                        Bill: {formatCurrency(inspectingTable.activeBill, currency)}
                      </p>
                    )}
                </div>
              )}
            </div>

            {onStatusChange && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase text-zinc-500">
                  Update Table Status
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: "AVAILABLE", label: "Available", dot: "bg-emerald-500" },
                      { id: "OCCUPIED", label: "Occupied", dot: "bg-red-500" },
                      { id: "NEEDS_CLEANING", label: "Cleaning", dot: "bg-amber-500" },
                      { id: "RESERVED", label: "Reserved", dot: "bg-sky-500" },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => void onStatusChange(inspectingTable, st.id)}
                      className={cn(
                        "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2 text-[11px] font-semibold cursor-pointer",
                        inspectingTable.status === st.id
                          ? "border-zinc-900 bg-zinc-900 text-white"
                          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                      )}
                    >
                      <span className={cn("h-2 w-2 rounded-full", st.dot)} />
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-100 pt-3">
              {onOpenQr && (
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<QrCode className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setInspectingTableId(null);
                    onOpenQr(inspectingTable);
                  }}
                >
                  QR Code
                </Button>
              )}
              {canManage && onEditTable && (
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setInspectingTableId(null);
                    onEditTable(inspectingTable);
                  }}
                >
                  Edit Table
                </Button>
              )}
              {canManage && onDeleteTable && (
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setInspectingTableId(null);
                    onDeleteTable(inspectingTable);
                  }}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Reset Confirmation Modal */}
      <Modal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Reset Floor Plan Layout?"
        description="This will reset all table coordinates, rotations, and zone boundaries to the default automatic layout."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setResetConfirmOpen(false)}
          >
            Cancel
          </Button>
          <Button size="sm" variant="danger" onClick={handleResetLayout}>
            <Check className="h-3.5 w-3.5" />
            Yes, Reset Layout
          </Button>
        </div>
      </Modal>
    </div>
  );
}
