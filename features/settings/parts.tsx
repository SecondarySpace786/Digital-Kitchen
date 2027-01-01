"use client";

import React, { useRef, useState } from "react";
import { Save, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { Loading, Problem } from "@/features/complaints/parts";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { TOPICS } from "@/lib/realtime/topics";

/** Loads one group of settings, keeps unsaved edits, and sends back only what changed. */
export function useSettingsForm<T extends object, Extra extends object = object>(url: string) {
  const { toast } = useToast();
  const { data, error, refresh } = useFetched<{ settings: T } & Extra>(url, TOPICS.settings);
  const [edits, setEdits] = useState<Partial<T>>({});
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await call(url, "PATCH", edits);
      await refresh();
      // What was typed while saving is kept for the next save.
      setEdits((current) => Object.fromEntries(Object.entries(current).filter(([key, value]) => edits[key as keyof T] !== value)) as Partial<T>);
      toast({ variant: "success", title: "Settings saved" });
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
    }
    busy.current = false;
    setSaving(false);
  };
  return {
    data, settings: data && { ...data.settings, ...edits }, error, refresh, save, saving, changed: Object.keys(edits).length > 0,
    set: (change: Partial<T>) => setEdits((current) => ({ ...current, ...change })),
  };
}

export function SettingsCard({ title, description, icon: Icon, form, children }: {
  title: string; description: string; icon: LucideIcon; form: Omit<ReturnType<typeof useSettingsForm>, "set" | "settings" | "data"> & { settings: object | null }; children: React.ReactNode;
}) {
  return (
    <form onSubmit={(event) => void form.save(event)} className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Icon className="h-4.5 w-4.5" /></div>
          <div className="min-w-0"><h3 className="text-sm font-bold text-zinc-900">{title}</h3><p className="text-xs text-zinc-500">{description}</p></div>
        </div>
        <Button type="submit" size="sm" isLoading={form.saving} disabled={!form.changed}><Save className="mr-1.5 h-3.5 w-3.5" />Save Changes</Button>
      </div>
      {form.settings ? children : form.error ? <Problem text={form.error} retry={form.refresh} /> : <Loading />}
    </form>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 hover:border-amber-200">
      <span><span className="block text-xs font-semibold text-zinc-900">{label}</span><span className="block text-[11px] text-zinc-500">{hint}</span></span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600" />
    </label>
  );
}
