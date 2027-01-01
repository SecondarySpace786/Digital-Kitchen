"use client";

import { sizedImage } from "@/lib/image-url";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { fromBrowserDraft } from "@/lib/marketing/legacy-draft";
import type { DesignData } from "@/lib/marketing/studio";
import { DESIGN_STYLES, type SavedMarketingDesign } from "@/lib/marketing/templates";
import { marketingApi } from "./api";
import { card } from "./fields";

const DRAFTS_KEY = "tableos_marketing_designs";
const IMPORTED_KEY = "tableos_marketing_imported";

interface Design {
  id: string;
  name: string;
  data: DesignData;
  imageUrl: string | null;
  updatedAt: string;
}

function readList<T>(key: string): T[] {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "[]") as T[];
  } catch {
    return [];
  }
}

export function SavedDesigns() {
  const [designs, setDesigns] = useState<Design[] | null>(null);
  const [drafts, setDrafts] = useState<SavedMarketingDesign[]>([]);
  const [removing, setRemoving] = useState<Design | null>(null);
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);

  const load = useCallback(
    () =>
      marketingApi<Design[]>("designs")
        .then((list) => {
          setDesigns(list);
          const done = new Set(readList<string>(IMPORTED_KEY));
          setDrafts(readList<SavedMarketingDesign>(DRAFTS_KEY).filter((d) => !done.has(d.id)));
        })
        .catch((e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => void load(), [load]);

  const importDrafts = async () => {
    setImporting(true);
    setError("");
    try {
      for (const draft of drafts) {
        await marketingApi("designs", fromBrowserDraft(draft));
        // The browser copy stays; only remember that it was imported.
        window.localStorage.setItem(IMPORTED_KEY, JSON.stringify([...readList<string>(IMPORTED_KEY), draft.id]));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setImporting(false);
      await load();
    }
  };

  const remove = async () => {
    if (!removing) return;
    await marketingApi(`designs/${removing.id}`, undefined, "DELETE").catch((e: Error) => setError(e.message));
    setRemoving(null);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">My Saved Designs</h2>
          <p className="text-xs text-zinc-500">Saved for this restaurant.</p>
        </div>
        <Link href="/dashboard/marketing" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700">
          <Sparkles className="h-3.5 w-3.5" />
          New AI Post
        </Link>
      </div>
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      {drafts.length > 0 && (
        <div className={`${card} flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-700`}>
          <span>{drafts.length} draft(s) are stored only in this browser.</span>
          <Button size="sm" variant="outline" isLoading={importing} onClick={() => void importDrafts()}>Import into this restaurant</Button>
        </div>
      )}
      {designs && !designs.length && <div className={`${card} text-center text-xs text-zinc-500`}>No saved designs yet.</div>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {designs?.map((design) => {
          const style = DESIGN_STYLES.find((s) => s.id === design.data.styleId) ?? DESIGN_STYLES[0];
          return (
            <div key={design.id} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs">
              <Link href={`/dashboard/marketing?designId=${design.id}`} className="relative flex h-44 items-end p-4"
                style={{ background: `linear-gradient(135deg, ${style.bgFrom}, ${style.bgTo})` }}>
                {design.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={sizedImage(design.imageUrl, 640)} loading="lazy" alt="" className="absolute inset-0 h-full w-full object-cover" />
                )}
                <p dir="auto" className="relative rounded-lg bg-black/55 px-2 py-1 text-sm font-extrabold text-white">{design.data.headline}</p>
              </Link>
              <div className="flex items-center justify-between gap-2 p-3.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-bold text-zinc-900">{design.name}</p>
                  <p className="text-[11px] text-zinc-400">{new Date(design.updatedAt).toLocaleDateString()} · {design.data.priceText}</p>
                </div>
                <button type="button" aria-label={`Delete ${design.name}`} onClick={() => setRemoving(design)} className="cursor-pointer rounded-lg p-1.5 text-rose-500 hover:bg-rose-50">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title="Delete this design?" size="sm"
        footer={<>
          <Button size="sm" variant="outline" onClick={() => setRemoving(null)}>Cancel</Button>
          <Button size="sm" variant="danger" onClick={() => void remove()}>Delete</Button>
        </>}>
        <p className="text-sm text-zinc-600">{removing?.name} is removed from your designs. The image file is kept.</p>
      </Modal>
    </div>
  );
}
