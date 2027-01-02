"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useMode } from "../hooks";
import { askHub } from "@/lib/local-hub/browser";
import { connectionNow } from "@/lib/offline/connection";
import { ConnectionTest } from "../ConnectionTest";
import type { Network } from "./data";
import { Card, Empty, Facts, size, when, words } from "./parts";

const ROUNDS = 20;

export function DiagnosticsTab({ network }: { network: Network }) {
  const { overview, status, hub, live } = network;
  const mode = useMode();
  const [speed, setSpeed] = useState<string | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const measure = async () => {
    setMeasuring(true);
    const times: number[] = [];
    try {
      for (let i = 0; i < ROUNDS; i++) { const start = performance.now(); await askHub("ping", {}); times.push(performance.now() - start); }
      times.sort((a, b) => a - b);
      setSpeed(`Half of ${ROUNDS} answers within ${times[ROUNDS / 2].toFixed(0)} ms, the slowest after ${times[ROUNDS - 1].toFixed(0)} ms.`);
    } catch (error) { setSpeed((error as Error).message); }
    setMeasuring(false);
  };
  const save = () => {
    // For whoever helps: how things are, without names, orders or money.
    const report = { at: new Date().toISOString(), app: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev", browser: navigator.userAgent, reach: connectionNow().reach, mode, link: { phase: hub.link.phase, message: hub.link.message, responseMs: hub.link.responseMs }, hub: overview.hub && { version: overview.hub.version, online: overview.hub.online, lastSeenAt: overview.hub.lastSeenAt, addresses: overview.hub.addresses, health: overview.hub.health && { ...overview.hub.health, cash: undefined } }, database: status?.database, counts: overview.counts };
    const link = document.createElement("a");
    link.href = window.URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    link.download = "tableos-local-network.json";
    link.click();
    window.URL.revokeObjectURL(link.href);
  };
  return (
    <div className="space-y-4">
      <Card title="Test Local Connection"><ConnectionTest place={overview.hub && { hubId: overview.hub.id, addresses: overview.hub.addresses, port: overview.hub.port }} hubOnline={overview.hub?.online ?? null} /></Card>
      <Card title="This device" action={<Button size="sm" variant="outline" onClick={save}>Save report</Button>}>
        <Facts facts={[["Works through", { CLOUD: "The cloud", LOCAL: "The Local Hub", DEVICE: "This device only" }[mode]], ["Local connection", words(hub.link.phase)], ["Address in use", hub.link.address ?? "None"], ["Hub version", hub.link.hubVersion ?? "Unknown"], ["App version", process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"], ["Device number", hub.deviceId?.slice(0, 8) ?? "None"]]} />
        {live && <div className="mt-3 flex flex-wrap items-center gap-3"><Button size="sm" variant="outline" isLoading={measuring} onClick={() => void measure()}>Measure response time</Button>{speed && <span role="status">{speed}</span>}</div>}
      </Card>
      <Card title="Local database">
        {!status ? <Empty>Connect this device to the Hub as a manager to see this.</Empty> : <Facts facts={[["Health", status.database.ok ? "Healthy" : status.database.message ?? "Damaged", status.database.ok ? "good" : "bad"], ["Checked", when(status.database.checkedAt)], ["Size", size(status.database.sizeBytes)], ["Free disk space", size(status.database.freeBytes)], ["Backups", status.backup.folder], ["Last backup", when(status.backup.lastAt)]]} />}
      </Card>
    </div>
  );
}
