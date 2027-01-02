"use client";

import { useState } from "react";
import Link from "next/link";
import { Bike, CalendarDays, Clock, LocateFixed, MapPin, Phone, ShoppingBag, Star, Store } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { call, messageOf } from "@/features/complaints/request";
import { useHere } from "@/features/delivery/map/useHere";
import type { Point } from "@/lib/delivery/geo";
import { profilePath } from "@/lib/seo/addresses";
import { cn, formatCurrency } from "@/lib/utils";
import type { FoundBranches } from "@/services/organization/routing.service";
import { CARD, PRIMARY, SECONDARY, Words } from "./parts";

type Mode = "DELIVERY" | "TAKEAWAY" | "VISIT";
type Branch = FoundBranches["rows"][number];
const MODES = [
  { mode: "VISIT", label: "Visit or book", icon: Store }, { mode: "DELIVERY", label: "Delivery", icon: Bike }, { mode: "TAKEAWAY", label: "Pick up", icon: ShoppingBag },
] as const;

function BranchCard({ branch, mode, currency, suggested, near }: { branch: Branch; mode: Mode; currency: string; suggested: boolean; near: boolean }) {
  const ordering = mode !== "VISIT";
  return (
    <li className={cn(CARD, "flex flex-col gap-3", suggested && "border-amber-400 ring-2 ring-amber-200")}>
      {suggested && <p className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Suggested for you</p>}
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-base font-bold text-zinc-900"><Words>{branch.name}</Words></h2>
        <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold", branch.open ? "bg-emerald-50 text-emerald-800" : "bg-zinc-100 text-zinc-700")}>{branch.open ? "Open now" : "Closed"}</span>
      </div>
      <dl className="space-y-1.5 text-xs text-zinc-600">
        {(branch.address || branch.city) && <div className="flex gap-2"><dt><MapPin aria-hidden className="mt-0.5 h-3.5 w-3.5" /><span className="sr-only">Address</span></dt><dd className="min-w-0">{[branch.address, branch.city].filter(Boolean).join(", ")}{branch.km !== null && <b className="text-zinc-900"> · {branch.km} km away</b>}{branch.mapUrl && <> · <a href={branch.mapUrl} target="_blank" rel="noreferrer" className="font-semibold underline">Map</a></>}</dd></div>}
        {branch.phone && <div className="flex gap-2"><dt><Phone aria-hidden className="mt-0.5 h-3.5 w-3.5" /><span className="sr-only">Phone</span></dt><dd><a href={`tel:${branch.phone.replace(/[^\d+]/g, "")}`} className="font-semibold underline">{branch.phone}</a></dd></div>}
        <div className="flex gap-2"><dt><Clock aria-hidden className="mt-0.5 h-3.5 w-3.5" /><span className="sr-only">Opening hours</span></dt><dd>{branch.hours}</dd></div>
      </dl>
      {ordering && branch.ok && near && (
        <p className="rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
          About <b>{branch.minutes} min</b>{mode === "DELIVERY" && <> · Delivery <b>{branch.fee ? formatCurrency(branch.fee, currency) : "free"}</b>{branch.minOrder > 0 && <> · From {formatCurrency(branch.minOrder, currency)}</>}</>}
          <span className="block text-zinc-500">An estimate. You see the exact price before you order.</span>
        </p>
      )}
      {branch.problem && <p className="text-xs font-semibold text-amber-800">{branch.problem}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        {ordering && <Link href={`/delivery/${branch.slug}`} className={branch.ok ? PRIMARY : SECONDARY}>{branch.ok ? "Order from this branch" : "See the menu"}</Link>}
        {!ordering && branch.booking && <Link href={`/book/${branch.slug}`} className={PRIMARY}><CalendarDays aria-hidden className="h-4 w-4" />Book a table</Link>}
        {!ordering && <Link href={branch.profile ? profilePath(branch.slug) : `/delivery/${branch.slug}`} className={SECONDARY}>Menu</Link>}
        {!ordering && branch.reviews && <Link href={`/reviews/${branch.slug}`} className={SECONDARY}><Star aria-hidden className="h-4 w-4" />Reviews</Link>}
      </div>
    </li>
  );
}

export function BranchFinder({ initial }: { initial: FoundBranches }) {
  const here = useHere();
  const [found, setFound] = useState(initial);
  const [asked, setAsked] = useState<{ mode: Mode; point: Point | null; area: string }>({ mode: "VISIT", point: null, area: "" });
  const [area, setArea] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { organization, rows, recommended } = found;
  const near = asked.mode === "TAKEAWAY" || !!asked.point || !!asked.area;

  const ask = async (next: typeof asked) => {
    setBusy(true);
    setError("");
    try {
      const result = await call<FoundBranches>(`/api/public/branches/${organization.slug}`, "POST", { mode: next.mode, point: next.point, area: next.area || undefined });
      setFound(result);
      setAsked(next);
    } catch (problem) { setError(messageOf(problem)); }
    setBusy(false);
  };
  const locate = async () => {
    const at = await here.find();
    if (at) await ask({ ...asked, point: { lat: at.lat, lng: at.lng } });
  };

  return (
    <main className="min-h-screen bg-[#f8f7f4] px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className={cn(CARD, "flex items-center gap-4")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {organization.logoUrl && <img src={organization.logoUrl} alt="" className="h-14 w-14 shrink-0 rounded-2xl object-cover" />}
          <div className="min-w-0"><h1 className="text-xl font-bold text-zinc-900"><Words>{organization.name}</Words></h1><p className="text-xs text-zinc-600">{rows.length} branches. Choose the one you want to order from or visit.</p></div>
        </header>

        <section aria-label="Find a branch" className={cn(CARD, "space-y-4")}>
          <div role="group" aria-label="What would you like to do?" className="grid grid-cols-3 gap-2">
            {MODES.map(({ mode, label, icon: Icon }) => (
              <button key={mode} type="button" aria-pressed={asked.mode === mode} disabled={busy} onClick={() => void ask({ ...asked, mode })} className={cn("flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold sm:flex-row", asked.mode === mode ? "border-zinc-900 bg-zinc-900 text-amber-400" : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50")}>
                <Icon aria-hidden className="h-4 w-4" />{label}
              </button>
            ))}
          </div>
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void ask({ ...asked, area: area.trim(), point: area.trim() ? null : asked.point }); }}>
            <Button type="button" variant="outline" className="h-11" isLoading={here.busy} leftIcon={<LocateFixed className="h-4 w-4" />} onClick={() => void locate()}>Use my location</Button>
            <input value={area} maxLength={120} onChange={(e) => setArea(e.target.value)} aria-label="Your area" placeholder="Or type your area, such as DHA Phase 5" className="h-11 min-w-0 flex-1 rounded-xl border border-zinc-200 px-3 text-sm outline-none focus:border-amber-500" />
            <Button type="submit" className="h-11" isLoading={busy}>Find a branch</Button>
          </form>
          <p role="status" className="text-xs text-zinc-600">{error || here.problem ? <span className="font-semibold text-rose-700">{error || here.problem}</span> : near && !recommended && asked.mode === "DELIVERY" ? "No branch can deliver there right now. You can still choose one to collect from or visit." : asked.mode === "DELIVERY" && !near ? "Share your location or type your area to see who delivers to you and what it costs." : recommended ? "We suggest one branch. You can choose any other." : ""}</p>
        </section>

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((branch) => <BranchCard key={branch.id} branch={branch} mode={asked.mode} currency={organization.currency} suggested={branch.id === recommended} near={near} />)}
        </ul>
      </div>
    </main>
  );
}
