"use client";

import React, { useState } from "react";
import Link from "next/link";
import { LocateFixed, Truck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { Field, FIELD, Loading, Problem, Section } from "@/features/complaints/parts";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { HoursField, METHODS } from "@/features/delivery/hub/HoursField";
import { DeliveryMap } from "@/features/delivery/map/DeliveryMap";
import { useHere } from "@/features/delivery/map/useHere";
import { NumberField } from "@/features/loyalty/BenefitFields";
import { Chips } from "@/features/loyalty/shared";
import type { DeliverySettingsData } from "@/lib/delivery/settings";
import { TOPICS } from "@/lib/realtime/topics";
import type { getSettings } from "@/services/delivery/config.service";
import type { MapConfig } from "@/services/delivery/maps.service";
import { Toggle } from "./parts";

type Data = Awaited<ReturnType<typeof getSettings>> & { map: MapConfig };
type Group = "pricing" | "assignment" | "money" | "gps" | "cod" | "confirm" | "schedule" | "customer";
const GRID = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";

export function DeliverySettingsPanel() {
  const { toast } = useToast();
  const { data, error, refresh } = useFetched<Data>("/api/delivery/config", TOPICS.deliverySetup);
  const [edits, setEdits] = useState<Data | null>(null);
  const [saving, setSaving] = useState(false);
  const here = useHere();
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const d = edits ?? data;
  const s = d.settings;
  const base = (change: Partial<Data>) => setEdits((now) => ({ ...(now ?? data), ...change }));
  const top = (change: Partial<DeliverySettingsData>) => setEdits((now) => { const from = now ?? data; return { ...from, settings: { ...from.settings, ...change } }; });
  const set = <K extends Group>(group: K, change: Partial<DeliverySettingsData[K]>) => top({ [group]: { ...s[group], ...change } } as Partial<DeliverySettingsData>);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try { await call("/api/delivery/config", "PUT", d); await refresh(); setEdits(null); toast({ variant: "success", title: "Settings saved" }); } catch (problem) { toast({ variant: "error", title: messageOf(problem) }); }
    setSaving(false);
  };
  const number = <K extends Group>(group: K, key: keyof DeliverySettingsData[K] & string, label: string, o: { hint?: string; optional?: boolean; step?: number | "any" } = {}) => (
    <NumberField key={key} label={label} hint={o.hint ?? (o.optional ? "Empty: no limit." : undefined)} step={o.step} required={!o.optional} value={s[group][key as keyof DeliverySettingsData[K]] as number | null} onChange={(n) => set(group, { [key]: o.optional ? n : n ?? 0 } as Partial<DeliverySettingsData[K]>)} />
  );
  const pick = (label: string, value: string, options: readonly (readonly [string, string])[], onChange: (value: string) => void, hint?: string) => (
    <Field label={label} hint={hint}>{(p) => <select {...p} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>}</Field>
  );
  return (
    <form onSubmit={(e) => void save(e)} className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Truck className="h-4.5 w-4.5" /></div><div className="min-w-0"><h3 className="text-sm font-bold text-zinc-900">Delivery</h3><p className="text-xs text-zinc-500">Zones, riders and cash are on the <Link href="/dashboard/delivery" className="font-semibold underline">Delivery page</Link>.</p></div></div>
        <Button type="submit" size="sm" isLoading={saving} disabled={!edits}>Save Changes</Button>
      </div>
      <Section title="General">
        <Toggle label="Delivery is on" hint="Off: customers cannot order for delivery." checked={d.isEnabled} onChange={(isEnabled) => base({ isEnabled })} />
        <HoursField label="Delivery hours" hint="Off: at any time." value={s.hours} onChange={(hours) => top({ hours })} />
        <div className={GRID}><NumberField label="Kitchen time (minutes)" hint="Used for the promised time." min={1} max={240} value={s.prepMinutes} onChange={(n) => top({ prepMinutes: n ?? 1 })} /><NumberField label="Usual total time (minutes)" hint="Used when the distance is not known." min={5} max={240} value={d.estimatedMinutes} onChange={(n) => base({ estimatedMinutes: n ?? 5 })} /><NumberField label="Longest distance (km)" hint="Empty: no limit." step="any" value={s.maxKm} onChange={(maxKm) => top({ maxKm })} /></div>
      </Section>
      <Section title="General fee">
        <p className="text-xs text-zinc-600">{d.zones ? "Your delivery zones have their own fees. This one counts only where no zone applies." : "This fee applies everywhere, until you add delivery zones."}</p>
        <div className={GRID}><NumberField label="Fee" step="any" required value={d.defaultFee} onChange={(n) => base({ defaultFee: n ?? 0 })} />{number("pricing", "includedKm", "Kilometres included", { step: "any" })}{number("pricing", "perKm", "Each further km", { step: "any" })}<NumberField label="Smallest order" step="any" value={d.minOrderAmount} onChange={(n) => base({ minOrderAmount: n ?? 0 })} /><NumberField label="Free from" hint="Empty: never free." step="any" value={d.freeDeliveryThreshold} onChange={(freeDeliveryThreshold) => base({ freeDeliveryThreshold })} />{number("pricing", "minFee", "Lowest fee", { optional: true, step: "any" })}{number("pricing", "maxFee", "Highest fee", { optional: true, step: "any" })}
          {pick("Round fees up to", String(s.pricing.roundTo), [["1", "1"], ["5", "5"], ["10", "10"], ["50", "50"]], (v) => set("pricing", { roundTo: Number(v) as 1 }))}{pick("Outside every zone", s.outsideZones, [["REFUSE", "Do not deliver"], ["STANDARD_FEE", "Deliver for the general fee"]], (v) => top({ outsideZones: v as "REFUSE" }))}</div>
      </Section>
      <Section title="Map">
        <p className="text-xs text-zinc-600">Click where riders pick up the food. Distances and routes start there.</p>
        <DeliveryMap config={d.map} label="Pickup location" className="h-72" pins={d.pickup ? [{ id: "pickup", at: d.pickup, kind: "restaurant", title: "Pickup location", onMove: (pickup) => base({ pickup }) }] : []} onPick={(pickup) => base({ pickup })} />
        <div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" variant="outline" className="h-10" isLoading={here.busy} leftIcon={<LocateFixed className="h-3.5 w-3.5" />} onClick={() => void here.find().then((pickup) => pickup && base({ pickup }))}>I am at the restaurant now</Button><p role="status" className="text-xs text-zinc-600">{here.problem ?? (d.pickup ? `${d.pickup.lat.toFixed(5)}, ${d.pickup.lng.toFixed(5)}` : "Not set yet.")}</p></div>
        <div className={GRID}>
          {pick("Distances", s.routing, d.services.routing ? [["ESTIMATE", "Estimated from a straight line"], ["ROAD", "Measured on the road"]] : [["ESTIMATE", "Estimated from a straight line"]], (v) => top({ routing: v as "ROAD" }), d.services.routing ? undefined : "Road distances need DELIVERY_ROUTING_URL on the server.")}
          <NumberField label="Roads are longer by" hint="1.3 means 30% longer than a straight line." step={0.05} min={1} max={3} value={s.roadFactor} onChange={(n) => top({ roadFactor: n ?? 1 })} /><NumberField label="Average speed (km/h)" min={5} max={120} value={s.speedKmh} onChange={(n) => top({ speedKmh: n ?? 25 })} />
        </div>
        <Toggle label="Customers can search for their address" hint={d.services.geocoding ? "Uses the address service set on the server." : "Needs DELIVERY_GEOCODING_URL on the server. Customers can still place a pin."} checked={s.addressSearch} onChange={(addressSearch) => d.services.geocoding || !addressSearch ? top({ addressSearch }) : toast({ variant: "error", title: "No address service is set up yet" })} />
        <Toggle label="Customers must place a pin" hint="Gives an exact distance for each order." checked={s.requirePin} onChange={(requirePin) => top({ requirePin })} />
      </Section>
      <Section title="Riders">
        <div className={GRID}>
          {pick("Choosing a rider", s.assignment.mode, [["MANUAL", "Staff choose"], ["SUGGESTED", "Suggest the best, staff confirm"], ["AUTO", "Ask the best rider automatically"]], (v) => set("assignment", { mode: v as "AUTO" }))}
          {pick("Ask riders", s.assignment.startAt, [["APPROVED", "When the order is approved"], ["PREPARING", "When cooking starts"], ["READY", "When the food is ready"]], (v) => set("assignment", { startAt: v as "READY" }))}
          {number("assignment", "maxActive", "Most orders per rider")}{number("assignment", "acceptSeconds", "Seconds to answer", { hint: "Then the next rider is asked." })}{number("assignment", "maxPickupKm", "Farthest rider (km)", { optional: true, step: "any" })}{number("gps", "everySeconds", "Seconds between positions")}{number("gps", "freshSeconds", "A position is live for (seconds)")}{number("gps", "keepDays", "Keep driven routes (days)", { hint: "0: deleted when the delivery ends." })}
        </div>
      </Section>
      <Section title="Payments and rider cash">
        <Chips label="Payment methods" options={METHODS} value={d.paymentOptions as string[]} onChange={(paymentOptions) => base({ paymentOptions: paymentOptions as Data["paymentOptions"] })} />
        <Toggle label="Cash on delivery" hint="The rider collects the money at the door." checked={s.cod.enabled} onChange={(enabled) => set("cod", { enabled })} />
        <div className={GRID}>{number("cod", "min", "Smallest cash order", { step: "any" })}{number("cod", "max", "Largest cash order", { optional: true, step: "any" })}{number("money", "cashLimit", "Most cash per rider", { optional: true, step: "any" })}
          {pick("Rider pay goes out", s.money.earningsPaidBy, [["SETTLEMENT", "When cash is settled"], ["PAYROLL", "With the salary"]], (v) => set("money", { earningsPaidBy: v as "PAYROLL" }), "Never both, so nobody is paid twice.")}</div>
        <div className="grid gap-3 sm:grid-cols-2"><Toggle label="A second person approves settlements" hint="Whoever prepared it cannot approve it." checked={s.money.approval} onChange={(approval) => set("money", { approval })} /><Toggle label="Riders may keep their pay from the cash" hint="They hand in the rest." checked={s.money.netAllowed} onChange={(netAllowed) => set("money", { netAllowed })} /><Toggle label="Pay riders for failed trips" hint="When it was not the rider's fault." checked={s.money.payFailedTrips} onChange={(payFailedTrips) => set("money", { payFailedTrips })} /></div>
      </Section>
      <Section title="Confirming the delivery">
        <Toggle label="Delivery code" hint="The customer sees 6 digits and tells the rider at the door." checked={s.confirm.code} onChange={(code) => set("confirm", { code })} />
        {s.confirm.code && <div className={GRID}>{number("confirm", "codeMinutes", "Valid for (minutes)")}{number("confirm", "maxTries", "Wrong tries allowed")}{number("confirm", "maxCodes", "New codes allowed")}</div>}
        <div className={GRID}>{pick("Proof", s.confirm.proof, [["NONE", "Not needed"], ["PHOTO", "Photo"], ["SIGNATURE", "Signature"]], (v) => set("confirm", { proof: v as "PHOTO" }))}{number("confirm", "proofDays", "Keep proof (days)")}</div>
        <Toggle label="Managers can confirm without code or proof" hint="A reason is required and kept." checked={s.confirm.managerOverride} onChange={(managerOverride) => set("confirm", { managerOverride })} />
      </Section>
      <Section title="Orders for later">
        <Toggle label="Customers can choose a time" hint="The kitchen gets the order when it is time to start." checked={s.schedule.enabled} onChange={(enabled) => set("schedule", { enabled })} />
        {s.schedule.enabled && <div className={GRID}>{number("schedule", "leadMinutes", "Earliest, from now (minutes)")}{number("schedule", "maxDays", "Days ahead")}{pick("Length of a slot", String(s.schedule.slotMinutes), [["15", "15 minutes"], ["30", "30 minutes"], ["60", "1 hour"], ["120", "2 hours"]], (v) => set("schedule", { slotMinutes: Number(v) as 15 }))}{number("schedule", "perSlot", "Most orders per slot")}</div>}
      </Section>
      <Section title="What customers see">
        <div className="grid gap-3 sm:grid-cols-2"><Toggle label="The rider on a live map" hint="Only while their own order is next." checked={s.gps.customerSees} onChange={(customerSees) => set("gps", { customerSees })} /><Toggle label="The rider's phone and chat" hint="Until the order is delivered." checked={s.customer.riderContact} onChange={(riderContact) => set("customer", { riderContact })} /><Toggle label="Ordering without signing in" hint="Off: customers confirm who they are first." checked={s.customer.guestCheckout} onChange={(guestCheckout) => set("customer", { guestCheckout })} /><Toggle label="Rating after the delivery" hint="Shown on the tracking page." checked={s.customer.feedback} onChange={(feedback) => set("customer", { feedback })} /><Toggle label="Emails about the delivery" hint="On the way and delivered, to customers who gave an email." checked={s.customer.emails} onChange={(emails) => set("customer", { emails })} /></div>
      </Section>
    </form>
  );
}
