"use client";

import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { PosSettingsInput } from "@/lib/validations/pos";
import type { PosData } from "@/services/pos/catalog.service";
import { choice, field } from "./styles";

export function SettingsModal({ data, busy, onClose, onSave }: {
  data: PosData; busy: boolean; onClose: () => void; onSave: (settings: PosSettingsInput) => void;
}) {
  const [settings, setSettings] = useState(data.settings);
  const [code, setCode] = useState({ barcode: "", dishId: "" });
  const set = (patch: Partial<PosSettingsInput>) => setSettings({ ...settings, ...patch });
  const toggle = (key: "requireDrawer" | "showImages", label: string) => (
    <label className="flex items-center gap-2 font-semibold text-zinc-700">
      <input type="checkbox" checked={settings[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}
    </label>
  );

  return (
    <Modal open onClose={onClose} title="POS settings" description="Tax and service charge are set in Settings."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="secondary" disabled={!data.ready} isLoading={busy} onClick={() => onSave(settings)}>Save</Button>
        </>
      }>
      <div className="space-y-3 text-xs">
        {!data.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-800">Saving needs the database update in prisma/phase04.sql.</p>}
        <label className="block font-semibold text-zinc-600">
          Default order type
          <select value={settings.defaultOrderType} onChange={(e) => set({ defaultOrderType: e.target.value as PosSettingsInput["defaultOrderType"] })} className={`${field} mt-1`}>
            <option value="DINE_IN">Dine-in</option>
            <option value="TAKEAWAY">Takeaway</option>
            <option value="DELIVERY">Delivery</option>
          </select>
        </label>
        <label className="block font-semibold text-zinc-600">
          Largest discount without a manager (%)
          <input type="number" min={0} max={100} value={settings.maxDiscountPercent} onChange={(e) => set({ maxDiscountPercent: Math.min(100, Math.max(0, Number(e.target.value))) })} className={`${field} mt-1`} />
        </label>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-zinc-600">Receipt paper</span>
          {([58, 80] as const).map((width) => (
            <button key={width} type="button" onClick={() => set({ receiptWidth: width })} className={choice(settings.receiptWidth === width)}>{width}mm</button>
          ))}
        </div>
        {toggle("showImages", "Show dish pictures")}
        {toggle("requireDrawer", "Cash needs an open cash drawer")}

        <div className="space-y-1.5 border-t border-zinc-100 pt-3">
          <p className="font-bold text-zinc-900">Barcodes</p>
          {Object.entries(settings.barcodes).map(([barcode, dishId]) => (
            <div key={barcode} className="flex items-center justify-between gap-2">
              <span className="truncate"><span className="font-mono">{barcode}</span> → {data.dishes.find((d) => d.id === dishId)?.name ?? "removed dish"}</span>
              <button type="button" aria-label={`Remove barcode ${barcode}`} className="cursor-pointer text-rose-500"
                onClick={() => set({ barcodes: Object.fromEntries(Object.entries(settings.barcodes).filter(([key]) => key !== barcode)) })}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
            <input value={code.barcode} onChange={(e) => setCode({ ...code, barcode: e.target.value })} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Scan or type code" aria-label="Barcode" className={field} />
            <select value={code.dishId} onChange={(e) => setCode({ ...code, dishId: e.target.value })} aria-label="Dish for barcode" className={field}>
              <option value="">Choose dish</option>
              {data.dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <Button disabled={!code.barcode.trim() || !code.dishId}
              onClick={() => { set({ barcodes: { ...settings.barcodes, [code.barcode.trim()]: code.dishId } }); setCode({ barcode: "", dishId: "" }); }}>
              Add
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
