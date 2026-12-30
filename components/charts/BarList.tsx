import React from "react";

/** Compares named amounts. Every value is written out, so nothing depends on colour or hovering. */
export function BarList({ rows, empty, format = (n) => n.toLocaleString() }: { rows: { name: string; value: number; note?: string; color?: string }[]; empty: string; format?: (value: number) => string }) {
  if (!rows.some((row) => row.value > 0)) return <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center text-xs text-zinc-500">{empty}</p>;
  const max = Math.max(...rows.map((row) => row.value));
  return (
    <ul className="space-y-2.5 text-xs">
      {rows.map((row) => (
        <li key={row.name}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-zinc-700">{row.color && <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: row.color }} />}<span className="break-words">{row.name}</span></span>
            <span className="shrink-0 font-bold tabular-nums text-zinc-900">{format(row.value)}{row.note && <span className="ml-1.5 font-normal text-zinc-500">{row.note}</span>}</span>
          </div>
          <div aria-hidden className="mt-1 h-2 rounded-r bg-zinc-100"><div className="h-full rounded-r" style={{ width: `${(row.value / max) * 100}%`, background: "var(--series-1)" }} /></div>
        </li>
      ))}
    </ul>
  );
}
