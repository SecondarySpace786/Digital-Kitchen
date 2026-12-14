"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  Download,
  Edit3,
  ExternalLink,
  LayoutGrid,
  List,
  Map as MapIcon,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { FloorPlanDesigner } from "@/components/domain/FloorPlanDesigner";
import { TableCard } from "@/components/domain/TableCard";
import { useToast } from "@/components/ui/ToastProvider";
import {
  normalizeTableShape,
  type FloorPlanTableItem,
  type FloorZoneBoundary,
  type TableShape,
  type TableStatusValue,
} from "@/lib/floor-plan";
import { cn } from "@/lib/utils";

export interface TableRow {
  id: string;
  number: string;
  name: string | null;
  qrCodeToken: string;
  capacity: number;
  zone: string;
  posX?: number;
  posY?: number;
  rotation?: number;
  shape?: string;
  isPlaced?: boolean;
  status: "AVAILABLE" | "OCCUPIED" | "RESERVED" | "NEEDS_CLEANING";
  assignedWaiterId: string | null;
  assignedWaiter: { id: string; name: string; role: string } | null;
}

interface WaiterOption {
  id: string;
  name: string;
  role: string;
}

const DEFAULT_TABLE_NUMBERS = Array.from(
  { length: 20 },
  (_, i) => `T-${String(i + 1).padStart(2, "0")}`
);

const DEFAULT_FLOOR_ZONES = [
  "Main Hall",
  "Outdoor",
  "Patio",
  "VIP Lounge",
  "Family Section",
  "Rooftop",
  "Window Side",
  "Private Room",
  "Bar Counter",
];

export function TablesManager({
  restaurantName,
  restaurantSlug,
  initialTables,
  initialZonesLayout = null,
  waiters,
  canManage,
}: {
  restaurantName: string;
  restaurantSlug: string;
  initialTables: TableRow[];
  initialZonesLayout?: unknown;
  waiters: WaiterOption[];
  canManage: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [tables, setTables] = useState(initialTables);
  const [zonesLayout, setZonesLayout] = useState<FloorZoneBoundary[] | null>(
    Array.isArray(initialZonesLayout)
      ? (initialZonesLayout as FloorZoneBoundary[])
      : null
  );
  const [zoneFilter, setZoneFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | TableRow["status"]
  >("ALL");
  const [viewMode, setViewMode] = useState<"cards" | "list" | "floorplan">(
    "cards"
  );
  const [cardCols, setCardCols] = useState<2 | 3 | 4>(4);

  // Create/Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<TableRow | null>(null);
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("4");
  const [zone, setZone] = useState("Main Hall");
  const [shape, setShape] = useState<TableShape>("ROUND");
  const [status, setStatus] = useState<TableRow["status"]>("AVAILABLE");
  const [assignedWaiterId, setAssignedWaiterId] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Custom dropdown options + quick-add popup
  const [customTableNumbers, setCustomTableNumbers] = useState<string[]>([]);
  const [customFloorZones, setCustomFloorZones] = useState<string[]>([]);
  const [addOptionModal, setAddOptionModal] = useState<null | "number" | "zone">(
    null
  );
  const [newOptionValue, setNewOptionValue] = useState("");

  // QR Modal
  const [qrTable, setQrTable] = useState<TableRow | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrSvg, setQrSvg] = useState<string>("");
  const [regenerating, setRegenerating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshTables = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch("/api/tables/layout", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.tables)) setTables(json.tables);
        if (Array.isArray(json.zonesLayout)) setZonesLayout(json.zonesLayout);
      }
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      fetch("/api/tables/layout", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!json) return;
          if (Array.isArray(json.tables)) setTables(json.tables);
          if (Array.isArray(json.zonesLayout)) setZonesLayout(json.zonesLayout);
        })
        .catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, []);

  const zones = Array.from(new Set(tables.map((t) => t.zone))).sort();
  const tableNumberOptions = Array.from(
    new Set([
      ...DEFAULT_TABLE_NUMBERS,
      ...tables.map((t) => t.number),
      ...customTableNumbers,
      ...(number ? [number] : []),
    ])
  );
  const floorZoneOptions = Array.from(
    new Set([
      ...DEFAULT_FLOOR_ZONES,
      ...tables.map((t) => t.zone),
      ...customFloorZones,
      ...(zone ? [zone] : []),
    ])
  );

  function openAddOptionPopup(target: "number" | "zone") {
    setNewOptionValue("");
    setAddOptionModal(target);
  }

  function handleSaveNewOption(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newOptionValue.trim();
    if (!trimmed) return;

    if (addOptionModal === "number") {
      setCustomTableNumbers((prev) =>
        prev.includes(trimmed) ? prev : [...prev, trimmed]
      );
      setNumber(trimmed);
    } else if (addOptionModal === "zone") {
      setCustomFloorZones((prev) =>
        prev.includes(trimmed) ? prev : [...prev, trimmed]
      );
      setZone(trimmed);
    }
    setAddOptionModal(null);
    setNewOptionValue("");
  }

  const qrUrl = qrTable
    ? `${
        typeof window !== "undefined" ? window.location.origin : ""
      }/r/${restaurantSlug}/t/${qrTable.qrCodeToken}`
    : "";

  useEffect(() => {
    if (!qrTable || !qrUrl) return;
    let active = true;

    Promise.all([
      QRCode.toDataURL(qrUrl, { width: 512, margin: 2 }),
      QRCode.toString(qrUrl, { type: "svg", margin: 2 }),
    ])
      .then(([dataUrl, svg]) => {
        if (!active) return;
        setQrDataUrl(dataUrl);
        setQrSvg(svg);
      })
      .catch(() => {
        if (!active) return;
        setQrDataUrl("");
        setQrSvg("");
      });

    return () => {
      active = false;
    };
  }, [qrTable, qrUrl]);

  function openCreateModal(preset?: {
    capacity?: number;
    shape?: TableShape;
    zone?: string;
  }) {
    setEditingTable(null);
    setNumber(`T-${String(tables.length + 1).padStart(2, "0")}`);
    setName("");
    setCapacity(String(preset?.capacity ?? 4));
    setZone(preset?.zone ?? (zoneFilter !== "ALL" ? zoneFilter : "Main Hall"));
    setShape(preset?.shape ?? "ROUND");
    setStatus("AVAILABLE");
    setAssignedWaiterId("");
    setModalOpen(true);
  }

  function openEditModal(table: TableRow) {
    setEditingTable(table);
    setNumber(table.number);
    setName(table.name ?? "");
    setCapacity(String(table.capacity));
    setZone(table.zone);
    setShape(normalizeTableShape(table.shape));
    setStatus(table.status);
    setAssignedWaiterId(table.assignedWaiterId ?? "");
    setModalOpen(true);
  }

  async function handleSaveTable(event: React.FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    try {
      const endpoint = editingTable
        ? `/api/tables/${editingTable.id}`
        : "/api/tables";

      const res = await fetch(endpoint, {
        method: editingTable ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          number,
          name,
          capacity: Number(capacity) || 4,
          zone,
          shape,
          status,
          assignedWaiterId,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Table save failed",
          description: body?.error?.message ?? "Please verify table fields.",
        });
        return;
      }

      const saved = body.table as TableRow;
      setTables((prev) =>
        editingTable
          ? prev.map((t) => (t.id === saved.id ? saved : t))
          : [...prev, saved]
      );
      setModalOpen(false);
      toast({
        variant: "success",
        title: editingTable ? "Table updated" : "Table created",
        description: `Table ${saved.number} (${saved.zone})`,
      });
      router.refresh();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteTable(table: TableRow) {
    const res = await fetch(`/api/tables/${table.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not remove table" });
      return;
    }
    setTables((prev) => prev.filter((t) => t.id !== table.id));
    toast({ variant: "info", title: `Removed table ${table.number}` });
    router.refresh();
  }

  async function handleRegenerateQr() {
    if (!qrTable) return;
    setRegenerating(true);
    try {
      const res = await fetch(`/api/tables/${qrTable.id}/regenerate-qr`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) {
        toast({ variant: "error", title: "Failed to regenerate QR token" });
        return;
      }
      const updated = body.table as TableRow;
      setTables((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      setQrTable(updated);
      toast({
        variant: "success",
        title: "QR code rotated",
        description: `Generated fresh QR token for Table ${updated.number}.`,
      });
    } finally {
      setRegenerating(false);
    }
  }

  function downloadFile(content: string, filename: string, isDataUrl: boolean) {
    const link = document.createElement("a");
    link.href = isDataUrl
      ? content
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function handlePrintCard() {
    if (!qrTable || !qrDataUrl) return;
    const win = window.open("", "_blank", "width=560,height=820");
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Table ${qrTable.number} — Branded Tent Card</title>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
          <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap" rel="stylesheet" />
          <style>
            * { box-sizing: border-box; }
            body { font-family: 'Poppins', system-ui, sans-serif; display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:100vh; margin:0; padding:24px; background:#f4f4f5; color:#18181b; }
            .tent { width:360px; background:#ffffff; border-radius:24px; overflow:hidden; box-shadow:0 20px 45px rgba(0,0,0,0.12); border:1px solid #e4e4e7; }
            .fold-side { padding:26px 28px; text-align:center; }
            .fold-line { border-top:2px dashed #d4d4d8; position:relative; text-align:center; }
            .fold-label { position:relative; top:-10px; background:#fff; padding:0 10px; font-size:10px; letter-spacing:0.12em; text-transform:uppercase; color:#a1a1aa; }
            .brand-bar { background:linear-gradient(135deg,#18181b,#27272a); color:#fff; padding:18px 24px; text-align:center; }
            .brand-bar h1 { margin:0; font-size:20px; font-weight:800; letter-spacing:-0.02em; }
            .brand-bar p { margin:4px 0 0; font-size:11px; color:#fbbf24; font-weight:600; letter-spacing:0.08em; text-transform:uppercase; }
            .qr-box { display:inline-block; margin:16px auto 12px; padding:12px; border-radius:18px; border:2px solid #f4f4f5; background:#fff; box-shadow:0 4px 12px rgba(0,0,0,0.05); }
            .qr-box img { width:195px; height:195px; display:block; }
            .table-pill { display:inline-block; padding:6px 18px; border-radius:999px; background:#18181b; color:#fbbf24; font-weight:700; font-size:13px; }
            .zone-sub { margin:6px 0 0; font-size:11px; color:#71717a; font-weight:500; }
            .perks { margin:14px 0 0; padding:10px 12px; border-radius:12px; background:#fffbeb; border:1px solid #fde68a; font-size:11px; color:#92400e; font-weight:600; line-height:1.5; }
            .upside-down { transform:rotate(180deg); opacity:0.9; }
            @media print {
              body { background:#fff; padding:0; }
              .tent { box-shadow:none; border:1px solid #d4d4d8; }
            }
          </style>
        </head>
        <body>
          <div class="tent">
            <div class="fold-side upside-down">
              <div class="table-pill">Table ${qrTable.number}</div>
              <p class="zone-sub">${restaurantName} · ${qrTable.zone}</p>
              <p class="perks">Scan QR on the front side to order &amp; pay</p>
            </div>
            <div class="fold-line"><span class="fold-label">Fold Here</span></div>
            <div class="brand-bar">
              <h1>${restaurantName}</h1>
              <p>Smart Digital Dining</p>
            </div>
            <div class="fold-side">
              <div class="qr-box">
                <img src="${qrDataUrl}" alt="QR Code" />
              </div>
              <div>
                <span class="table-pill">Table ${qrTable.number}</span>
                <p class="zone-sub">${qrTable.zone}${qrTable.name ? ` · ${qrTable.name}` : ""}</p>
              </div>
              <div class="perks">
                Scan to Order · Track Live ETA<br />
                Play Table Games · Earn 15% Loyalty Reward
              </div>
            </div>
          </div>
          <script>window.onload = () => { setTimeout(() => window.print(), 250); }</script>
        </body>
      </html>
    `);
    win.document.close();
  }

  const visibleTables = tables.filter((t) => {
    if (zoneFilter !== "ALL" && t.zone !== zoneFilter) return false;
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">
            Dining Tables & QR Codes
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Every table gets a unique QR code pointing to{" "}
            <span className="font-mono text-zinc-800">
              /r/{restaurantSlug}/t/[code]
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {zones.length > 0 && (
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800"
            >
              <option value="ALL">All Zones ({tables.length})</option>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          )}
          <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer",
                viewMode === "cards"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer",
                viewMode === "list"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              )}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("floorplan")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer",
                viewMode === "floorplan"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              )}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Floor Map
            </button>
          </div>
          {canManage && (
            <Button
              size="sm"
              variant="secondary"
              className="h-9"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => openCreateModal()}
            >
              Add Table
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="ml-auto h-9"
            disabled={refreshing}
            onClick={() => void handleRefreshTables()}
            leftIcon={
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
            }
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {viewMode !== "floorplan" && (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: `All Tables  (${tables.length})` },
                { id: "AVAILABLE", label: "Available" },
                { id: "OCCUPIED", label: "Occupied" },
                { id: "RESERVED", label: "Reserved" },
                { id: "NEEDS_CLEANING", label: "Cleaning" },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={cn(
                  "h-8 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer",
                  statusFilter === st.id
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                )}
              >
                {st.label}
              </button>
            ))}
          </div>

          {viewMode === "cards" && (
            <div className="inline-flex self-end items-center gap-1 rounded-xl border border-zinc-200 bg-white p-0.5 text-[11px] font-semibold">
              <span className="px-2 text-zinc-400">Cols</span>
              {([2, 3, 4] as const).map((cols) => (
                <button
                  key={cols}
                  type="button"
                  onClick={() => setCardCols(cols)}
                  className={cn(
                    "h-7 w-7 rounded-lg transition-colors cursor-pointer",
                    cardCols === cols
                      ? "bg-amber-600 text-white"
                      : "text-zinc-600 hover:bg-zinc-100"
                  )}
                >
                  {cols}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {viewMode === "floorplan" ? (
        <FloorPlanDesigner
          tables={tables.map(
            (t): FloorPlanTableItem => ({
              ...t,
              posX: t.posX ?? 0,
              posY: t.posY ?? 0,
              rotation: t.rotation ?? 0,
              shape: normalizeTableShape(t.shape),
              isPlaced: t.isPlaced ?? true,
            })
          )}
          savedZones={zonesLayout}
          zoneFilter={zoneFilter}
          canManage={canManage}
          defaultMode="live"
          onOpenQr={(t) => {
            const match = tables.find((row) => row.id === t.id);
            if (match) setQrTable(match);
          }}
          onEditTable={(t) => {
            const match = tables.find((row) => row.id === t.id);
            if (match) openEditModal(match);
          }}
          onCreateTableWithPreset={(preset) => openCreateModal(preset)}
          onDeleteTable={(t) => {
            const match = tables.find((row) => row.id === t.id);
            if (match) void handleDeleteTable(match);
          }}
          onStatusChange={async (t, nextStatus: TableStatusValue) => {
            const res = await fetch(`/api/tables/${t.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                number: t.number,
                name: t.name ?? "",
                capacity: t.capacity,
                zone: t.zone,
                status: nextStatus,
                assignedWaiterId: t.assignedWaiterId ?? "",
              }),
            });
            if (res.ok) {
              const body = await res.json();
              const updated = body.table as TableRow;
              setTables((prev) =>
                prev.map((row) => (row.id === updated.id ? updated : row))
              );
              toast({
                variant: "success",
                title: `Table ${t.number} marked ${nextStatus.replaceAll("_", " ")}`,
              });
            }
          }}
          onLayoutSaved={async () => {
            const res = await fetch("/api/tables/layout", { cache: "no-store" });
            if (res.ok) {
              const json = await res.json();
              if (Array.isArray(json.tables)) setTables(json.tables);
              if (Array.isArray(json.zonesLayout)) setZonesLayout(json.zonesLayout);
            }
          }}
        />
      ) : visibleTables.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <QrCode className="mx-auto h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-900">
            No tables configured yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Create your dining floor tables to generate printable QR codes.
          </p>
          {canManage && (
            <Button
              className="mt-4"
              variant="secondary"
              size="sm"
              onClick={() => openCreateModal()}
            >
              Create First Table
            </Button>
          )}
        </div>
      ) : viewMode === "list" ? (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Table</th>
                <th className="px-4 py-2.5">Zone</th>
                <th className="px-4 py-2.5">Seats</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">QR Link</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {visibleTables.map((table) => (
                <tr key={table.id} className="hover:bg-zinc-50/70">
                  <td className="px-4 py-2.5 font-bold text-zinc-900 whitespace-nowrap">
                    Table {table.number}
                    {table.name && (
                      <p className="text-[11px] font-normal text-zinc-500">
                        {table.name}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-700 whitespace-nowrap">
                    {table.zone}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-700 whitespace-nowrap">
                    {table.capacity}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <Badge
                      variant={
                        table.status === "AVAILABLE"
                          ? "success"
                          : table.status === "OCCUPIED"
                          ? "danger"
                          : table.status === "NEEDS_CLEANING"
                          ? "warning"
                          : "info"
                      }
                    >
                      {table.status.replaceAll("_", " ")}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-500 max-w-[200px] truncate">
                    /r/{restaurantSlug}/t/{table.qrCodeToken}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => setQrTable(table)}
                        leftIcon={<QrCode className="h-3 w-3" />}
                      >
                        QR
                      </Button>
                      {canManage && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => openEditModal(table)}
                          leftIcon={<Edit3 className="h-3 w-3" />}
                        >
                          Edit
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 gap-4",
            cardCols === 2
              ? "sm:grid-cols-2"
              : cardCols === 3
              ? "sm:grid-cols-2 lg:grid-cols-3"
              : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          )}
        >
          {visibleTables.map((table) => (
            <div key={table.id} className="flex flex-col">
              <TableCard
                number={table.number}
                name={table.name}
                capacity={table.capacity}
                zone={table.zone}
                status={table.status}
                assignedWaiterName={table.assignedWaiter?.name ?? null}
                onClick={() => setQrTable(table)}
              />
              <div className="mt-2 flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-3 py-2">
                <button
                  type="button"
                  onClick={() => setQrTable(table)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:text-amber-800 cursor-pointer"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR Code
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(table)}
                    aria-label={`Edit table ${table.number}`}
                    className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(table)}
                      aria-label={`Delete table ${table.number}`}
                      className="rounded-md p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Table Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          if (!addOptionModal) setModalOpen(false);
        }}
        title={editingTable ? `Edit Table ${editingTable.number}` : "Add Table"}
      >
        <form onSubmit={handleSaveTable} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700">
                  Table Number
                </label>
                <button
                  type="button"
                  onClick={() => openAddOptionPopup("number")}
                  title="Add new table number"
                  aria-label="Add new table number"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-700 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <select
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                required
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900"
              >
                <option value="" disabled>
                  Select table number...
                </option>
                {tableNumberOptions.map((num) => (
                  <option key={num} value={num}>
                    {num}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Friendly Label (Optional)"
              placeholder="Window Booth"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Seating Capacity"
              type="number"
              min="1"
              max="40"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              required
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700">
                  Floor Zone
                </label>
                <button
                  type="button"
                  onClick={() => openAddOptionPopup("zone")}
                  title="Add new floor zone"
                  aria-label="Add new floor zone"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-700 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                required
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900"
              >
                <option value="" disabled>
                  Select floor zone...
                </option>
                {floorZoneOptions.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Table Shape
              </label>
              <select
                value={shape}
                onChange={(e) => setShape(e.target.value as TableShape)}
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs"
              >
                <option value="ROUND">Round</option>
                <option value="SQUARE">Square</option>
                <option value="RECTANGLE">Rectangle</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Status
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as TableRow["status"])
                }
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs"
              >
                <option value="AVAILABLE">Available</option>
                <option value="OCCUPIED">Occupied</option>
                <option value="RESERVED">Reserved</option>
                <option value="NEEDS_CLEANING">Needs Cleaning</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Assigned Waiter
              </label>
              <select
                value={assignedWaiterId}
                onChange={(e) => setAssignedWaiterId(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {waiters.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={isSaving}>
              {editingTable ? "Save Table" : "Create Table"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Quick-Add New Table Number / Floor Zone Popup */}
      <Modal
        open={addOptionModal !== null}
        onClose={() => setAddOptionModal(null)}
        size="sm"
        title={
          addOptionModal === "number"
            ? "Add New Table Number"
            : "Add New Floor Zone"
        }
      >
        <form onSubmit={handleSaveNewOption} className="space-y-4">
          <Input
            label={
              addOptionModal === "number" ? "Table Number" : "Floor Zone Name"
            }
            placeholder={
              addOptionModal === "number" ? "e.g. VIP-01" : "e.g. Terrace"
            }
            value={newOptionValue}
            onChange={(e) => setNewOptionValue(e.target.value)}
            autoFocus
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddOptionModal(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Add &amp; Select
            </Button>
          </div>
        </form>
      </Modal>

      {/* QR Code Preview & Download Modal */}
      <Modal
        open={Boolean(qrTable)}
        onClose={() => setQrTable(null)}
        title={qrTable ? `Table ${qrTable.number} QR Code` : "Table QR"}
        description={
          qrTable ? `${restaurantName} · ${qrTable.zone}` : undefined
        }
      >
        {qrTable && (
          <div className="space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-[#f8f7f4] p-6">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt={`QR code for table ${qrTable.number}`}
                  className="h-52 w-52 rounded-xl border border-zinc-200 bg-white p-2 shadow-xs"
                />
              ) : (
                <div className="h-52 w-52 animate-pulse rounded-xl bg-zinc-200" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <a
                href={qrUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Link
              </a>
              <Button
                size="sm"
                variant="outline"
                disabled={!qrDataUrl}
                leftIcon={<Download className="h-3.5 w-3.5" />}
                onClick={() =>
                  downloadFile(
                    qrDataUrl,
                    `${restaurantSlug}-table-${qrTable.number}.png`,
                    true
                  )
                }
              >
                PNG
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!qrSvg}
                leftIcon={<Download className="h-3.5 w-3.5" />}
                onClick={() =>
                  downloadFile(
                    qrSvg,
                    `${restaurantSlug}-table-${qrTable.number}.svg`,
                    false
                  )
                }
              >
                SVG
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!qrDataUrl}
                leftIcon={<Printer className="h-3.5 w-3.5" />}
                onClick={handlePrintCard}
              >
                Print Card
              </Button>
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3">
                <span className="text-[11px] text-zinc-500">
                  Lost or compromised table sticker?
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2.5 text-[11px]"
                  isLoading={regenerating}
                  leftIcon={<RefreshCw className="h-3 w-3" />}
                  onClick={handleRegenerateQr}
                >
                  Regenerate QR
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
