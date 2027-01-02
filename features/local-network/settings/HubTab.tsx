"use client";

import React, { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { linkButton } from "@/features/roles/workspace";
import { isOlder } from "@/lib/local-hub/release";
import { TrustSteps } from "../ConnectionTest";
import type { Network } from "./data";
import { Card, Facts, size, when } from "./parts";

const CONSOLE = "http://127.0.0.1:7442";

export function HubTab({ network }: { network: Network }) {
  const { overview, status, change, busy, live, act, acting } = network;
  const { hub, release } = overview;
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const health = hub?.health;
  const outdated = hub && isOlder(hub.version, release.version);
  return (
    <div className="space-y-4">
      {hub && (
        <Card title={hub.name} action={<div className="flex flex-wrap gap-2">
          {live && <Button size="sm" variant="outline" isLoading={acting === "sync"} onClick={() => void act("sync", "sync", {}, "Synchronized")}>Synchronize now</Button>}
          {live && <Button size="sm" variant="outline" isLoading={acting === "backup"} onClick={() => void act("backup", "backup", {}, "Backed up on the Hub's computer")}>Back up now</Button>}
        </div>}>
          <Facts facts={[
            ["Status", hub.online ? "Running" : "Not heard from", hub.online ? "good" : "warn"], ["Version", outdated ? `${hub.version} (${release.version} is available)` : hub.version, outdated ? "warn" : undefined], ["Address in the restaurant", `${hub.addresses[0] ?? "unknown"}:${hub.port}`],
            ["Last report", when(hub.lastSeenAt)], ["Running since", when(status?.startedAt ?? health?.startedAt)], ["Data file", status ? size(status.database.sizeBytes) : size(health?.databaseBytes)],
            ["Free disk space", size(status?.database.freeBytes ?? health?.freeBytes)], ["Last backup", when(status?.backup.lastAt ?? health?.lastBackupAt), (status?.backup.message ? "bad" : undefined)], ["Memory in use", status ? size(status.memoryBytes) : "Only on connected devices"],
          ]} />
          {status?.backup.message && <p role="alert" className="mt-3 font-semibold text-rose-700 dark:text-rose-400">{status.backup.message}</p>}
          {status?.database.message && <p role="alert" className="mt-3 font-semibold text-rose-700 dark:text-rose-400">{status.database.message}</p>}
          <p className="mt-3 text-zinc-500">Start, stop, restart, “Start with Windows” and restoring a backup are on the Hub&apos;s own page, which opens only on its computer: <a className="font-semibold text-amber-700 dark:text-amber-400 underline" href={CONSOLE} target="_blank" rel="noreferrer">{CONSOLE}</a></p>
        </Card>
      )}
      <Card title={hub ? "Move to another computer" : "Set up the Local Hub"} note="One Windows 10 or 11 computer that stays on during opening hours and is connected to the staff network, by cable if possible.">
        <ol className="list-decimal space-y-3 pl-5 text-zinc-700">
          <li><strong>Install it.</strong> {release.url
            ? <span className="mt-1 block"><a className={linkButton} href={release.url}><Download className="h-3.5 w-3.5" />Download Local Hub {release.version} for Windows</a></span>
            : "Run the “TableOS Local Hub” setup file that whoever looks after your TableOS gives you. A download appears here once it is published for this address."}</li>
          <li><strong>Start it.</strong> The setup opens the Hub&apos;s page by itself. Later, use “TableOS Local Hub” in the Start menu.</li>
          <li><strong>Connect it.</strong> Type the address of this page and this code there.
            <span className="mt-2 flex flex-wrap items-center gap-3">
              <Button size="sm" variant="secondary" isLoading={busy} onClick={async () => { if (hub && !window.confirm(`Connecting another computer ends the work of ${hub.name}. It can still hand over what it has not synchronized. Continue?`)) return; setCode(await change({ action: "hub_code" })); }}>{code ? "Make a new code" : "Connect a Hub"}</Button>
              {code && <span><strong className="font-mono text-lg tracking-widest text-zinc-900">{code.code}</strong> <span className="text-zinc-500">works once, until {new Date(code.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></span>}
            </span>
          </li>
          <li><strong>Write down the recovery code</strong> that the Hub shows. Without it, a backup cannot be opened on a new computer.</li>
          <li><strong>Connect the devices</strong> under Pair Device, then press “Test Local Connection” on each.</li>
        </ol>
      </Card>
      {hub && <Card title="Trust the Hub on a device" note="Every device needs this once. The certificate works only for addresses inside your own network."><TrustSteps place={{ hubId: hub.id, addresses: hub.addresses, port: hub.port }} /></Card>}
      {hub && <Card title="Remove the Local Hub" note="Ends its access at once. Synchronize first: what only the Hub knows cannot reach the cloud afterwards." action={<Button size="sm" variant="danger" isLoading={busy} onClick={() => { const waiting = status?.cloud.pending ?? hub.health?.pending ?? 0; if (window.confirm(`${waiting ? `${waiting} entries have NOT reached the cloud and will stay only on that computer. ` : ""}Remove ${hub.name}?`)) void change({ action: "remove_hub" }, "The Local Hub was removed"); }}>Remove</Button>} />}
    </div>
  );
}
