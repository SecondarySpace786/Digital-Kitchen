"use client";

import { useState } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { Loading, Problem } from "@/features/complaints/parts";
import { call, messageOf, useFetched } from "@/features/complaints/request";

interface Saved { saved: boolean; conversations: { id: string; title: string; updatedAt: string }[] }
const ICON = "cursor-pointer rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700";

/** The person's own saved conversations. */
export function HistoryPanel({ onOpen, onDeleted }: { onOpen: (id: string) => Promise<void>; onDeleted: (id?: string) => void }) {
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error, refresh } = useFetched<Saved>(`/api/ai-assistant/conversations?search=${encodeURIComponent(search)}`, []);

  const act = async (work: () => Promise<unknown>) => {
    setProblem(null);
    try { await work(); } catch (failed) { setProblem(messageOf(failed)); }
  };
  const remove = (id?: string) => act(async () => {
    await call(`/api/ai-assistant/conversations${id ? `/${id}` : ""}`, "DELETE");
    setAsking(null);
    onDeleted(id);
    await refresh();
  });

  return (
    <div className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-4">
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} dir="auto" aria-label="Search saved conversations" placeholder="Search saved conversations..." className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-base outline-none focus:border-amber-500 sm:text-xs" />
      {problem && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{problem}</p>}
      {error && !data ? <Problem text={error} retry={refresh} /> : !data ? <Loading /> : !data.conversations.length ? (
        <p className="py-6 text-center text-xs text-zinc-500">{!data.saved ? "Conversations are not saved for this sign-in." : search ? "No conversation matches." : "No saved conversations yet."}</p>
      ) : (
        <ul className="space-y-1.5">
          {data.conversations.map(({ id, title, updatedAt }) => (
            <li key={id} className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2 py-1.5 text-xs">
              {renaming?.id === id ? (
                <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={(e) => { e.preventDefault(); void act(async () => { await call(`/api/ai-assistant/conversations/${id}`, "PATCH", { title: renaming.title }); setRenaming(null); await refresh(); }); }}>
                  <input autoFocus dir="auto" maxLength={60} required value={renaming.title} onChange={(e) => setRenaming({ id, title: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }} aria-label="New name" className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-2 py-1.5 text-base outline-none focus:border-amber-500 sm:text-xs" />
                  <button type="submit" aria-label="Save name" className={ICON}><Check className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label="Keep the old name" onClick={() => setRenaming(null)} className={ICON}><X className="h-3.5 w-3.5" /></button>
                </form>
              ) : asking === id ? (
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2 px-1"><span className="text-zinc-700">Delete this conversation?</span><span className="flex gap-1"><button type="button" onClick={() => void remove(id)} className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white">Delete</button><button type="button" onClick={() => setAsking(null)} className="cursor-pointer rounded-lg border border-zinc-200 px-2.5 py-1.5 font-semibold text-zinc-700">Keep</button></span></div>
              ) : (
                <>
                  <button type="button" onClick={() => void act(() => onOpen(id))} className="min-w-0 flex-1 cursor-pointer px-1 py-0.5 text-left">
                    <span dir="auto" className="block truncate font-semibold text-zinc-900">{title}</span>
                    <span className="block text-[10px] text-zinc-500">{new Date(updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
                  </button>
                  <button type="button" aria-label={`Rename ${title}`} onClick={() => setRenaming({ id, title })} className={ICON}><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`Delete ${title}`} onClick={() => setAsking(id)} className={`${ICON} hover:bg-rose-50 hover:text-rose-600`}><Trash2 className="h-3.5 w-3.5" /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {!!data?.conversations.length && !search && (asking === "all"
        ? <p className="flex flex-wrap items-center gap-2 text-xs text-zinc-700">Delete all your conversations?<button type="button" onClick={() => void remove()} className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white">Delete all</button><button type="button" onClick={() => setAsking(null)} className="cursor-pointer rounded-lg border border-zinc-200 px-2.5 py-1.5 font-semibold">Keep</button></p>
        : <button type="button" onClick={() => setAsking("all")} className="cursor-pointer text-xs font-semibold text-zinc-500 underline underline-offset-2 hover:text-rose-600">Delete all my conversations</button>)}
    </div>
  );
}
