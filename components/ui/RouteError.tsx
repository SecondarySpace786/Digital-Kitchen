"use client";

import { Button } from "./Button";
import { ProblemScreen } from "./ProblemScreen";

/** Shown in place of a page that failed. Trying again loads the page anew without losing the rest of the app. */
export function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <ProblemScreen title="This page could not be loaded" text="Your saved data is not affected. Try again in a moment.">
      <Button onClick={() => retry()}>Try again</Button>
      <Button variant="outline" onClick={() => window.location.reload()}>Reload the page</Button>
      {digest && <p className="w-full pt-2 font-mono text-[11px] text-zinc-400">Reference {digest}</p>}
    </ProblemScreen>
  );
}
