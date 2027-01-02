import { isPrivateName } from "@/lib/local-hub/address";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import type { BoardOrder } from "@/lib/local-hub/model";
import { receiptBytes, testBytes, ticketBytes } from "@/lib/local-hub/escpos";
import type { Printer, PrintJob } from "@/lib/local-hub/protocol";
import { labelOf } from "@/lib/local-hub/rules";
import { stationName, ticketsOf } from "@/lib/local-hub/tickets";
import type { SlipData } from "@/lib/pos/receipt";
import type { Engine } from "./engine";
import { Problem } from "./problem";
import { shellEnv } from "./shell";
import type { Store } from "./store";

interface Stored extends Omit<PrintJob, "status"> { bytes: string }
/** NOTHING_PRINTED may be tried again by itself. After UNCERTAIN a person has to look at the paper. */
type Outcome = { ok: true; message: string | null } | { ok: false; printed: "NOTHING" | "UNCERTAIN"; message: string };

/** The first paper may exist after all, so the next one says so. It goes after the printer's two reset bytes. */
const marked = (bytes: string) => { const old = Buffer.from(bytes, "base64"); return Buffer.concat([old.subarray(0, 2), Buffer.from("** MAY BE A SECOND COPY **\n"), old.subarray(2)]).toString("base64"); };

const MAX_TRIES = 5;
const CONNECT_MS = 4000;
const ANSWER_MS = 1500;

/** Only addresses inside the restaurant: a printer setting must not become a way to reach other places. */

function toNetwork({ target, port }: Printer, bytes: Uint8Array): Promise<Outcome> {
  return new Promise((done) => {
    let phase: "CONNECTING" | "ASKING" | "PRINTING" | "CONFIRMING" = "CONNECTING";
    let timer: NodeJS.Timeout;
    let answers = false;
    const socket = net.connect({ host: target, port });
    const finish = (outcome: Outcome) => { clearTimeout(timer); socket.destroy(); done(outcome); };
    const after = (ms: number, next: () => void) => { clearTimeout(timer); timer = setTimeout(next, ms); };
    const print = () => { phase = "PRINTING"; after(20_000, () => finish({ ok: false, printed: "UNCERTAIN", message: "The printer stopped accepting data." })); socket.write(bytes, () => { phase = "CONFIRMING"; socket.write(Uint8Array.of(0x10, 0x04, 0x04)); after(ANSWER_MS, () => finish({ ok: true, message: "Sent. This printer does not say whether it printed." })); }); };
    after(CONNECT_MS, () => finish({ ok: false, printed: "NOTHING", message: "The printer does not answer. Check its power, cable and address." }));
    // Paper status is asked for before and after, so an empty roll is noticed while nothing is lost.
    socket.on("connect", () => { phase = "ASKING"; socket.write(Uint8Array.of(0x10, 0x04, 0x04)); after(400, print); });
    socket.on("data", (data) => {
      answers = true;
      const outOfPaper = (data[data.length - 1] & 0x60) !== 0;
      if (phase === "ASKING") return outOfPaper ? finish({ ok: false, printed: "NOTHING", message: "The printer is out of paper." }) : print();
      if (phase === "CONFIRMING") finish(outOfPaper ? { ok: false, printed: "UNCERTAIN", message: "The printer ran out of paper while printing." } : { ok: true, message: null });
    });
    socket.on("error", (error) => finish({ ok: false, printed: phase === "CONNECTING" || phase === "ASKING" ? "NOTHING" : "UNCERTAIN", message: phase === "CONNECTING" ? "The printer cannot be reached. Check its power, cable and address." : `The connection to the printer broke (${(error as NodeJS.ErrnoException).code ?? "error"}).` }));
    // A printer that does answer, and then leaves without confirming, may have printed nothing.
    socket.on("close", () => finish(phase === "CONFIRMING" && !answers ? { ok: true, message: "Sent. This printer does not say whether it printed." } : { ok: false, printed: phase === "PRINTING" || phase === "CONFIRMING" ? "UNCERTAIN" : "NOTHING", message: "The printer closed the connection." }));
  });
}

const SPOOL_SCRIPT = `param([string]$Printer, [string]$File)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class RawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public class DocInfo { public string Name; public string Output; public string Type; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool OpenPrinter(string name, out IntPtr printer, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr printer);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern int StartDocPrinter(IntPtr printer, int level, [In] DocInfo info);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr printer);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr printer, byte[] data, int count, out int written);
  public static string Send(string name, byte[] data) {
    IntPtr printer; if (!OpenPrinter(name, out printer, IntPtr.Zero)) return "NOTHING:" + Marshal.GetLastWin32Error();
    try {
      if (StartDocPrinter(printer, 1, new DocInfo { Name = "TableOS", Type = "RAW" }) == 0) return "NOTHING:" + Marshal.GetLastWin32Error();
      int written; bool ok = WritePrinter(printer, data, data.Length, out written) && written == data.Length; int code = Marshal.GetLastWin32Error(); EndDocPrinter(printer);
      return ok ? "OK" : "UNCERTAIN:" + code;
    } finally { ClosePrinter(printer); }
  }
}
'@
[RawPrinter]::Send($Printer, [IO.File]::ReadAllBytes($File))`;

export function powershell(args: string[], input?: string, timeoutMs = 20_000): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args], { windowsHide: true, env: shellEnv() });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill(); fail(new Error("Windows did not answer in time.")); }, timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => { clearTimeout(timer); fail(e); });
    child.on("close", (code) => { clearTimeout(timer); if (code === 0) done(out.trim()); else fail(new Error(err.trim().split("\n")[0] || `Windows reported error ${code}.`)); });
    child.stdin.end(input ?? "");
  });
}

/** Names of the printers that are set up in Windows on this computer. */
export const windowsPrinters = async () => process.platform !== "win32" ? [] : (await powershell(["-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-CimInstance Win32_Printer).Name"]).catch(() => "")).split(/\r?\n/).filter(Boolean);

async function toWindows({ target }: Printer, bytes: Uint8Array, folder: string): Promise<Outcome> {
  if (process.platform !== "win32") return { ok: false, printed: "NOTHING", message: "Windows printers need a Hub on a Windows computer." };
  const script = join(folder, "print.ps1"), file = join(folder, `print-${randomUUID()}.bin`);
  try {
    writeFileSync(script, SPOOL_SCRIPT);
    writeFileSync(file, bytes);
    const answer = await powershell(["-File", script, "-Printer", target, "-File", file]);
    if (answer === "OK") return { ok: true, message: "Handed to Windows, which prints it." };
    return { ok: false, printed: answer.startsWith("NOTHING") ? "NOTHING" : "UNCERTAIN", message: `Windows did not accept this for the printer “${target}” (${answer}).` };
  } catch (error) {
    return { ok: false, printed: "UNCERTAIN", message: (error as Error).message };
  } finally {
    rmSync(file, { force: true });
  }
}

/** Prints each ticket and receipt once. A job has a name that says what it is, so asking twice does not print twice. */
export class Printers extends EventEmitter<{ jobs: [PrintJob[]] }> {
  private busy = new Set<string>();
  private timer: NodeJS.Timeout | undefined;

  constructor(private store: Store, private engine: Engine, private folder: string) {
    super();
    // The Hub stopped while these were being sent: the paper may or may not have come out.
    store.run("UPDATE jobs SET status = 'UNCERTAIN' WHERE status = 'SENDING'");
    engine.on("order", (order) => this.ticket(order));
    // The power may have gone between accepting an order and writing its ticket. A ticket that exists is not made again.
    for (const order of engine.openOrders()) if (!order.cloudId && order.status === "APPROVED") this.ticket(order);
  }

  private time = () => new Date().toLocaleString("en-GB", { timeZone: this.engine.setup?.till.restaurant.timezone, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  list() { return this.store.list<Printer>("printers"); }
  private get(id: string) { const printer = this.store.find<Printer>("printers", id); if (!printer) throw new Problem("NOT_FOUND", "This printer is no longer set up."); return printer; }
  save(input: Omit<Printer, "id"> & { id?: string }) {
    if (input.kind === "NETWORK" && !isPrivateName(input.target)) throw new Problem("BAD_ADDRESS", "Enter the printer's address in your own network, for example 192.168.1.50.");
    const printer = { ...input, id: input.id ?? randomUUID() };
    this.store.put("printers", printer);
    this.store.log("PRINTER", `Printer ${printer.name} was saved`);
    this.run();
    return printer;
  }
  remove(id: string) { this.store.remove("printers", id); }

  jobs(limit = 60): PrintJob[] { return this.store.all<{ data: string; status: string }>("SELECT data, status FROM jobs ORDER BY created_at DESC LIMIT ?", limit).map(this.show); }
  private show = (row: { data: string; status: string }): PrintJob => { const { bytes, ...job } = JSON.parse(row.data) as Stored; void bytes; return { ...job, status: row.status as PrintJob["status"] }; };
  private job(id: string) { const row = this.store.get<{ data: string; status: string }>("SELECT data, status FROM jobs WHERE id = ?", id); if (!row) throw new Problem("NOT_FOUND", "This print job is no longer there."); return row; }

  private add(key: string, printer: Printer, job: Pick<Stored, "title" | "kind" | "byName" | "copyOf">, bytes: Uint8Array): PrintJob {
    const known = this.store.get<{ data: string; status: string }>("SELECT data, status FROM jobs WHERE key = ?", key);
    if (known) return this.show(known);
    const stored: Stored = { ...job, id: randomUUID(), printerId: printer.id, printer: printer.name, attempts: 0, message: null, createdAt: new Date().toISOString(), doneAt: null, bytes: Buffer.from(bytes).toString("base64") };
    this.store.run("INSERT INTO jobs (id, key, status, created_at, data) VALUES (?, ?, 'QUEUED', ?, ?)", stored.id, key, Date.now(), JSON.stringify(stored));
    queueMicrotask(() => this.run());
    return this.show({ data: JSON.stringify(stored), status: "QUEUED" });
  }

  /** A ticket for each station that has a printer. `again` is a marked copy that somebody asked for. */
  ticket(order: BoardOrder, again: { op: string; byName: string } | null = null, only?: string | null): PrintJob[] {
    const stations = this.engine.setup?.stations ?? [];
    const parts = ticketsOf(order, stations);
    return parts.flatMap((part) => this.list().filter((p) => p.enabled && (only ? p.id === only : p.stations.includes(part.key) || p.stations.includes("ALL"))).map((printer) => {
      const key = `ticket:${order.id}:${part.key}:${printer.id}`;
      const others = parts.filter((p) => p !== part).map((p) => stationName(p.station));
      return this.add(again ? `${key}:${again.op}` : key, printer, { title: `${labelOf(order)} · ${stationName(part.station)}`, kind: "ticket", byName: again?.byName ?? order.takenBy ?? "", copyOf: again ? key : null }, ticketBytes(part.order, part.station, printer, { copy: !!again, others, time: this.time() }));
    }));
  }

  receipt(op: string, slip: SlipData, byName: string, { saleId, printerId, again }: { saleId?: string | null; printerId?: string | null; again: boolean }): PrintJob[] {
    const printer = printerId ? this.get(printerId) : this.list().find((p) => p.enabled && p.receipts);
    if (!printer) throw new Problem("NO_PRINTER", "No receipt printer is set up on the Local Hub.");
    const key = `receipt:${saleId ?? op}`;
    return [this.add(again ? `${key}:${op}` : key, printer, { title: slip.provisional ?? slip.receiptNumber ?? slip.orderNumber, kind: "receipt", byName, copyOf: again ? key : null }, receiptBytes(slip, printer, again))];
  }
  test(id: string, byName: string) { const printer = this.get(id); return this.add(`test:${randomUUID()}`, printer, { title: "Test print", kind: "test", byName, copyOf: null }, testBytes(printer.name, printer, this.time())); }

  /** Somebody looked at the printer and wants it printed again. */
  retry(id: string, byName: string): PrintJob {
    const row = this.job(id);
    if (row.status !== "FAILED" && row.status !== "UNCERTAIN") return this.show(row);
    const stored = JSON.parse(row.data) as Stored;
    this.store.run("UPDATE jobs SET status = 'QUEUED', next_try = 0, data = ? WHERE id = ?", JSON.stringify({ ...stored, attempts: 0, byName, bytes: row.status === "UNCERTAIN" ? marked(stored.bytes) : stored.bytes }), id);
    this.store.log("PRINTER", `${byName} printed ${stored.title} again`);
    this.run();
    return this.show(this.job(id));
  }
  problems() { return this.store.get<{ n: number }>("SELECT COUNT(*) AS n FROM jobs WHERE status IN ('FAILED', 'UNCERTAIN') AND created_at > ?", Date.now() - 86_400_000)!.n; }

  /** Works through each printer's queue in order. One printer that is off does not hold up the others. */
  run() {
    clearTimeout(this.timer);
    for (const printer of this.list()) if (printer.enabled && !this.busy.has(printer.id)) { this.busy.add(printer.id); void this.work(printer).catch((e) => this.store.log("ERROR", `Printing: ${(e as Error).message}`)).finally(() => this.busy.delete(printer.id)); }
  }
  private async work(printer: Printer) {
    for (;;) {
      const row = this.store.all<{ id: string; data: string; next_try: number }>("SELECT id, data, next_try FROM jobs WHERE status = 'QUEUED' ORDER BY created_at, rowid").find((r) => (JSON.parse(r.data) as Stored).printerId === printer.id);
      if (!row) return;
      if (row.next_try > Date.now()) { this.timer = setTimeout(() => this.run(), row.next_try - Date.now() + 50); this.timer.unref(); return; }
      const job = JSON.parse(row.data) as Stored;
      this.store.run("UPDATE jobs SET status = 'SENDING' WHERE id = ?", row.id);
      const bytes = Buffer.from(job.bytes, "base64");
      const outcome = printer.kind === "NETWORK" ? await toNetwork(printer, bytes) : await toWindows(printer, bytes, this.folder);
      const attempts = job.attempts + 1;
      const status = outcome.ok ? "DONE" : outcome.printed === "UNCERTAIN" ? "UNCERTAIN" : attempts >= MAX_TRIES ? "FAILED" : "QUEUED";
      this.store.run("UPDATE jobs SET status = ?, next_try = ?, data = ? WHERE id = ?", status, status === "QUEUED" ? Date.now() + 2000 * 2 ** attempts : 0, JSON.stringify({ ...job, attempts, message: outcome.message, doneAt: outcome.ok ? new Date().toISOString() : null }), row.id);
      if (!outcome.ok) this.store.log("PRINTER", `${printer.name}: ${outcome.message} (${job.title})`);
      this.emit("jobs", this.jobs());
    }
  }
  stop() { clearTimeout(this.timer); }
}
