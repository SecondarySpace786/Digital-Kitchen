"use client";

import React, { useCallback, useEffect, useState, useRef } from "react";
import { ChefHat, Printer, Repeat } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { methodLabel } from "@/lib/pos/receipt";
import { printThermalKot } from "@/lib/thermal-print";
import { orderStatusLabel, placeLabel } from "@/lib/order-place";
import { formatCurrency } from "@/lib/utils";
import type { LiveOrderRow } from "@/features/orders/LiveOrdersManager";
import type { PosData, PosHistory } from "@/services/pos/catalog.service";
import { field } from "./styles";

type Row = PosHistory["orders"][number];

const kitchenTicket = (order: Row, restaurant: string) =>
  printThermalKot(
    {
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      priority: "NORMAL",
      guestName: order.customer,
      notes: null,
      orderType: order.orderType,
      table: order.tableNumber ? { number: order.tableNumber, zone: "-" } : null,
      items: order.items.map((item) => ({
        nameSnapshot: item.options ? `${item.name} (${item.options})` : item.name,
        quantity: item.quantity,
        notes: item.notes,
        kitchenStation: item.station ? { code: item.station } : null,
      })),
    } as unknown as LiveOrderRow,
    restaurant,
  );

export function HistoryModal({ data, busy, onClose, onReceipt, onReorder, onRefund, onCancel }: {
  data: PosData; busy: boolean; onClose: () => void; onReceipt: (orderId: string) => void; onReorder: (order: Row) => void;
  onRefund: (paymentId: string, reason: string) => Promise<unknown>; onCancel: (orderId: string) => Promise<unknown>;
}) {
  const money = (value: number) => formatCurrency(value, data.restaurant.currency);
  const [search, setSearch] = useState({ q: "", filter: "all", today: true, page: 1 });
  const [history, setHistory] = useState<PosHistory | null>(null);
  const [refunding, setRefunding] = useState<{ id: string; reason: string } | null>(null);

  const asked = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    asked.current?.abort();
    const mine = (asked.current = new AbortController());
    const query = new URLSearchParams({ view: "history", q: search.q, filter: search.filter, page: String(search.page), today: search.today ? "1" : "0" });
    const res = await fetch(`/api/pos?${query}`, { cache: "no-store", signal: mine.signal });
    if (!res.ok) return;
    const found = await res.json();
    if (asked.current === mine) setHistory(found);
  }, [search]);
  useEffect(() => {
    const timer = setTimeout(() => void load().catch(() => {}), 250);
    return () => clearTimeout(timer);
  }, [load]);

  const find = (patch: Partial<typeof search>) => setSearch({ ...search, page: 1, ...patch });

  return (
    <Modal open size="xl" onClose={onClose} title="Orders and receipts"
      footer={
        history && (
          <>
            <span className="mr-auto text-xs text-zinc-500">Page {search.page} of {history.pages}</span>
            <Button size="sm" variant="outline" disabled={search.page <= 1} onClick={() => setSearch({ ...search, page: search.page - 1 })}>Previous</Button>
            <Button size="sm" variant="outline" disabled={search.page >= history.pages} onClick={() => setSearch({ ...search, page: search.page + 1 })}>Next</Button>
          </>
        )
      }>
      <div className="space-y-2 text-xs">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input value={search.q} onChange={(e) => find({ q: e.target.value })} placeholder="Order, receipt, guest or table" aria-label="Search orders" className={field} />
          <select value={search.filter} onChange={(e) => find({ filter: e.target.value })} aria-label="Status" className={field}>
            <option value="all">All orders</option>
            <option value="open">Open</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="refunded">Refunded</option>
          </select>
          <label className="flex items-center gap-2 font-semibold text-zinc-600">
            <input type="checkbox" checked={search.today} onChange={(e) => find({ today: e.target.checked })} /> Today only
          </label>
        </div>
        {!history && <p className="text-zinc-500">Loading…</p>}
        {history && !history.orders.length && <p className="text-zinc-500">No orders match.</p>}
        {history?.orders.map((order) => (
          <article key={order.id} className="rounded-xl border border-zinc-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-zinc-900">
                {order.orderNumber} · {placeLabel(order.orderType, order.tableNumber)} · {order.customer}
              </p>
              <span className="flex items-center gap-2">
                <Badge variant={order.status === "COMPLETED" ? "success" : order.status === "CANCELLED" ? "danger" : "neutral"}>{orderStatusLabel(order.status, order.orderType)}</Badge>
                {order.balance > 0 && <Badge variant="warning">{money(order.balance)} unpaid</Badge>}
                <span className="font-extrabold text-zinc-900">{money(order.total)}</span>
              </span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              {order.orderType.replace("_", " ")} · {new Date(order.createdAt).toLocaleString()} · {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
            </p>
            {order.payments.map((payment) => (
              <div key={payment.id} className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-600">
                <span>{methodLabel(payment.method)} {money(payment.amount)}{payment.status !== "SUCCEEDED" && ` (${payment.status.toLowerCase()})`}</span>
                {payment.status === "SUCCEEDED" && data.permissions.refund && (
                  refunding?.id === payment.id ? (
                    <span className="flex flex-1 gap-1">
                      <input autoFocus value={refunding.reason} onChange={(e) => setRefunding({ id: payment.id, reason: e.target.value })} placeholder="Reason for refund" aria-label="Refund reason" className={field} />
                      <Button size="sm" variant="danger" disabled={busy || refunding.reason.trim().length < 3}
                        onClick={() => void onRefund(payment.id, refunding.reason).then(() => { setRefunding(null); return load(); })}>
                        Refund {money(payment.amount)}
                      </Button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setRefunding({ id: payment.id, reason: "" })} className="font-semibold text-rose-600 underline cursor-pointer">Refund</button>
                  )
                )}
              </div>
            ))}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => onReceipt(order.id)} leftIcon={<Printer className="h-3 w-3" />}>Receipt</Button>
              <Button size="sm" variant="outline" onClick={() => kitchenTicket(order, data.restaurant.name)} leftIcon={<ChefHat className="h-3 w-3" />}>Kitchen ticket</Button>
              <Button size="sm" variant="outline" onClick={() => onReorder(order)} leftIcon={<Repeat className="h-3 w-3" />}>Reorder</Button>
              {data.permissions.cancel && !["COMPLETED", "CANCELLED"].includes(order.status) && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void onCancel(order.id).then(load)}>Cancel order</Button>
              )}
            </div>
          </article>
        ))}
      </div>
    </Modal>
  );
}
