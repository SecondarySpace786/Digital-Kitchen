"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { useLiveData } from "@/components/realtime/hooks";

/**
 * Re-renders the workspace when someone's role, permissions or assignments change.
 * It asks first, because a page refresh that loses its connection makes Next.js reload the page, and with it an open sale.
 */
export function AccessWatcher({ accessKey }: { accessKey: string }) {
  const router = useRouter();
  useLiveData(["User", "CustomRole"], async () => {
    const response = await fetch("/api/session/access", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (response.status >= 500) throw new Error("No answer");
    const current = response.ok ? (await response.json()).key : null;
    if (current !== accessKey) startTransition(() => router.refresh());
  }, { relaxed: true });
  return null;
}
