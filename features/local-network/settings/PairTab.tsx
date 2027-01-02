"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/Button";
import { invitationLink } from "@/lib/local-hub/invitation";
import { ConnectionTest } from "../ConnectionTest";
import { PairThisDevice } from "../PairThisDevice";
import type { Network } from "./data";
import { DeviceFields, type DeviceChoice } from "./DevicesTab";
import { Card, Empty } from "./parts";

const STEPS = ["On the new device, connect to the staff Wi-Fi and to the internet.", "Scan the QR code, or open this site at /offline/local and type the code.", "Install the Hub's certificate when the page asks for it. This is needed once.", "Allow access to the local network when the browser asks.", "Give the device a name and press Connect. Then add the page to the home screen."];

export function PairTab({ network }: { network: Network }) {
  const { overview, live, act, acting } = network;
  const { hub } = overview;
  const [form, setForm] = useState<DeviceChoice>({ type: "KITCHEN", role: "KITCHEN", userId: null, stationIds: [] });
  const [made, setMade] = useState<{ code: string; expiresAt: string; qr: string } | null>(null);
  useEffect(() => {
    if (!made) return;
    // A code that no longer works must not stay on the screen.
    const timer = setTimeout(() => setMade(null), Math.max(0, Date.parse(made.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [made]);
  if (!hub) return <Card title="Pair a device"><Empty>Set up the Local Hub first.</Empty></Card>;

  const make = async () => {
    const code = await act("code", "code.create", form);
    if (!code) return;
    const link = invitationLink(window.location.origin, { hubId: hub.id, restaurantId: network.hub.known!.restaurantId, name: hub.name, addresses: hub.addresses, port: hub.port, code: code.code });
    setMade({ ...code, qr: await QRCode.toDataURL(link, { width: 320, margin: 2 }) });
  };
  return (
    <div className="space-y-4">
      <Card title="Pair a new device" note="The code works once, for five minutes.">
        {!live ? <><p className="mb-3 text-zinc-600">Codes are made by the Local Hub itself. Connect this device first, or make a code on the Hub&apos;s own page.</p><PairThisDevice hubOnline={hub.online} /></> : (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="grid content-start gap-3"><DeviceFields value={form} onChange={(next) => { setForm({ ...form, ...next }); setMade(null); }} /><Button variant="secondary" isLoading={acting === "code"} onClick={() => void make()}>{made ? "Make a new code" : "Make a code"}</Button></div>
            {made ? (
              <div className="grid justify-items-center gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- made in this browser, so there is nothing to optimize */}
                <img src={made.qr} alt="Pairing QR code" className="h-48 w-48 rounded-xl bg-white" />
                <p className="font-mono text-2xl font-bold tracking-widest text-zinc-900">{made.code}</p>
                <p className="text-zinc-500">Until {new Date(made.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
              </div>
            ) : <ol className="list-decimal space-y-2 pl-5 text-zinc-600">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>}
          </div>
        )}
      </Card>
      <Card title="Check this device" note="Finds out why a device does not reach the Hub."><ConnectionTest place={{ hubId: hub.id, addresses: hub.addresses, port: hub.port }} hubOnline={hub.online} /></Card>
    </div>
  );
}
