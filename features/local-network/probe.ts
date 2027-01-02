import { judge, type Evidence, type Probe } from "@/lib/local-hub/diagnosis";

const WAIT_MS = 5000;

function probe(address: string, port: number, hubId: string): Promise<Probe> {
  const started = performance.now();
  return new Promise((done) => {
    let socket: WebSocket | null = null;
    const end = (result: Probe["result"]) => { clearTimeout(timer); if (socket) { socket.onclose = null; socket.close(); } done({ address, result, ms: performance.now() - started }); };
    const timer = setTimeout(() => end("silent"), WAIT_MS);
    try { socket = new WebSocket(`wss://${address}:${port}/ws`); } catch { return end("refused"); }
    socket.onmessage = ({ data }) => { const hello = JSON.parse(String(data)) as { hubId?: string }; end(hello.hubId === hubId ? "open" : "other-hub"); };
    socket.onclose = () => end(judge(false, performance.now() - started));
  });
}

/** Looks at everything a browser can find out about the way to the Hub. */
export async function collectEvidence(target: { hubId: string; addresses: string[]; port: number } | null, hubOnline: boolean | null): Promise<Evidence> {
  const probes = await Promise.all((target?.addresses ?? []).slice(0, 6).map((a) => probe(a, target!.port, target!.hubId)));
  const permission = await navigator.permissions?.query({ name: "local-network-access" as PermissionName }).then((p) => p.state, () => "unknown" as const) ?? "unknown";
  return { permission, hasNetwork: navigator.onLine, hubOnline, probes };
}
