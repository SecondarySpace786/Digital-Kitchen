import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { Console } from "./console";
import { Hub, readConfig, VERSION } from "./hub";
import { powershell } from "./printers";
import { DamagedDatabaseError } from "./store";
import { DAMAGED, Notes, startProblem, supervise } from "./supervisor";

const args = process.argv.slice(2);
const command = args[0] ?? "start";
const flag = (name: string) => { const at = args.indexOf(`--${name}`); return at < 0 ? undefined : args[at + 1]; };
const folder = resolve(flag("data") ?? process.env.TABLEOS_HUB_DATA ?? join(process.env.LOCALAPPDATA ?? process.env.HOME ?? ".", "TableOS Local Hub", "data"));
const notes = new Notes(folder);
const consoleUrl = () => `http://127.0.0.1:${readConfig(folder).consolePort}`;

interface State { folder: string; status: { name: string; version: string; addresses: string[]; port: number; cloud: { state: string; pending: number; review: number }; devices: { online: number; total: number } }; paired: { restaurant: string } | null }
const ask = <T = unknown>(action: string, limit = 4000) => fetch(`${consoleUrl()}/api/${action}`, { method: "POST", headers: { "x-tableos-console": "1" }, signal: AbortSignal.timeout(limit) }).then(async (r) => { const data = await r.json(); if (!r.ok) throw new Error(data.error); return data as T; });
/** The Hub of this folder. One that somebody runs under another Windows account is none of our business. */
const running = async () => { const state = await ask<State>("state").catch(() => null); return state && resolve(state.folder) === folder ? state : null; };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The Hub itself. It ends with a code that tells the supervisor whether to start it again. */
async function run() {
  let leaving = false;
  const failed = (error: unknown): never => {
    const config = (() => { try { return readConfig(folder); } catch { return { port: 0, consolePort: 0 }; } })();
    notes.problem = startProblem(error, config.port, config.consolePort);
    notes.write(`Could not start: ${notes.problem}`);
    console.error(notes.problem);
    process.exit(error instanceof DamagedDatabaseError ? DAMAGED : 1);
  };
  const hub = await Hub.start(folder).catch(failed);
  const leave = (code: number) => {
    if (leaving) return;
    leaving = true;
    setTimeout(() => process.exit(code), 8000).unref();
    page.close();
    void hub.stop().catch(() => {}).finally(() => process.exit(code));
  };
  const page = new Console(hub, leave);
  await page.listen(hub.config.consolePort).catch(failed);
  notes.problem = null;
  for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"] as const) process.on(signal, () => leave(0));
  process.on("uncaughtException", (error) => { notes.write(`Crashed: ${error.stack}`); process.exit(1); });
  process.on("unhandledRejection", (error) => notes.write(`Ignored: ${(error as Error)?.stack ?? error}`));
  console.log(`TableOS Local Hub ${VERSION} is running. Open ${consoleUrl()} on this computer.`);
}

const runOnce = () => new Promise<number>((done) => spawn(process.execPath, [...process.execArgv, process.argv[1], "run", "--data", folder], { stdio: "ignore", windowsHide: true }).on("close", (code) => done(code ?? 1)).on("error", () => done(1)));

async function restore() {
  if (await running()) throw new Error("Stop the Hub first, or restore from its page.");
  const { readFileSync } = await import("node:fs");
  const { restoreFiles } = await import("./backup");
  const { SecretFile } = await import("./secrets");
  const done = restoreFiles(folder, readFileSync(resolve(flag("file") ?? "")), flag("code") ?? "", (secrets) => new SecretFile(folder).write(secrets));
  console.log(`Restored the backup of ${done.createdAt}. The data from before was kept in ${folder}.`);
}

const notRunning = () => `The Local Hub did not start. ${notes.problem ?? `See ${notes.logFile}`}`;
/** Opened from the Start menu there is no window to read, so the reason is shown in one. */
const tell = (text: string) => powershell(["-Command", "Add-Type -AssemblyName System.Windows.Forms; [void][Windows.Forms.MessageBox]::Show([Console]::In.ReadToEnd(), 'TableOS Local Hub')"], text, 10 * 60_000);

async function start() {
  if (await running()) return true;
  notes.problem = null;
  spawn(process.execPath, [...process.execArgv, process.argv[1], "supervise", "--data", folder], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  for (let i = 0; i < 40; i++) { if (await running()) return true; if (notes.problem) break; await wait(500); }
  return false;
}

const commands: Record<string, () => Promise<void>> = {
  run, restore,
  supervise: () => supervise(notes, runOnce),
  start: async () => { console.log((await start()) ? `The Local Hub is running. Open ${consoleUrl()}` : notRunning()); },
  /** What the Start menu does: start the Hub if needed, then show its page. */
  open: async () => {
    const isUp = await start();
    if (process.platform !== "win32") return console.log(isUp ? consoleUrl() : notRunning());
    if (isUp) spawn("explorer.exe", [consoleUrl()], { detached: true, stdio: "ignore" }).unref();
    else await tell(notRunning());
  },
  stop: async () => {
    notes.askToStop();
    console.log((await running()) ? (await ask("stop"), "The Local Hub is stopping.") : "The Local Hub is not running.");
  },
  restart: async () => {
    if (await running()) { await ask("restart"); return console.log("The Local Hub is starting again."); }
    console.log((await start()) ? "The Local Hub was started." : notRunning());
  },
  backup: async () => { if (!(await running())) throw new Error("The Local Hub is not running."); await ask("backup", 60_000); console.log("Backed up."); },
  status: async () => {
    const state = await running();
    if (!state) return console.log(`The Local Hub is not running.${notes.problem ? ` ${notes.problem}` : ""}`);
    const { status, paired } = state;
    console.log([`${status.name} ${status.version}${paired ? ` for ${paired.restaurant}` : ", not connected to a restaurant yet"}`, `Address: https://${status.addresses[0]}:${status.port}`, `Cloud: ${status.cloud.state}, waiting: ${status.cloud.pending}, to review: ${status.cloud.review}`, `Devices: ${status.devices.online} of ${status.devices.total} connected`].join("\n"));
  },
  version: async () => console.log(VERSION),
};

void (commands[command] ?? (async () => { console.log(`Commands: ${Object.keys(commands).join(", ")}`); process.exitCode = 2; }))().catch((error: Error) => { console.error(error.message); process.exit(1); });
