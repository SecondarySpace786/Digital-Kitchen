"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useHubData } from "../hooks";
import type { Network } from "./data";
import { Card, Empty, when } from "./parts";

export function LogsTab({ network, deviceId, onDevice }: { network: Network; deviceId: string | null; onDevice: (id: string | null) => void }) {
  const [before, setBefore] = useState<number | null>(null);
  const logs = useHubData("logs", { deviceId, before }, network.live);
  const device = network.hubDevices?.find((d) => d.id === deviceId);
  return (
    <div className="space-y-4">
      <Card title={device ? `Activity of ${device.name}` : "Activity on the Local Hub"} action={<div className="flex gap-2">{deviceId && <Button size="sm" variant="outline" onClick={() => { setBefore(null); onDevice(null); }}>All devices</Button>}{before && <Button size="sm" variant="outline" onClick={() => setBefore(null)}>Newest</Button>}</div>}>
        {!network.live ? <Empty>Connect this device to the Hub as a manager to read its activity.</Empty> : !logs.value?.length ? <Empty>{logs.value ? "Nothing here." : "Loading…"}</Empty> : (
          <><ul className="divide-y divide-zinc-100">{logs.value.map((row) => <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2"><span className={row.kind === "ERROR" ? "font-semibold text-rose-700 dark:text-rose-400" : ""}>{row.message}</span><span className="text-zinc-500">{when(row.at)}</span></li>)}</ul>
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setBefore(logs.value!.at(-1)!.id)}>Older</Button></>
        )}
      </Card>
      <Card title="Seen from the cloud" note="Connections, replacements and times without contact.">
        {!network.overview.events.length ? <Empty>Nothing yet.</Empty> : <ul className="divide-y divide-zinc-100">{network.overview.events.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{e.message}{e.by && ` (${e.by})`}</span><span className="text-zinc-500">{when(e.startedAt)}{e.endedAt && ` to ${when(e.endedAt)}`}</span></li>)}</ul>}
      </Card>
    </div>
  );
}
