"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ChefHat, Edit3, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";

export interface KitchenStationRow {
  id: string;
  name: string;
  code: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  _count: {
    menuItems: number;
    staff: number;
  };
}

const COLOR_PRESETS = [
  "#f97316",
  "#ef4444",
  "#0ea5e9",
  "#10b981",
  "#8b5cf6",
  "#eab308",
];

export function KitchenStationsManager({
  initialStations,
  canManage,
}: {
  initialStations: KitchenStationRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [stations, setStations] = useState(initialStations);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<KitchenStationRow | null>(
    null
  );

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [color, setColor] = useState("#f97316");
  const [sortOrder, setSortOrder] = useState("1");
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function openCreateModal() {
    setEditingStation(null);
    setName("");
    setCode("");
    setColor("#f97316");
    setSortOrder(String(stations.length + 1));
    setIsActive(true);
    setModalOpen(true);
  }

  function openEditModal(station: KitchenStationRow) {
    setEditingStation(station);
    setName(station.name);
    setCode(station.code);
    setColor(station.color);
    setSortOrder(String(station.sortOrder));
    setIsActive(station.isActive);
    setModalOpen(true);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      const endpoint = editingStation
        ? `/api/kitchen-stations/${editingStation.id}`
        : "/api/kitchen-stations";
      const method = editingStation ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code: code.toUpperCase(),
          color,
          sortOrder: Number(sortOrder) || 0,
          isActive,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Save failed",
          description: body?.error?.message ?? "Please check station fields.",
        });
        return;
      }

      const saved = body.station as KitchenStationRow;
      setStations((prev) =>
        editingStation
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [...prev, saved]
      );
      setModalOpen(false);
      toast({
        variant: "success",
        title: editingStation ? "Station updated" : "Station created",
        description: `${saved.name} (${saved.code}) is ready for dish routing.`,
      });
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to save kitchen station.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(station: KitchenStationRow) {
    setDeletingId(station.id);
    try {
      const res = await fetch(`/api/kitchen-stations/${station.id}`, {
        method: "DELETE",
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Delete failed",
          description: body?.error?.message ?? "Could not delete station.",
        });
        return;
      }

      setStations((prev) => prev.filter((s) => s.id !== station.id));
      toast({
        variant: "info",
        title: "Station deleted",
        description: `${station.name} removed.`,
      });
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to delete station.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">Kitchen Stations</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Route dishes to specialized prep stations (Grill, Bar, Pastry, Cold
            Kitchen) for live order preparation.
          </p>
        </div>
        {canManage && (
          <Button
            variant="secondary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateModal}
          >
            Add Station
          </Button>
        )}
      </div>

      {stations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <ChefHat className="mx-auto h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-900">
            No kitchen stations configured
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Add stations so menu items route to the right kitchen display.
          </p>
          {canManage && (
            <Button
              className="mt-4"
              variant="secondary"
              size="sm"
              onClick={openCreateModal}
            >
              Create First Station
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stations.map((station) => (
            <div
              key={station.id}
              className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                    style={{ backgroundColor: station.color }}
                  >
                    <ChefHat className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900">
                      {station.name}
                    </h3>
                    <p className="font-mono text-xs text-zinc-500">
                      {station.code} · Order #{station.sortOrder}
                    </p>
                  </div>
                </div>
                <Badge variant={station.isActive ? "success" : "neutral"}>
                  {station.isActive ? "Active" : "Paused"}
                </Badge>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-500">
                <span>
                  {station._count.menuItems} dishes · {station._count.staff} staff
                </span>
                {canManage && (
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEditModal(station)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      isLoading={deletingId === station.id}
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      onClick={() => handleDelete(station)}
                      aria-label={`Delete ${station.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingStation ? "Edit Kitchen Station" : "New Kitchen Station"}
        description="Configure station routing code and display badge color."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Station Name"
            placeholder="Pastry & Desserts"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Station Code"
              placeholder="PASTRY"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              hint="2-16 uppercase letters/digits"
              required
            />
            <Input
              label="Sort Order"
              type="number"
              min="0"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Badge Color
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  className={`h-8 w-8 rounded-lg border-2 cursor-pointer transition-transform ${
                    color === preset
                      ? "border-zinc-900 scale-110"
                      : "border-transparent"
                  }`}
                  style={{ backgroundColor: preset }}
                  aria-label={`Select color ${preset}`}
                />
              ))}
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-8 w-24 rounded-lg border border-zinc-200 px-2 font-mono text-xs"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300"
            />
            Station is active and accepting orders
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={isSubmitting}>
              {editingStation ? "Save Station" : "Create Station"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
