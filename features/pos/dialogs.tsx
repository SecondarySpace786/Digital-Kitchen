"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { OptionError, priceDish } from "@/lib/pos/pricing";
import { cn, formatCurrency } from "@/lib/utils";
import { NO_REWARDS } from "@/lib/validations/pos";
import { orderStatusLabel, placeLabel } from "@/lib/order-place";
import type { LocalDraft } from "@/lib/offline/till";
import type { TillTable } from "./local-sale";
import type { PosData } from "@/services/pos/catalog.service";
import type { Dish } from "./Catalog";
import type { Cart, Customer, Line } from "./cart";
import { choice, field } from "./styles";

export function CustomizeModal({ dish, initial, currency, onClose, onSave }: {
  dish: Dish; initial?: Line; currency: string; onClose: () => void; onSave: (line: Line) => void;
}) {
  const [variantId, setVariantId] = useState(initial?.variantId ?? dish.variants[0]?.id ?? null);
  const [modifierIds, setModifierIds] = useState<string[]>(initial?.modifierIds ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);

  let price: number | null = null;
  let problem = "";
  try {
    price = priceDish(dish, variantId, modifierIds).unitPrice;
  } catch (error) {
    if (!(error instanceof OptionError)) throw error;
    problem = error.message;
  }
  const groups = [...new Set(dish.modifiers.map((m) => m.groupName))];

  const toggle = (id: string, groupName: string, limit: number) =>
    setModifierIds((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id);
      const inGroup = current.filter((x) => dish.modifiers.find((m) => m.id === x)?.groupName === groupName);
      // A single-choice group swaps instead of refusing.
      const kept = inGroup.length >= limit ? current.filter((x) => x !== inGroup[0]) : current;
      return [...kept, id];
    });

  return (
    <Modal
      open
      onClose={onClose}
      title={dish.name}
      description={`From ${formatCurrency(dish.basePrice, currency)}`}
      footer={
        <>
          {problem && <p className="mr-auto text-xs font-semibold text-rose-600">{problem}</p>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="secondary" disabled={price === null} onClick={() => onSave({ menuItemId: dish.id, variantId, modifierIds, notes: notes.trim() || null, quantity })}>
            {initial ? "Update" : "Add"}{price !== null && ` · ${formatCurrency(price * quantity, currency)}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {dish.variants.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 text-xs font-bold uppercase text-zinc-500">Size</legend>
            <div className="flex flex-wrap gap-2">
              {dish.variants.map((v) => (
                <button key={v.id} type="button" aria-pressed={variantId === v.id} onClick={() => setVariantId(v.id)} className={choice(variantId === v.id)}>
                  {v.name}{v.priceDelta !== 0 && ` (${v.priceDelta > 0 ? "+" : ""}${v.priceDelta})`}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {groups.map((groupName) => {
          const options = dish.modifiers.filter((m) => m.groupName === groupName);
          const limit = Math.max(...options.map((m) => m.maxSelect));
          return (
            <fieldset key={groupName}>
              <legend className="mb-1.5 text-xs font-bold uppercase text-zinc-500">
                {groupName} {options.some((m) => m.isRequired) ? "(required)" : `(up to ${limit})`}
              </legend>
              <div className="flex flex-wrap gap-2">
                {options.map((m) => (
                  <button key={m.id} type="button" aria-pressed={modifierIds.includes(m.id)} onClick={() => toggle(m.id, groupName, limit)} className={choice(modifierIds.includes(m.id))}>
                    {m.name}{m.priceDelta !== 0 && ` (+${m.priceDelta})`}
                  </button>
                ))}
              </div>
            </fieldset>
          );
        })}
        <div className="flex items-end gap-3">
          <label className="min-w-0 flex-1 text-xs font-semibold text-zinc-600">
            Kitchen note
            <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={250} placeholder="No onions, extra spicy…" className={`${field} mt-1`} />
          </label>
          <div className="inline-flex items-center rounded-xl border border-zinc-200">
            <button type="button" aria-label="Less" onClick={() => setQuantity(Math.max(1, quantity - 1))} className="h-10 w-10 cursor-pointer"><Minus className="mx-auto h-4 w-4" /></button>
            <span className="w-8 text-center text-sm font-bold">{quantity}</span>
            <button type="button" aria-label="More" onClick={() => setQuantity(Math.min(99, quantity + 1))} className="h-10 w-10 cursor-pointer"><Plus className="mx-auto h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

type TableRow = TillTable;

/** Known to this device alone, not even to the Local Hub. */
const isOnDevice = (order: { status: string }) => order.status === "WAITING_TO_SEND";

export function TablesModal({ data, selected, busy, local, onClose, onSelect, onSettle, onApprove, onCancel }: {
  data: Omit<PosData, "tables"> & { tables: TillTable[] }; /** Without a connection only cash can be taken and nothing approved or cancelled. */ local: boolean; selected?: string | null; busy: boolean; onClose: () => void; onSelect: (id: string) => void;
  onSettle: (table: TableRow) => void; onApprove: (orderId: string) => void; onCancel: (orderId: string) => void;
}) {
  const money = (value: number) => formatCurrency(value, data.restaurant.currency);
  const [focused, setFocused] = useState<string | null>(selected ?? null);
  const table = data.tables.find((t) => t.id === focused);

  return (
    <Modal open size="xl" onClose={onClose} title="Tables" description="Pick a table, or settle its bill">
      <div className="grid gap-4 md:grid-cols-[1fr_18rem]">
        <div className="grid grid-cols-2 content-start gap-2 sm:grid-cols-4">
          {data.tables.map((t) => {
            const owed = t.orders.reduce((sum, o) => sum + o.balance, 0);
            return (
              <button key={t.id} type="button" onClick={() => setFocused(t.id)} aria-pressed={focused === t.id}
                className={cn("motion-button rounded-2xl border p-3 text-left text-xs cursor-pointer",
                  focused === t.id ? "border-amber-600 bg-white ring-2 ring-amber-500/50" : "border-zinc-200 bg-white")}>
                <span className="block font-extrabold text-zinc-900">{t.number}</span>
                <span className="block text-[10px] text-zinc-500">{t.zone} · {t.capacity} seats</span>
                <Badge variant={t.status === "AVAILABLE" ? "success" : t.status === "OCCUPIED" ? "warning" : "neutral"} className="mt-1 text-[9px]">
                  {t.status.replaceAll("_", " ")}
                </Badge>
                {owed > 0 && <span className="mt-1 block font-bold text-amber-700">{money(owed)}</span>}
              </button>
            );
          })}
          {!data.tables.length && <p className="col-span-full text-xs text-zinc-500">No tables are assigned to you.</p>}
        </div>
        <div className="space-y-2.5 rounded-2xl border border-zinc-200 p-3 text-xs">
          {!table ? (
            <p className="text-zinc-500">Select a table to see its orders.</p>
          ) : (
            <>
              <p className="font-bold text-zinc-900">Table {table.number}{table.waiter && ` · ${table.waiter}`}</p>
              {table.openedAt && <p className="text-zinc-500">Seated since {new Date(table.openedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{table.guests ? ` · ${table.guests} guests` : ""}</p>}
              {table.orders.map((order) => (
                <div key={order.id} className="rounded-xl bg-zinc-50 p-2">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-zinc-800">{order.orderNumber}{order.fromGuest && " (QR)"}{order.localId && (isOnDevice(order) ? " (not sent)" : " (not online yet)")}</span>
                    <span className="font-bold">{money(order.balance)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <span className="text-[10px] text-zinc-500">{orderStatusLabel(order.status)}{order.awaitingReview && " · payment to review"}</span>
                    <span className="flex gap-1">
                      {order.status === "PENDING_APPROVAL" && data.permissions.approve && <Button size="sm" variant="secondary" disabled={busy || local} title={local ? "Needs a connection" : undefined} onClick={() => onApprove(order.id)}>Approve</Button>}
                      {data.permissions.cancel && !isOnDevice(order) && <Button size="sm" variant="outline" disabled={busy || local} title={local ? "Needs a connection" : undefined} aria-label={`Cancel ${order.orderNumber}`} onClick={() => onCancel(order.id)}><Trash2 className="h-3 w-3 text-rose-500" /></Button>}
                    </span>
                  </div>
                </div>
              ))}
              {!table.orders.length && <p className="text-zinc-500">No open orders.</p>}
              <Button className="w-full" onClick={() => onSelect(table.id)}>Order for this table</Button>
              {table.orders.some((o) => o.status === "PENDING_APPROVAL") && (
                <p className="font-semibold text-amber-700">Approve every order before settling. The kitchen has not received it yet.</p>
              )}
              <Button variant="secondary" className="w-full" disabled={!data.permissions.pay || !table.orders.some((o) => o.balance > 0) || table.orders.some((o) => o.status === "PENDING_APPROVAL")} onClick={() => onSettle(table)}>
                Settle {money(table.orders.reduce((sum, o) => sum + o.balance, 0))}
              </Button>
              <Link href="/dashboard/floor-map" className="block text-center font-semibold text-amber-700 hover:underline">
                Transfer, merge or split on the Floor Map
              </Link>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function CustomerModal({ data, cart, local, onClose, onChange, onCreate }: {
  data: PosData; cart: Cart; local: boolean; onClose: () => void; onChange: (patch: Partial<Cart>) => void;
  onCreate: (input: { name: string; phone: string }) => Promise<Customer | null>;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [adding, setAdding] = useState({ name: "", phone: "" });

  useEffect(() => {
    if (local) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/pos?view=customers&q=${encodeURIComponent(query)}`, { signal: controller.signal, cache: "no-store" })
        .then((res) => (res.ok ? res.json() : []))
        .then(setResults)
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, local]);

  const choose = (customer: Customer | null) => {
    onChange({ customer, guestName: customer?.name ?? "", guestEmail: customer?.email ?? "", ...NO_REWARDS, couponCode: cart.couponCode,
      ...(customer?.phone && !cart.deliveryPhone ? { deliveryPhone: customer.phone } : {}) });
    onClose();
  };
  const selected = cart.customer;

  return (
    <Modal open onClose={onClose} title="Customer" description="Optional. Walk-in sales need no details."
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}>
      <div className="space-y-3 text-xs">
        {selected ? (
          <div className="rounded-xl border border-amber-500 bg-white p-3">
            <p className="font-bold text-zinc-900">{selected.name} · {selected.loyaltyPoints} points</p>
            {data.permissions.loyalty && !data.loyalty.offers && (
              <label className="mt-2 flex items-center gap-2 font-semibold text-zinc-700">
                <input type="checkbox" checked={cart.redeemReward} disabled={selected.loyaltyPoints < data.loyalty.threshold} onChange={(e) => onChange({ redeemReward: e.target.checked })} />
                Redeem {data.loyalty.threshold} points for {data.loyalty.percent}% off
              </label>
            )}
            <button type="button" onClick={() => choose(null)} className="mt-2 font-semibold text-amber-800 underline cursor-pointer">Remove customer</button>
          </div>
        ) : (
          <label className="block font-semibold text-zinc-600">
            Guest name
            <input value={cart.guestName} onChange={(e) => onChange({ guestName: e.target.value })} placeholder="For the ticket" className={`${field} mt-1`} />
          </label>
        )}
        {local && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-800">Finding or adding a customer needs a connection. A guest name works without one.</p>}
        {data.permissions.customers && !local && (
          <>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={data.loyalty.offers ? "Search, or scan a member card" : "Search by name, phone or email"} aria-label="Search customers" className={field} />
            <ul className="max-h-48 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">
              {results.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => choose(c)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer hover:bg-amber-50">
                    <span className="min-w-0 truncate"><span className="font-bold text-zinc-900">{c.name || "Guest"}</span> <span className="text-zinc-500">{c.phone || c.email}</span></span>
                    <Badge variant="warning">{c.loyaltyPoints} pts</Badge>
                  </button>
                </li>
              ))}
              {!results.length && <li className="px-3 py-2 text-zinc-500">No customers found.</li>}
            </ul>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
              <input value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} placeholder="New name" aria-label="New customer name" className={field} />
              <input value={adding.phone} onChange={(e) => setAdding({ ...adding, phone: e.target.value })} placeholder="Phone" aria-label="New customer phone" className={field} />
              <Button disabled={adding.name.trim().length < 2 || adding.phone.trim().length < 5} onClick={() => void onCreate(adding).then((c) => c && choose(c))}>Add</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

export function DiscountModal({ currency, discount, maxPercent, onClose, onApply }: {
  currency: string; discount: Cart["discount"]; maxPercent: number; onClose: () => void; onApply: (discount: Cart["discount"]) => void;
}) {
  const [type, setType] = useState<"PERCENT" | "FIXED">(discount?.type ?? "PERCENT");
  const [value, setValue] = useState(discount?.value ? String(discount.value) : "");
  const [reason, setReason] = useState(discount?.reason ?? "");
  const valid = Number(value) > 0 && reason.trim().length >= 3;

  return (
    <Modal open size="sm" onClose={onClose} title="Discount" description={maxPercent < 100 ? `Above ${maxPercent}% needs a manager` : undefined}
      footer={
        <>
          {discount && <Button variant="outline" className="mr-auto" onClick={() => { onApply(null); onClose(); }}>Remove</Button>}
          <Button variant="secondary" disabled={!valid} onClick={() => { onApply({ type, value: Number(value), reason: reason.trim() }); onClose(); }}>Apply</Button>
        </>
      }>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => setType("PERCENT")} className={choice(type === "PERCENT")}>% off</button>
          <button type="button" onClick={() => setType("FIXED")} className={choice(type === "FIXED")}>{currency} off</button>
        </div>
        <input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} placeholder={type === "PERCENT" ? "10" : "300"} aria-label="Discount value" className={field} />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" aria-label="Discount reason" className={field} />
      </div>
    </Modal>
  );
}

export function HoldsModal({ data, drafts, onClose, onResume, onDiscard, onResumeDraft, onDiscardDraft }: {
  data: PosData; drafts: LocalDraft[]; onResumeDraft: (draft: LocalDraft) => void; onDiscardDraft: (id: string) => void; onClose: () => void; onResume: (hold: PosData["holds"][number]) => void; onDiscard: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const holds = data.holds.filter((h) => `${h.reference} ${h.by} ${h.draft.guestName}`.toLowerCase().includes(query.toLowerCase()));
  const tableNumber = (id?: string | null) => data.tables.find((t) => t.id === id)?.number;

  return (
    <Modal open onClose={onClose} title={`Held orders (${data.holds.length + drafts.length})`}>
      <div className="space-y-2 text-xs">
        {!data.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-800">Holding orders needs a database update (pnpm db:deploy).</p>}
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search reference, guest or staff" aria-label="Search held orders" className={field} />
        {drafts.filter((d) => d.reference.toLowerCase().includes(query.toLowerCase())).map((draft) => (
          <div key={draft.id} className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
            <div className="min-w-0">
              <p className="truncate font-bold text-zinc-900">{draft.reference}</p>
              <p className="text-[11px] text-zinc-500">Only on this device · {placeLabel(draft.draft.orderType, tableNumber(draft.draft.tableId))} · {draft.draft.items.length} lines · {formatCurrency(draft.total, data.restaurant.currency)}</p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => onResumeDraft(draft)}>Resume</Button>
              <Button size="sm" variant="outline" aria-label={`Remove ${draft.reference}`} onClick={() => onDiscardDraft(draft.id)}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></Button>
            </div>
          </div>
        ))}
        {holds.map((hold) => (
          <div key={hold.id} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 p-3">
            <div className="min-w-0">
              <p className="truncate font-bold text-zinc-900">{hold.reference}</p>
              <p className="text-[11px] text-zinc-500">
                {placeLabel(hold.draft.orderType, tableNumber(hold.draft.tableId))} · {hold.draft.items.length} lines ·{" "}
                {formatCurrency(hold.total, data.restaurant.currency)} · {hold.by} · {new Date(hold.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => onResume(hold)}>Resume</Button>
              <Button size="sm" variant="outline" aria-label={`Remove ${hold.reference}`} onClick={() => onDiscard(hold.id)}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></Button>
            </div>
          </div>
        ))}
        {!holds.length && !drafts.length && <p className="text-zinc-500">No held orders.</p>}
      </div>
    </Modal>
  );
}
