import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { Console } from "./console";
import { Hub, readConfig, VERSION } from "./hub";
import { DamagedDatabaseError } from "./store";

const RESTART = 75;
const DAMAGED = 70;
const args = process.argv.slice(2);
const command = args[0] ?? "start";
const flag = (name: string) => { const at = args.indexOf(`--${name}`); return at < 0 ? undefined : args[at + 1]; };
const folder = resolve(flag("data") ?? process.env.TABLEOS_HUB_DATA ?? join(process.env.LOCALAPPDATA ?? process.env.HOME ?? ".", "TableOS Local Hub", "data"));
const consoleUrl = () => `http://127.0.0.1:${readConfig(folder).consolePort}`;

const ask = (action: string) => fetch(`${consoleUrl()}/api/${action}`, { method: "POST", headers: { "x-tableos-console": "1" }, signal: AbortSignal.timeout(4000) }).then((r) => r.json() as Promise<Record<string, unknown>>);
const isRunning = () => ask("state").then(() => true, () => false);
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

function note(text: string) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "hub.log");
  if (existsSync(file) && statSync(file).size > 2_000_000) renameSync(file, join(folder, "hub.old.log"));
  appendFileSync(file, `${new Date().toISOString()} ${text}\n`);
}

/** The Hub itself. It ends with a code that tells the supervisor whether to start it again. */
async function run() {
  let leaving = false;
  const hub = await Hub.start(folder).catch((error: unknown) => {
    note(`Could not start: ${(error as Error).message}`);
    console.error((error as Error).message);
    process.exit(error instanceof DamagedDatabaseError ? DAMAGED : 1);
  });
  const leave = (code: number) => {
    if (leaving) return;
    leaving = true;
    setTimeout(() => process.exit(code), 8000).unref();
    page.close();
    void hub.stop().catch(() => {}).finally(() => process.exit(code));
  };
  const page = new Console(hub, leave);
  await page.listen(hub.config.consolePort);
  for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"] as const) process.on(signal, () => leave(0));
  process.on("uncaughtException", (error) => { note(`Crashed: ${error.stack}`); process.exit(1); });
  process.on("unhandledRejection", (error) => note(`Ignored: ${(error as Error)?.stack ?? error}`));
  console.log(`TableOS Local Hub ${VERSION} is running. Open ${consoleUrl()} on this computer.`);
}

/** Starts the Hub again when it stops by mistake, more slowly each time if it keeps failing. */
async function supervise() {
  for (let failures = 0; ; ) {
    const started = Date.now();
    const code = await new Promise<number>((done) => spawn(process.execPath, [...process.execArgv, process.argv[1], "run", "--data", folder], { stdio: "ignore", windowsHide: true }).on("close", (c) => done(c ?? 1)).on("error", () => done(1)));
    if (code === 0) return;
    if (code === DAMAGED) { note("The data file is damaged. Nothing was changed. Restore a backup with: restore --file <backup> --code <recovery code>"); return; }
    if (code === RESTART) { failures = 0; continue; }
    failures = Date.now() - started > 60_000 ? 1 : failures + 1;
    note(`Stopped with code ${code}. Starting again (${failures}).`);
    await wait(Math.min(1000 * 2 ** (failures - 1), 60_000));
  }
}

async function restore() {
  if (await isRunning()) throw new Error("Stop the Hub first, or restore from its page.");
  const { readFileSync } = await import("node:fs");
  const { restoreFiles } = await import("./backup");
  const { SecretFile } = await import("./secrets");
  const done = restoreFiles(folder, readFileSync(resolve(flag("file") ?? "")), flag("code") ?? "", (secrets) => new SecretFile(folder).write(secrets));
  console.log(`Restored the backup of ${done.createdAt}. The data from before was kept in ${folder}.`);
}

const commands: Record<string, () => Promise<void>> = {
  run, supervise, restore,
  start: async () => {
    if (!(await isRunning())) {
      spawn(process.execPath, [...process.execArgv, process.argv[1], "supervise", "--data", folder], { detached: true, stdio: "ignore", windowsHide: true }).unref();
      for (let i = 0; i < 40 && !(await isRunning()); i++) await wait(500);
    }
    console.log((await isRunning()) ? `The Local Hub is running. Open ${consoleUrl()}` : `The Local Hub did not start. See ${join(folder, "hub.log")}`);
  },
  /** What the Start menu does: start the Hub if needed, then show its page. */
  open: async () => {
    await commands.start();
    if (process.platform === "win32" && (await isRunning())) spawn("explorer.exe", [consoleUrl()], { detached: true, stdio: "ignore" }).unref();
  },
  stop: async () => { console.log((await isRunning()) ? (await ask("stop"), "The Local Hub is stopping.") : "The Local Hub is not running."); },
  restart: async () => { console.log((await isRunning()) ? (await ask("restart"), "The Local Hub is starting again.") : "The Local Hub is not running."); },
  status: async () => {
    if (!(await isRunning())) return void console.log("The Local Hub is not running.");
    const { status, paired } = (await ask("state")) as { status: { name: string; version: string; addresses: string[]; port: number; cloud: { state: string; pending: number; review: number }; devices: { online: number; total: number } }; paired: { restaurant: string } | null };
    console.log([`${status.name} ${status.version}${paired ? ` for ${paired.restaurant}` : ", not connected to a restaurant yet"}`, `Address: https://${status.addresses[0]}:${status.port}`, `Cloud: ${status.cloud.state}, waiting: ${status.cloud.pending}, to review: ${status.cloud.review}`, `Devices: ${status.devices.online} of ${status.devices.total} connected`].join("\n"));
  },
  version: async () => console.log(VERSION),
};

void (commands[command] ?? (async () => { console.log(`Commands: ${Object.keys(commands).join(", ")}`); process.exitCode = 2; }))().catch((error: Error) => { console.error(error.message); process.exit(1); });
