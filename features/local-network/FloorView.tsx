"use client";

import React, { useState } from "react";
import { FloorPlanDesigner } from "@/components/domain/FloorPlanDesigner";
import { Badge } from "@/components/ui/Badge";
import { Section } from "@/features/roles/workspace";
import { normalizeTableShape, type FloorPlanTableItem, type FloorZoneBoundary } from "@/lib/floor-plan";
import { sumMoney } from "@/lib/finance/money";
import { balanceOf } from "@/lib/local-hub/rules";
import { formatCurrency } from "@/lib/utils";
import { useHub, useHubAction, useHubData } from "./hooks";
import { RequestCards, TABLE_BADGES, TableActions } from "./WaiterView";

/** The floor as every device on the Local Hub sees it, drawn with the layout that was saved online. */
export function FloorView() {
  const { link } = useHub();
  const { act } = useHubAction();
  const { value } = useHubData("setup", {});
  const [plan, setPlan] = useState(false);
  const { orders = [], tables = [], requests = [] } = link.board ?? {};
  const zones = value?.setup?.zonesLayout;
  const currency = value?.setup?.till.restaurant.currency ?? "PKR";
  const at = (id: string) => orders.filter((o) => o.tableId === id);
  const items = tables.map((t): FloorPlanTableItem => ({
    id: t.id, number: t.number, name: t.name, qrCodeToken: "", capacity: t.capacity, zone: t.zone, posX: t.posX, posY: t.posY, rotation: t.rotation, shape: normalizeTableShape(t.shape), isPlaced: t.isPlaced, status: t.status,
    assignedWaiterId: t.waiterId, assignedWaiter: t.waiterId ? { id: t.waiterId, name: t.waiterName ?? "", role: "WAITER" } : null, activeOrdersCount: at(t.id).length, openRequestsCount: requests.filter((r) => r.tableId === t.id).length, activeBill: sumMoney(at(t.id).map(balanceOf)),
  }));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">Floor · {tables.filter((t) => t.status === "OCCUPIED").length} of {tables.length} tables taken</h2>
        <div role="group" aria-label="How to show the floor" className="inline-flex rounded-xl border border-zinc-200 bg-white p-0.5">
          {[["Cards", false], ["Floor plan", true]].map(([label, on]) => <button key={String(label)} type="button" aria-pressed={plan === on} onClick={() => setPlan(on as boolean)} className={`h-8 cursor-pointer rounded-lg px-3 text-xs font-semibold ${plan === on ? "bg-zinc-900 text-white" : "text-zinc-600"}`}>{label}</button>)}
        </div>
      </div>
      {requests.length > 0 && <Section title="Guests calling" count={requests.length} empty="">{RequestCards()}</Section>}
      {plan ? (
        <FloorPlanDesigner tables={items} savedZones={Array.isArray(zones) ? (zones as FloorZoneBoundary[]) : null} canManage={false} currency={currency} defaultMode="live"
          onStatusChange={async (t, status) => { await act(t.id, "table.set", { op: crypto.randomUUID(), tableId: t.id, status, version: tables.find((x) => x.id === t.id)?.version }, `Table ${t.number} updated`); }} />
      ) : (
        <Section title="Tables" empty="No tables are assigned to you." layout="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-5">
          {tables.map((table) => {
            const open = at(table.id);
            const owed = sumMoney(open.map(balanceOf));
            return (
              <li key={table.id} className="flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-white p-4 text-xs shadow-xs">
                <div className="flex items-start justify-between gap-2"><h3 className="text-base font-bold text-zinc-900">Table {table.number}</h3><Badge variant={TABLE_BADGES[table.status]}>{table.status.toLowerCase().replaceAll("_", " ")}</Badge></div>
                <p className="text-zinc-500">{table.zone} · {table.guests ? `${table.guests} guests` : `${table.capacity} seats`}{table.waiterName && ` · ${table.waiterName}`}</p>
                {open.length > 0 && <p className="font-semibold text-zinc-800">{open.length} {open.length === 1 ? "order" : "orders"}{owed > 0 && ` · ${formatCurrency(owed, currency)} open`}</p>}
                {table.reservation && <p className="text-violet-700">Reserved {new Date(table.reservation.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {table.reservation.name} ({table.reservation.guests})</p>}
                <TableActions table={table} />
              </li>
            );
          })}
        </Section>
      )}
    </div>
  );
}
