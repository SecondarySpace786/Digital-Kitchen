"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { requestJson } from "./request";
import { Toggle } from "./wizard/fields";

type Action = "require" | "allow-any" | "authorize" | "revoke-all";

/** Lets the owner limit PIN sign-in to the restaurant's own devices. */
export function PinDeviceControls({ required: initial }: { required: boolean }) {
  const { toast } = useToast();
  const [required, setRequired] = useState(initial);

  const send = async (action: Action, done: string) => {
    try {
      const reply = await requestJson<{ pinDevicesOnly: boolean }>("/api/restaurant/pin-devices", "POST", { action });
      setRequired(reply.pinDevicesOnly);
      toast({ variant: "success", title: done });
    } catch (error) {
      toast({ variant: "error", title: (error as Error).message });
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5">
      <Toggle label="PIN sign-in only on authorized devices" hint="Passwords keep working everywhere" checked={required} onChange={(on) => void send(on ? "require" : "allow-any", on ? "Authorize your devices next" : "PIN works on any device")} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => void send("authorize", "This device can use PIN sign-in")}>Authorize this device</Button>
        <Button size="sm" variant="outline" onClick={() => window.confirm("Every device has to be authorized again. Continue?") && void send("revoke-all", "All devices removed")}>Remove all devices</Button>
      </div>
    </div>
  );
}
