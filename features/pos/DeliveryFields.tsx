"use client";

import React, { useState } from "react";
import { MapPin } from "lucide-react";
import { DeliveryMap } from "@/features/delivery/map/DeliveryMap";
import { cn } from "@/lib/utils";
import type { PosData } from "@/services/pos/catalog.service";
import type { Cart } from "./cart";
import { choice, field } from "./styles";

/** Where a phone order goes. The server works out the fee from the pin or the area. */
export function DeliveryFields({ cart, delivery, problem, onChange }: { cart: Cart; delivery: NonNullable<PosData["delivery"]>; problem: string; onChange: (patch: Partial<Cart>) => void }) {
  const [map, setMap] = useState(false);
  const change = cart.deliveryFeeChange;
  return (
    <div className="space-y-1.5">
      <input value={cart.deliveryArea ?? ""} onChange={(e) => onChange({ deliveryArea: e.target.value })} placeholder="Area" aria-label="Delivery area" list="pos-areas" maxLength={100} className={field} />
      <datalist id="pos-areas">{delivery.areas.map((a) => <option key={a} value={a} />)}</datalist>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-expanded={map} onClick={() => setMap(!map)} className={cn(choice(!!cart.deliveryPoint), "flex items-center gap-1")}><MapPin className="h-3.5 w-3.5" />{cart.deliveryPoint ? "Pin is set" : "Set pin"}</button>
        {cart.deliveryPoint && <button type="button" onClick={() => onChange({ deliveryPoint: null })} className={choice(false)}>Remove pin</button>}
        <button type="button" aria-pressed={!!change} onClick={() => onChange({ deliveryFeeChange: change ? null : { fee: 0, reason: "" } })} className={choice(!!change)}>Other fee</button>
      </div>
      {map && <DeliveryMap config={delivery.map} label="Delivery pin" className="h-48" fitKey={cart.deliveryPoint ? "pin" : "none"} onPick={(deliveryPoint) => onChange({ deliveryPoint })} pins={[...(delivery.pickup ? [{ id: "pickup", at: delivery.pickup, kind: "restaurant" as const, title: "Restaurant" }] : []), ...(cart.deliveryPoint ? [{ id: "home", at: cart.deliveryPoint, kind: "home" as const, title: "Customer", onMove: (deliveryPoint: { lat: number; lng: number }) => onChange({ deliveryPoint }) }] : [])]} />}
      {change && <div className="grid grid-cols-[6rem_1fr] gap-1.5"><input type="number" min={0} step="any" value={change.fee} onChange={(e) => onChange({ deliveryFeeChange: { ...change, fee: Number(e.target.value) } })} aria-label="Delivery fee" className={field} /><input value={change.reason} maxLength={200} onChange={(e) => onChange({ deliveryFeeChange: { ...change, reason: e.target.value } })} placeholder="Reason" aria-label="Reason for the fee" className={field} /></div>}
      {problem && <p role="alert" className="text-[11px] font-semibold text-rose-600">{problem}</p>}
    </div>
  );
}
