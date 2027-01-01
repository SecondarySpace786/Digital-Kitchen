import "server-only";
import { after } from "next/server";

/** Runs work after the reply is sent. The host keeps the server alive for it, and a failure is logged, never thrown. */
export function inBackground(label: string, work: () => Promise<unknown>) {
  const run = () => work().catch((error) => console.error(`[${label}]`, error instanceof Error ? error.message : error));
  try {
    after(run);
  } catch {
    // Outside a request, such as in a script.
    void run();
  }
}
