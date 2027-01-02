"use client";

import React, { useEffect, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { useInBrowser } from "@/features/pos/storage";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { ConnectionBadge } from "./ConnectionBadge";
import { useConnection } from "./hooks";
import { SyncCenter } from "./SyncCenter";
import { useTillCopy } from "./useTillCopy";
import { useMode } from "@/features/local-network/hooks";
import { localAddress, localViewOf } from "@/features/local-network/views";

const link = "inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold";

/** Opens in place of any staff page that the server could not deliver. */
export function OfflineHome() {
  return useInBrowser() ? <Home /> : <div className="p-6"><PageSkeleton /></div>;
}

/** Only a staff page of this site, whatever the address bar says. */
const cameFrom = () => {
  const from = new URLSearchParams(window.location.search).get("from") ?? "";
  return /^\/(dashboard|kds|admin)(\/[\w-]+)*$/.test(from) ? from : "";
};

function Home() {
  const { loaded, till } = useTillCopy();
  const { reach } = useConnection();
  const back = reach === "ONLINE" || reach === "SLOW";
  const [from] = useState(cameFrom);
  // A kitchen screen has nobody in front of it to press a button. Nothing on this page can be lost.
  useEffect(() => { if (back && from) window.location.replace(from); }, [back, from]);
  const mode = useMode();
  const view = localViewOf(from);
  useEffect(() => { if (mode === "LOCAL" && view) window.location.replace(localAddress(view, from)); }, [mode, view, from]);
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6">
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
        <p className="text-xs"><ConnectionBadge /></p>
        <h1 className="mt-2 text-xl font-bold tracking-tight">{back ? "The connection is back" : mode === "LOCAL" ? "The restaurant works through the Local Hub" : "This page needs a connection"}</h1>
        <p className="mt-1 max-w-prose text-sm text-zinc-600">
          {back ? "Continue where you were." : till ? "The Point of Sale on this device still works for cash. Everything else returns with the connection." : "TableOS opens again when the server can be reached. To sell without a connection, open the Point of Sale once while online."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {/* Plain links, because these pages load without asking the server first. */}
          <a href={from || "/dashboard"} className={`${link} ${back ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white"}`}>{back ? "Open TableOS" : "Try again"}</a>
          {mode === "LOCAL" && <a href="/offline/local" className={`${link} bg-zinc-900 text-white`}>Kitchen, tables and service</a>}
          {till && !back && <a href="/offline/pos" className={`${link} bg-zinc-900 text-white`}><ShoppingBag className="h-4 w-4" />Open the Point of Sale</a>}
        </div>
      </section>
      {loaded && <SyncCenter scope={till?.scope ?? null} signedIn={false} currency={till?.data.restaurant.currency ?? "PKR"} />}
    </main>
  );
}
