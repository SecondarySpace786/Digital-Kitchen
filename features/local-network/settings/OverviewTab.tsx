"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useConnection } from "@/features/sync/hooks";
import { REACH } from "@/features/sync/ConnectionBadge";
import { placeLabel } from "@/lib/order-place";
import type { OutagePolicy } from "@/services/local-hub/outage.service";
import { PairThisDevice } from "../PairThisDevice";
import type { Network } from "./data";
import { Card, Facts, Field, SELECT, when, type Fact } from "./parts";

const POLICIES: Record<OutagePolicy, [string, string]> = {
  CONTINUE: ["Keep accepting orders", "Orders wait online and appear when the restaurant is reachable again."],
  CONFIRM: ["Accept, and say that confirmation is late", "Customers see that the restaurant still has to confirm their order."],
  PAUSE: ["Pause online orders", "Customers are asked to try again or call. Their cart is kept."],
};

export function OverviewTab({ network }: { network: Network }) {
  const { overview, status, live, hub } = network;
  const { reach } = useConnection();
  const { hub: known, devices, counts } = overview;
  const online = known?.online ?? false;
  const health = known?.health;
  const facts: Fact[] = [
    ["Cloud connection", REACH[reach].label, reach === "ONLINE" ? "good" : "warn"],
    ["Local Hub", !known ? "Not set up" : live ? "Connected to this device" : online ? "Online" : "Not heard from", live || online ? "good" : "warn"],
    ["Connected devices", status ? `${status.devices.online} of ${status.devices.total}` : health ? `${health.devicesOnline} of ${devices.length}` : "0"],
    ["Active kitchen screens", String(status?.devices.kitchen ?? health?.kitchensOnline ?? 0)],
    ["Waiting for the cloud", String(status?.cloud.pending ?? health?.pending ?? 0)],
    ["Need a decision", String(counts.REVIEW ?? 0), counts.REVIEW ? "bad" : undefined],
    ["Last synchronized", when(status?.cloud.lastSyncAt ?? known?.lastSeenAt)],
    ["Local database", !known || !(status || health) ? "Unknown" : (status?.database.ok ?? health!.databaseOk) ? "Healthy" : "Needs attention", (status?.database.ok ?? health?.databaseOk) === false ? "bad" : undefined],
    ["Hub response time", hub.link.responseMs === null ? "Only on connected devices" : `${Math.round(hub.link.responseMs)} ms`],
  ];
  return (
    <div className="space-y-4">
      <Card title="Right now" note={known ? `${known.name}, connected by ${known.pairedBy ?? "a manager"} ${when(known.pairedAt)}` : "Without a Local Hub, each till keeps selling for cash on its own when the internet goes away."}><Facts facts={facts} /></Card>
      {known && !live && <Card title="Use the Local Hub on this device" note="Connected managers see live data here and can change devices and printers."><PairThisDevice hubOnline={online} /></Card>}
      {overview.delayed.length > 0 && (
        <Card title="Online orders that waited during an outage" note="Nobody in the restaurant could see them when they arrived. Call the customer if it is late.">
          <ul className="divide-y divide-zinc-100">{overview.delayed.map((o) => <li key={o.id} className="flex flex-wrap justify-between gap-2 py-2"><span><strong className="font-mono">{o.orderNumber}</strong> · {placeLabel(o.orderType, o.tableNumber)}{o.guestName && ` · ${o.guestName}`}</span><span className="text-zinc-500">Placed {when(o.createdAt)}</span></li>)}</ul>
        </Card>
      )}
      <OutageForm key={`${overview.settings.outagePolicy}${overview.settings.outageMinutes}`} network={network} />
    </div>
  );
}

function OutageForm({ network: { overview, change, busy } }: { network: Network }) {
  const [form, setForm] = useState(overview.settings);
  const dirty = form.outagePolicy !== overview.settings.outagePolicy || form.outageMinutes !== overview.settings.outageMinutes;
  return (
    <Card title="Online orders while the restaurant is offline" note="Works only with a Local Hub, because its silence tells TableOS that the restaurant cannot be reached.">
      <form className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); void change({ action: "outage", settings: form }, "Saved"); }}>
        <Field label="What happens"><select className={SELECT} value={form.outagePolicy} onChange={(e) => setForm({ ...form, outagePolicy: e.target.value as OutagePolicy })}>{Object.entries(POLICIES).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="After how many minutes"><input className={SELECT} type="number" min={2} max={120} required value={form.outageMinutes} onChange={(e) => setForm({ ...form, outageMinutes: Number(e.target.value) })} /></Field>
        <Button type="submit" size="sm" className="h-10" disabled={!dirty} isLoading={busy}>Save</Button>
        <p className="text-zinc-500 sm:col-span-3">{POLICIES[form.outagePolicy][1]}</p>
      </form>
    </Card>
  );
}
