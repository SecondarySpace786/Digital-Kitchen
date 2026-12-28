"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { VISIT_FIELD } from "@/features/floor-map/TableVisits";
import { ALERT_LABELS, alertLevel, type AlertKind } from "@/lib/alert-thresholds";
import { formatCurrency } from "@/lib/utils";
import type { VisitOverview } from "@/services/visit.service";

const STAGES = {
  ACTIVE: { label: "Dining", color: "bg-amber-50 text-amber-800" },
  BILL_REQUESTED: { label: "Bill requested", color: "bg-violet-50 text-violet-800" },
  PARTIALLY_PAID: { label: "Partially paid", color: "bg-sky-50 text-sky-800" },
  PAID: { label: "Paid", color: "bg-emerald-50 text-emerald-800" },
} as const;

export function VisitRow({
  visit,
  overview,
  currency,
  now,
  send,
}: {
  visit: VisitOverview["visits"][number];
  overview: VisitOverview;
  currency: string;
  now: number;
  send: (body: object, done: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const tableId = visit.tables[0]?.id;
  const joined = new Set(visit.tables.map((table) => table.id));
  const others = overview.tables.filter((table) => !joined.has(table.id));
  const stage = STAGES[visit.stage];

  const alerts = (Object.keys(visit.waitingSince) as Array<keyof typeof visit.waitingSince>).flatMap((kind) => {
    const level = alertLevel(visit.waitingSince[kind], overview.settings.alertThresholds[kind as AlertKind], now);
    return level ? [{ kind: kind as AlertKind, ...level }] : [];
  });

  const act = (action: string, extra: object, done: string) => void send({ action, tableId, ...extra }, done);

  return (
    <div className="py-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-bold text-zinc-900">
            Table {visit.tables.map((table) => table.number).join(" + ")}
          </span>
          <span className={`ml-2 rounded-lg px-2 py-0.5 font-semibold ${stage.color}`}>{stage.label}</span>
          {visit.joinCode && (
            <span className="ml-2 rounded-lg bg-amber-50 px-2 py-0.5 font-mono font-bold text-amber-800">
              Code {visit.joinCode}
            </span>
          )}
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Seated <TimeAgo date={visit.openedAt} />
            {visit.guestCount ? ` · ${visit.guestCount} guests` : ""} · {visit.orders.length} {visit.orders.length === 1 ? "order" : "orders"} ·{" "}
            {formatCurrency(visit.total, currency)} · due{" "}
            {formatCurrency(Math.max(0, visit.total - visit.paid), currency)}
          </p>
          {alerts.map((alert) => (
            <p key={alert.kind} className={`font-semibold ${alert.critical ? "text-rose-600" : "text-amber-700"}`}>
              {ALERT_LABELS[alert.kind]} waiting {alert.waited} min
            </p>
          ))}
        </div>
        <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Hide" : "Manage"}
        </Button>
      </div>

      {open && (
        <div className="motion-enter mt-3 space-y-3 rounded-xl border border-zinc-100 bg-zinc-50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={1}
              className={`${VISIT_FIELD} w-24`}
              placeholder="Guests"
              aria-label="Guest count"
              defaultValue={visit.guestCount ?? ""}
              onBlur={(e) => e.target.value && act("details", { guestCount: Number(e.target.value) }, "Saved")}
            />
            <input
              className={`${VISIT_FIELD} min-w-40 flex-1`}
              placeholder="Seating notes"
              aria-label="Seating notes"
              defaultValue={visit.notes ?? ""}
              onBlur={(e) => e.target.value !== (visit.notes ?? "") && act("details", { notes: e.target.value }, "Saved")}
            />
            <select
              className={VISIT_FIELD}
              aria-label="Waiter"
              title="Managers and the owner can change the waiter"
              value={visit.waiterId ?? ""}
              onChange={(e) => act("waiter", { waiterId: e.target.value || null }, "Waiter updated")}
            >
              <option value="">No waiter</option>
              {overview.waiters.map((waiter) => (
                <option key={waiter.id} value={waiter.id}>
                  {waiter.name}
                </option>
              ))}
            </select>
          </div>

          <ul className="space-y-1">
            {visit.orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 text-zinc-700">
                <label className="flex items-center gap-2">
                  {visit.tables.length > 1 && (
                    <input
                      type="checkbox"
                      checked={moving.includes(order.id)}
                      onChange={(e) =>
                        setMoving((ids) => (e.target.checked ? [...ids, order.id] : ids.filter((id) => id !== order.id)))
                      }
                    />
                  )}
                  <span className="font-mono">{order.orderNumber}</span> {order.guestName}
                </label>
                {order.fromGuestPhone && (
                  <button
                    type="button"
                    className="ml-auto font-semibold text-rose-600 hover:underline"
                    onClick={() => act("removeGuest", { orderId: order.id }, "Guest removed from this table")}
                  >
                    Remove guest
                  </button>
                )}
                <span>
                  {order.status.toLowerCase().replaceAll("_", " ")} · {formatCurrency(order.total, currency)}
                </span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-2">
            {(["transfer", "merge"] as const).map((action) => (
              <select
                key={action}
                className={VISIT_FIELD}
                aria-label={action}
                value=""
                onChange={(e) =>
                  act(action, { targetTableId: e.target.value }, action === "transfer" ? "Guests moved" : "Tables merged")
                }
              >
                <option value="" disabled>
                  {action === "transfer" ? "Move to…" : "Merge with…"}
                </option>
                {others
                  .filter((table) => action === "merge" || !table.activeSessionId)
                  .map((table) => (
                    <option key={table.id} value={table.id}>
                      Table {table.number}
                    </option>
                  ))}
              </select>
            ))}
            {visit.tables.length > 1 && (
              <select
                className={VISIT_FIELD}
                aria-label="Split off a table"
                value=""
                onChange={(e) => void send({ action: "split", tableId: e.target.value, orderIds: moving }, "Table split")}
              >
                <option value="" disabled>
                  Split off (ticked orders go)…
                </option>
                {visit.tables.map((table) => (
                  <option key={table.id} value={table.id}>
                    Table {table.number}
                  </option>
                ))}
              </select>
            )}
            {visit.joinCode && (
              <Button size="sm" variant="outline" onClick={() => act("newCode", {}, "New code set")}>
                New code
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => act("close", {}, "Visit closed")}>
              Close
            </Button>
          </div>

          {visit.total > visit.paid && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${VISIT_FIELD} min-w-48 flex-1`}
                placeholder="Reason for closing unpaid (manager only)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={reason.trim().length < 5}
                onClick={() => act("forceClose", { reason }, "Visit closed, bill left open")}
              >
                Close unpaid
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
