"use client";

import React from "react";
import { ChefHat, CreditCard, Gift, Minus, PauseCircle, Percent, Plus, ShoppingBag, Trash2, User, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { lineTotal, type PosTotals } from "@/lib/pos/totals";
import { CustomerCare } from "@/features/complaints/Attention";
import { NEEDS_CUSTOMER } from "@/lib/loyalty/benefits";
import { cn, formatCurrency } from "@/lib/utils";
import type { PosData } from "@/services/pos/catalog.service";
import type { PosQuote } from "@/services/pos/rewards.service";
import type { Cart, DescribedLine } from "./cart";
import { choice, field } from "./styles";
import { DeliveryFields } from "./DeliveryFields";

interface CartPanelProps {
  data: PosData;
  cart: Cart;
  lines: DescribedLine[];
  totals: PosTotals;
  offers: { quote: PosQuote | null; error: string; waiting: boolean; retry: () => void };
  busy: boolean;
  className?: string;
  onChange: (patch: Partial<Cart>) => void;
  onQuantity: (key: string, change: number) => void;
  onEdit: (line: DescribedLine) => void;
  onOpen: (dialog: "tables" | "customer" | "discount" | "rewards") => void;
  onHold: () => void;
  onSend: () => void;
  onCheckout: () => void;
  onClear: () => void;
}

const ORDER_TYPES = [["DINE_IN", "Dine-in"], ["TAKEAWAY", "Takeaway"], ["DELIVERY", "Delivery"]] as const;

export function CartPanel({ data, cart, lines, totals, offers, busy, className, onChange, onQuantity, onEdit, onOpen, onHold, onSend, onCheckout, onClear }: CartPanelProps) {
  const money = (value: number) => formatCurrency(value, data.restaurant.currency);
  const table = data.tables.find((t) => t.id === cart.tableId);
  const due = table?.orders.reduce((sum, o) => sum + o.balance, 0) ?? 0;
  const problems = offers.waiting ? [] : offers.quote?.problems ?? [];
  const blocked = busy || !lines.length || lines.some((l) => l.problem) || offers.waiting || !!offers.error || problems.length > 0;
  const chosen = cart.voucherIds.length + (cart.couponCode ? 1 : 0) + (cart.points ? 1 : 0);
  const rows: [string, number, string?][] = [
    [`Subtotal (${totals.itemCount} ${totals.itemCount === 1 ? "item" : "items"})`, totals.subtotal],
    ...(offers.quote ? offers.quote.benefits.filter((b) => b.amount > 0).map((b): [string, number, string] => [b.label, -b.amount, "text-emerald-700"]) : [["Loyalty reward", -totals.loyaltyDiscount, "text-emerald-700"] as [string, number, string]]),
    ["Discount", -totals.manualDiscount, "text-emerald-700"],
    [`${data.restaurant.taxLabel} (${data.restaurant.taxRate}%)`, totals.tax],
    ["Service charge", totals.serviceCharge],
    ["Delivery", totals.deliveryFee],
  ];

  return (
    <aside className={cn("flex min-h-0 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white", className)} aria-label="Current order">
      <div className="space-y-2 border-b border-zinc-100 p-3">
        <div className="grid grid-cols-3 gap-1">
          {ORDER_TYPES.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={cart.orderType === id} onClick={() => onChange({ orderType: id })} className={choice(cart.orderType === id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          {cart.orderType === "DINE_IN" && (
            <button type="button" onClick={() => onOpen("tables")} className={cn(choice(Boolean(table)), "flex flex-1 items-center gap-1.5")}>
              <UtensilsCrossed className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{table ? `Table ${table.number}` : "Select table"}</span>
            </button>
          )}
          <button type="button" onClick={() => onOpen("customer")} className={cn(choice(Boolean(cart.customer)), "flex min-w-0 flex-1 items-center gap-1.5")}>
            <User className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{cart.customer?.name ?? (cart.guestName || "Walk-in guest")}</span>
          </button>
        </div>
        {cart.customer && <CustomerCare key={cart.customer.id} customerId={cart.customer.id} />}
        {table && due > 0 && <p className="text-[11px] font-semibold text-amber-700">This table already owes {money(due)}. New items are added to it.</p>}
        {cart.orderType === "DELIVERY" && (
          <div className="grid grid-cols-2 gap-1.5">
            <input value={cart.deliveryPhone} onChange={(e) => onChange({ deliveryPhone: e.target.value })} placeholder="Phone" aria-label="Delivery phone" className={field} />
            <input value={cart.deliveryAddress} onChange={(e) => onChange({ deliveryAddress: e.target.value })} placeholder="Address" aria-label="Delivery address" className={field} />
          </div>
        )}
        {cart.orderType === "DELIVERY" && data.delivery && <DeliveryFields cart={cart} delivery={data.delivery} problem={offers.waiting ? "" : offers.quote?.deliveryProblem ?? ""} onChange={onChange} />}
      </div>

      <ul className="min-h-24 flex-1 space-y-2 overflow-y-auto p-3">
        {!lines.length && (
          <li className="flex h-full flex-col items-center justify-center gap-1 py-6 text-center text-xs text-zinc-400">
            <ShoppingBag className="h-8 w-8 opacity-40" />
            Tap a dish to start an order.
          </li>
        )}
        {lines.map((line) => (
          <li key={line.key} className={cn("motion-overlay rounded-xl border p-2.5 text-xs", line.problem ? "border-rose-500 bg-zinc-50" : "border-zinc-100 bg-zinc-50")}>
            <div className="flex items-start justify-between gap-2">
              <button type="button" onClick={() => onEdit(line)} className="min-w-0 text-left cursor-pointer" aria-label={`Edit ${line.name}`}>
                <span className="block font-bold break-words text-zinc-900">{line.name}</span>
                {line.options && <span className="block text-[10px] break-words text-zinc-500">{line.options}</span>}
                {line.notes && <span className="block text-[10px] italic break-words text-amber-700">{line.notes}</span>}
                {line.problem && <span className="block text-[10px] font-semibold text-rose-600">{line.problem}</span>}
              </button>
              <span className="shrink-0 font-extrabold text-zinc-900">{money(lineTotal(line.unitPrice, line.quantity))}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between">
              <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-white">
                <button type="button" onClick={() => onQuantity(line.key, -1)} aria-label={`One less ${line.name}`} className="inline-flex h-8 w-9 items-center justify-center cursor-pointer">
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span key={line.quantity} className="motion-overlay w-7 text-center font-bold">{line.quantity}</span>
                <button type="button" onClick={() => onQuantity(line.key, 1)} aria-label={`One more ${line.name}`} className="inline-flex h-8 w-9 items-center justify-center cursor-pointer">
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <button type="button" onClick={() => onQuantity(line.key, -line.quantity)} aria-label={`Remove ${line.name}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </li>
        ))}
        {lines.length > 0 && offers.quote?.freeDishes.map((dish) => (
          <li key={dish.name} className="flex justify-between gap-2 rounded-xl border border-dashed border-emerald-300 p-2.5 text-xs text-emerald-700">
            <span className="min-w-0 font-bold break-words">{dish.quantity}x {dish.name}</span><span className="shrink-0 font-semibold">Free, added</span>
          </li>
        ))}
        {lines.length > 0 && (
          <li>
            <input value={cart.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder="Order note for the kitchen" aria-label="Order note" className={field} />
          </li>
        )}
      </ul>

      <div className="space-y-2 border-t border-zinc-200 p-3">
        {(offers.error || problems.length > 0) && (
          <div role="alert" className="space-y-1 text-[11px] font-semibold text-rose-600">
            {offers.error && <p>{offers.error} <button type="button" onClick={offers.retry} className="underline cursor-pointer">Try again</button></p>}
            {problems.map((p) => (
              <p key={`${p.kind}${p.refId}`}>{p.message === NEEDS_CUSTOMER ? "Choose the customer first to use this coupon." : p.message} <button type="button" className="underline cursor-pointer" onClick={() => onChange(
                p.kind === "COUPON" ? { couponCode: "" } : p.kind === "POINTS" ? { points: 0 } : { voucherIds: cart.voucherIds.filter((v) => v !== p.refId) })}>Remove</button></p>
            ))}
          </div>
        )}
        <dl aria-busy={offers.waiting} className="space-y-0.5 text-[11px] text-zinc-500">
          {rows.map(([label, value, tone]) =>
            value !== 0 || label.startsWith("Subtotal") ? (
              <div key={label} className={cn("flex justify-between gap-2", tone)}>
                <dt>{label}</dt>
                <dd>{money(value)}</dd>
              </div>
            ) : null,
          )}
          <div className="flex justify-between gap-2 border-t border-zinc-100 pt-1 text-sm font-extrabold text-zinc-900">
            <dt>Total</dt>
            <dd key={totals.total} className="motion-overlay text-amber-700">{money(totals.total)}</dd>
          </div>
        </dl>
        {data.loyalty.offers && (
          <button type="button" onClick={() => onOpen("rewards")} className={cn(choice(chosen > 0), "flex w-full items-center justify-center gap-1.5")}>
            <Gift className="h-3.5 w-3.5" />{chosen ? `Coupons and rewards (${chosen})` : "Coupon or reward"}
          </button>
        )}
        <div className="grid grid-cols-4 gap-1.5">
          <Button size="sm" variant="outline" disabled={!lines.length || !data.permissions.discount} onClick={() => onOpen("discount")} leftIcon={<Percent className="h-3 w-3" />}>Disc.</Button>
          <Button size="sm" variant="outline" disabled={blocked || !data.permissions.create} onClick={onHold} leftIcon={<PauseCircle className="h-3 w-3" />}>Hold</Button>
          <Button size="sm" variant="outline" disabled={!lines.length && !cart.holdId} onClick={onClear}>Clear</Button>
          <Button size="sm" variant="primary" disabled={blocked || !data.permissions.create} onClick={onSend} leftIcon={<ChefHat className="h-3 w-3" />}>Send</Button>
        </div>
        <Button size="lg" variant="secondary" className="w-full" disabled={blocked || !data.permissions.pay} isLoading={busy} onClick={onCheckout} leftIcon={<CreditCard className="h-4 w-4" />}>
          Checkout · {money(totals.total)}
        </Button>
      </div>
    </aside>
  );
}
