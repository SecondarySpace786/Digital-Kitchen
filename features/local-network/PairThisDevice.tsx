"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { approachHub, pairDevice, type HubInvitation } from "@/lib/local-hub/browser";
import { DEVICE_TYPES, type DeviceType } from "@/lib/local-hub/model";
import { ConnectionTest, TrustSteps } from "./ConnectionTest";
import { useHub } from "./hooks";

export const TYPE_NAMES: Record<DeviceType, string> = { COUNTER: "Counter or till", KITCHEN: "Kitchen screen", WAITER: "Waiter's device", MANAGER: "Manager's device", OWNER: "Owner's device", OTHER: "Other" };

/** Connects this browser to the restaurant's Local Hub. The permission question of the browser appears here, where it makes sense. */
export function PairThisDevice({ invitation, code: given = "", hubOnline }: { invitation?: HubInvitation; code?: string; hubOnline?: boolean | null }) {
  const { link, known } = useHub();
  const [name, setName] = useState("");
  const [type, setType] = useState<DeviceType>("COUNTER");
  const [code, setCode] = useState(given);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const place = invitation ?? known;
  const hubId = known?.hubId;
  // The cloud may name the Hub only after this opened.
  useEffect(() => { void approachHub(invitation).catch(() => {}); }, [invitation, hubId]);

  const pair = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { await pairDevice({ name, type, code: code || undefined }); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  };

  if (!place) return <p className="text-xs text-zinc-600">This device does not know a Local Hub yet. Scan the pairing code, or open this page while online and signed in.</p>;
  if (link.phase === "PENDING") return <p role="status" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs font-semibold text-sky-900">Connected. The owner, or a manager who may open Settings, has to approve this device in Settings, Local Network, Connected Devices.</p>;
  if (link.phase !== "UNPAIRED" && link.phase !== "REVOKED") {
    return (
      <div className="space-y-3">
        <p className="text-xs text-zinc-600">{link.phase === "CONNECTING" || link.phase === "OFF" ? "Looking for the Local Hub. Allow access to the local network if your browser asks." : link.message ?? "The Local Hub cannot be reached from this device yet."}</p>
        {link.phase === "UNREACHABLE" && <><ConnectionTest place={place} hubOnline={hubOnline} onDone={(ok) => ok && void approachHub(invitation)} /><TrustSteps place={place} /></>}
      </div>
    );
  }
  return (
    <form onSubmit={(event) => void pair(event)} className="grid max-w-md gap-3 text-xs">
      <p className="text-zinc-600">{link.phase === "REVOKED" ? link.message : `“${link.hubName}” answers. Give this device a name to connect it.`}</p>
      <Input label="Name of this device" required minLength={2} maxLength={40} placeholder="Front till" value={name} onChange={(e) => setName(e.target.value)} />
      {!code && !given && (
        <label className="grid gap-1 font-semibold text-zinc-700">What it is used for
          <select value={type} onChange={(e) => setType(e.target.value as DeviceType)} className="h-10 rounded-xl border border-zinc-200 bg-white px-3 font-normal">{DEVICE_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAMES[t]}</option>)}</select>
        </label>
      )}
      <Input label="Pairing code" placeholder="ABCD-EFGH" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
      <p className="text-zinc-500">The owner, or a manager who may open Settings, makes the code in Settings, Local Network, Pair Device. Signed-in managers need none. Other staff who are signed in can ask without a code and wait for approval.</p>
      {error && <p role="alert" className="font-semibold text-rose-700 dark:text-rose-400">{error}</p>}
      <Button type="submit" isLoading={busy}>Connect this device</Button>
    </form>
  );
}
