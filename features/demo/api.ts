import { readProgress, type ProgressState } from "@/features/settings/backup/api";
import type { demoStatus } from "@/services/demo/status.service";

type Status = Awaited<ReturnType<typeof demoStatus>>;

export interface DemoOverview {
  inDemo: boolean;
  modules: { id: string; label: string }[];
  scenarios: { id: string; label: string; expect: string; href: string; group: string }[];
  status: Status | null;
}

async function send(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error?.message ?? `Request failed (${response.status}).`);
  }
  return response;
}

export const loadDemo = async () => (await send("/api/demo")).json() as Promise<DemoOverview>;

export const demoAction = async <T = { success: boolean }>(body: object) => (await send("/api/demo", body)).json() as Promise<T>;

export async function generate(options: object, onProgress: (progress: ProgressState) => void) {
  const response = await fetch("/api/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "generate", ...options }),
  });
  return readProgress<{ records: number; ms: number }>(response, onProgress);
}

/** Adds four branches and a warehouse to the demo. */
export async function generateBranches(onProgress: (progress: ProgressState) => void) {
  const response = await fetch("/api/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "branches" }) });
  return readProgress<{ branches: number; ms: number }>(response, onProgress);
}

/** A full page load, so no cached data, subscription or permission survives the switch. */
export async function switchSession(body: { action: "enter"; role?: string } | { action: "return" }) {
  const { redirectTo } = (await (await send("/api/demo/session", body)).json()) as { redirectTo: string };
  window.location.assign(redirectTo);
}
