"use client";

import React, { useEffect, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { useInBrowser } from "@/features/pos/storage";
import { linkButton } from "@/features/roles/workspace";
import { ConnectionIndicator } from "@/features/sync/ConnectionIndicator";
import { useTillCopy } from "@/features/sync/useTillCopy";
import { resolveEffectivePermissions } from "@/lib/rbac";
import { readInvitation } from "@/lib/local-hub/invitation";
import { cn } from "@/lib/utils";
import { FloorView } from "./FloorView";
import { useHub, useMode } from "./hooks";
import { KitchenView } from "./KitchenView";
import { ManagerView } from "./ManagerView";
import { PairThisDevice } from "./PairThisDevice";
import { VIEW_NAMES, viewsFor, type LocalView } from "./views";
import { WaiterView } from "./WaiterView";

const VIEWS: Record<LocalView, React.ComponentType> = { kitchen: KitchenView, waiter: WaiterView, floor: FloorView, manager: ManagerView };
/** Long enough that a shaky connection does not throw people back and forth. */
const SETTLED_MS = 5000;
const AT_MOST_MS = 60_000;

/** The screens that run on the Local Hub. Opened by itself when the internet goes away, or for good on a shared kitchen screen. */
export function LocalWorkspace() {
  return useInBrowser() ? <Workspace /> : <div className="p-6"><PageSkeleton /></div>;
}

const fromAddress = () => {
  const query = new URLSearchParams(window.location.search);
  const from = query.get("from") ?? "";
  // Only a staff page of this site, whatever the address bar says.
  return { view: query.get("view") as LocalView | null, from: /^\/(dashboard|kds)(\/[\w-]+)*$/.test(from) ? from : "" };
};

function Workspace() {
  const [{ view: asked, from }] = useState(fromAddress);
  const [invitation] = useState(() => readInvitation(window.location.hash));
  const { link, known, loaded } = useHub();
  const mode = useMode();
  const { till } = useTillCopy();
  const [chosen, setChosen] = useState(asked);

  useEffect(() => { if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search); }, []);

  // Back to the online page once it is there again and has what was done here.
  const upToDate = mode === "CLOUD" && (link.phase !== "READY" || (link.cloud?.state === "ONLINE" && !link.cloud.pending));
  useEffect(() => {
    if (!from || mode !== "CLOUD") return;
    const timer = setTimeout(() => window.location.replace(from), upToDate ? SETTLED_MS : AT_MOST_MS);
    return () => clearTimeout(timer);
  }, [from, mode, upToDate]);

  const { self } = link;
  const role = self?.person?.role ?? self?.device.role;
  const access = role ? { role: role as never, permissions: resolveEffectivePermissions(role as never) } : null;
  const views = access ? viewsFor(access) : [];
  const view = chosen && views.includes(chosen) ? chosen : views[0];
  const View = view && VIEWS[view];
  const connected = link.board !== null;

  return (
    <main className="mx-auto max-w-[120rem] space-y-4 px-3 py-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-zinc-500">{self ? `${self.device.name}${self.person ? ` · ${self.person.name}` : ""}` : "Local Network"}</p>
          <h1 className="truncate text-lg font-bold tracking-tight">{link.hubName ?? known?.name ?? "Local Hub"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {till && connected && <a href="/offline/pos" className={cn(linkButton, "h-9")}><ShoppingBag className="h-3.5 w-3.5" />Point of Sale</a>}
          <ConnectionIndicator />
        </div>
      </header>
      {from && mode === "CLOUD" && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">The internet is back. This page returns to the online version by itself. <a href={from} className="underline">Go now</a></p>}
      {connected && link.phase !== "READY" && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">The Local Hub does not answer right now. This is how things stood at {new Date(link.since).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. It reconnects by itself.</p>}
      {connected && views.length > 1 && (
        <nav aria-label="Screens" className="flex flex-wrap gap-1.5">
          {views.map((v) => <button key={v} type="button" aria-current={v === view ? "page" : undefined} onClick={() => setChosen(v)} className={cn("h-9 cursor-pointer rounded-xl border px-3 text-xs font-semibold", v === view ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700")}>{VIEW_NAMES[v]}</button>)}
        </nav>
      )}
      {connected && View ? <View /> : !loaded ? <PageSkeleton /> : (
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-sm font-bold">{known?.paired && !invitation ? "Connecting to the Local Hub" : "Connect this device"}</h2>
          <PairThisDevice invitation={invitation ?? undefined} code={invitation?.code} />
        </section>
      )}
    </main>
  );
}
