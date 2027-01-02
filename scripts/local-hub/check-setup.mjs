import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** Installs, updates, breaks and removes the packaged Hub in throwaway folders: pnpm hub:check [--from folder-of-an-older-setup]. It makes no shortcut, autostart or firewall rule. */

const fresh = resolve("dist/local-hub/files");
const at = process.argv.indexOf("--from");
const older = at < 0 ? null : resolve(process.argv[at + 1]);
if (process.platform !== "win32" || !existsSync(join(fresh, "hub.cjs"))) throw new Error("Run pnpm hub:package on Windows first.");

const root = mkdtempSync(join(tmpdir(), "hub-check-"));
const NEW = /version: "([\d.]+)"/.exec(readFileSync("lib/local-hub/release.ts", "utf8"))[1];
const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${detail}`}`); };
const execute = (program, args, env = {}) => new Promise((done) => {
  const child = spawn(program, args, { env: { ...process.env, ...env }, windowsHide: true });
  let out = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => (out += d));
  // The Hub goes on after the setup ends and keeps the pipes, so "exit" is what counts.
  child.on("exit", (code) => setTimeout(() => done({ code, out: out.trim() }), 200));
});
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex").toUpperCase();

/** A setup folder that differs from the real one. The large program is linked instead of copied. */
function variant(name, change) {
  const folder = join(root, name);
  mkdirSync(folder);
  for (const file of readdirSync(fresh)) if (file === "node.exe") { try { linkSync(join(fresh, file), join(folder, file)); } catch { copyFileSync(join(fresh, file), join(folder, file)); } } else copyFileSync(join(fresh, file), join(folder, file));
  change(folder);
  return folder;
}

class Place {
  constructor(name, port) {
    this.folder = join(root, name); this.data = join(this.folder, "data"); this.app = join(this.folder, "app"); this.port = port;
    mkdirSync(this.data, { recursive: true });
    writeFileSync(join(this.data, "config.json"), JSON.stringify({ port, consolePort: port + 1 }));
  }
  setup(source, ...more) { return execute("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(source, "install.ps1"), "-Quiet", "-NoShortcuts", "-Folder", this.folder, ...more]); }
  hub(command) { return execute(join(this.app, "node.exe"), ["--no-warnings", join(this.app, "hub.cjs"), command], { TABLEOS_HUB_DATA: this.data }); }
  remove() { return execute("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(this.app, "uninstall.ps1"), "-Quiet", "-Folder", this.folder]); }
  state() { return fetch(`http://127.0.0.1:${this.port + 1}/api/state`, { method: "POST", headers: { "x-tableos-console": "1" }, signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => null); }
  /** The oldest entry of the log lives in the data file, so it shows whether that file is still the same one. */
  async identity() { return (await this.state())?.logs?.at(-1)?.at ?? null; }
  leftovers() { return ["app.new", "app.old"].filter((n) => existsSync(join(this.folder, n))); }
}
/** Holds a file the way a virus scanner or an editor does: others may read it, nobody may move it. */
async function locked(file, work) {
  const holder = spawn("powershell.exe", ["-NoProfile", "-Command", "$f = [IO.File]::Open($env:HELD, 'Open', 'Read', 'Read'); 'held'; [void][Console]::In.ReadLine()"], { env: { ...process.env, HELD: file }, windowsHide: true });
  await new Promise((done) => holder.stdout.once("data", done));
  try { return await work(); } finally { holder.stdin.end("\n"); await new Promise((done) => holder.once("exit", done)); }
}

async function updates() {
  const place = new Place("Café Hub", 17443);
  const first = await place.setup(older ?? fresh);
  const was = await place.state();
  check("a fresh installation starts, also in a folder with a space and an accent", first.code === 0 && was !== null, first.out);
  const identity = await place.identity();
  const update = await place.setup(fresh);
  const now = await place.state();
  check(`an update from ${was?.status.version} leaves ${NEW} running`, update.code === 0 && now?.status.version === NEW, update.out);
  check("the identity and settings are kept", identity !== null && (await place.identity()) === identity);
  check("the update leaves nothing behind", place.leftovers().length === 0, place.leftovers().join());

  const old = variant("old", (folder) => {
    const text = readFileSync(join(folder, "hub.cjs"), "utf8").replaceAll(`version: "${NEW}"`, 'version: "0.9.0"');
    writeFileSync(join(folder, "hub.cjs"), text);
    writeFileSync(join(folder, "files.sha256"), readFileSync(join(folder, "files.sha256"), "utf8").replace(/^[0-9A-F]+(?= {2}hub\.cjs)/m, sha256(join(folder, "hub.cjs"))));
  });
  const back = await place.setup(old);
  check("an older setup is refused and the Hub goes on", back.code === 1 && /older version/.test(back.out) && (await place.state())?.status.version === NEW, back.out);
  const broken = await place.setup(variant("broken", (folder) => writeFileSync(join(folder, "README.txt"), "changed")));
  check("a damaged setup is refused and the Hub goes on", broken.code === 1 && /damaged/.test(broken.out) && (await place.state()) !== null, broken.out);

  const kept = await place.identity();
  const gone = await place.remove();
  check("removing keeps the data and takes the program", gone.code === 0 && !existsSync(place.app) && existsSync(join(place.data, "hub.db")) && (await place.state()) === null, gone.out);
  const again = await place.setup(fresh);
  check("installing again continues with the same data", again.code === 0 && (await place.identity()) === kept, again.out);
  await place.remove();
}

async function troubles() {
  const place = new Place("trouble", 17543);
  await place.setup(fresh);
  const held = await locked(join(place.app, "README.txt"), () => place.setup(fresh));
  check("an update that Windows blocks is undone and the Hub runs again", held.code === 1 && place.leftovers().length === 0 && (await place.state()) !== null, held.out);

  await place.hub("stop");
  for (let i = 0; i < 30 && (await place.state()); i++) await new Promise((done) => setTimeout(done, 300));
  renameSync(place.app, join(place.folder, "app.old"));
  const resumed = await place.setup(fresh);
  check("an update that was cut off is finished by the next one", resumed.code === 0 && place.leftovers().length === 0 && (await place.state()) !== null, resumed.out);

  await place.hub("stop");
  for (let i = 0; i < 30 && (await place.state()); i++) await new Promise((done) => setTimeout(done, 300));
  const other = createServer().listen(place.port, "0.0.0.0");
  await new Promise((done) => other.once("listening", done));
  const blocked = await place.hub("start");
  check("a port in use is named as the reason", /Another program/.test(blocked.out), blocked.out);
  const during = await place.setup(fresh, "-NoStart");
  check("an update works while the Hub cannot start", during.code === 0, during.out);
  await new Promise((done) => other.close(done));
  check("and it starts once the port is free", /is running/.test((await place.hub("start")).out));

  const stuck = await locked(join(place.app, "hub.cjs"), () => place.remove());
  check("a removal that Windows blocks says so and keeps the data", stuck.code === 1 && /not removed completely/.test(stuck.out) && existsSync(join(place.data, "hub.db")), stuck.out);
  check("and can be repeated", (await place.remove()).code === 0 && !existsSync(place.app));
}

try { await Promise.all([updates(), troubles()]); } finally {
  await new Promise((done) => setTimeout(done, 1000));
  try { rmSync(root, { recursive: true, force: true, maxRetries: 5 }); } catch { console.log(`Left behind: ${root}`); }
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
