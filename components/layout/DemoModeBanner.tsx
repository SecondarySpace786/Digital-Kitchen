"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";
import { switchSession } from "@/features/demo/api";
import { useSimulationDriver } from "@/features/demo/useSimulationDriver";

interface DemoSession {
  inDemo: boolean;
  role: string;
  roles: string[];
  canReturn: boolean;
}

const titleOf = (value: string) => value[0] + value.slice(1).toLowerCase();

export function DemoModeBanner({ restaurantSlug }: { restaurantSlug?: string | null }) {
  const [session, setSession] = useState<DemoSession | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/demo/session", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then(setSession)
      .catch(() => setSession(null));
  }, [restaurantSlug]);

  useSimulationDriver(!!session?.inDemo, 2000);

  if (!session?.inDemo) return null;

  const go = (body: Parameters<typeof switchSession>[0]) => switchSession(body).catch((cause: Error) => setError(cause.message));

  return (
    <div className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white">
      <span className="flex items-center gap-2">
        <FlaskConical className="h-3.5 w-3.5 shrink-0" />
        {error || "DEMO MODE: practice data only. Nothing is really sent or charged."}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-[11px]">
        {session.canReturn && (
          <>
            <select
              aria-label="Demo role"
              className="rounded-lg bg-white px-2 py-0.5 text-amber-900"
              value={session.role}
              onChange={(e) => void go({ action: "enter", role: e.target.value })}
            >
              {session.roles.map((role) => (
                <option key={role} value={role}>{`${titleOf(role)} view`}</option>
              ))}
            </select>
            <button type="button" className="cursor-pointer rounded-lg bg-white px-2.5 py-0.5 font-bold text-amber-800" onClick={() => void go({ action: "return" })}>
              Return to my restaurant
            </button>
          </>
        )}
        {session.role === "OWNER" && (
          <Link href="/dashboard/settings?section=demo" className="underline">Demo controls</Link>
        )}
      </span>
    </div>
  );
}
