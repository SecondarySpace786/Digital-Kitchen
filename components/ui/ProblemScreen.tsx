import type { ReactNode } from "react";

/** A plain full-area message for a page that could not be shown. */
export function ProblemScreen({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div role="alert" className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
        <h1 className="text-lg font-bold text-zinc-900">{title}</h1>
        <p className="mt-2 text-sm text-zinc-600">{text}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>
      </div>
    </div>
  );
}
