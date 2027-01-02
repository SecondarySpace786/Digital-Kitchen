import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { bundleHub } from "./bundle.mjs";

/** Builds the Windows setup file of the Local Hub: pnpm hub:package [--node C:\path\node.exe] [--license C:\path\LICENSE] */

const NODE_VERSION = "24.16.0";
const out = resolve("dist/local-hub");
const files = join(out, "files");
const given = (name) => { const at = process.argv.indexOf(name); return at < 0 ? null : resolve(process.argv[at + 1]); };
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex").toUpperCase();
const VERSION = /version: "([\d.]+)"/.exec(readFileSync("lib/local-hub/release.ts", "utf8"))[1];

/** The program from nodejs.org, compared with the checksums published beside it. */
async function officialNode() {
  const target = join(out, "cache", `node-${NODE_VERSION}.exe`);
  const base = `https://nodejs.org/dist/v${NODE_VERSION}`;
  const sums = await (await fetch(`${base}/SHASUMS256.txt`)).text();
  const expected = /^([0-9a-f]{64})\s+win-x64\/node\.exe$/m.exec(sums)?.[1].toUpperCase();
  if (!expected) throw new Error(`No checksum for Node.js ${NODE_VERSION} was found.`);
  if (!existsSync(target) || sha256(target) !== expected) {
    mkdirSync(join(out, "cache"), { recursive: true });
    const response = await fetch(`${base}/win-x64/node.exe`);
    if (!response.ok) throw new Error(`Node.js could not be downloaded (${response.status}).`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(`${target}.part`));
    if (sha256(`${target}.part`) !== expected) throw new Error("The downloaded Node.js does not match its published checksum.");
    renameSync(`${target}.part`, target);
  }
  return target;
}

const officialLicense = () => fetch(`https://raw.githubusercontent.com/nodejs/node/v${NODE_VERSION}/LICENSE`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`The license of Node.js could not be loaded (${r.status}).`))));

const node = given("--node") ?? await officialNode();
const license = given("--license") ? readFileSync(given("--license"), "utf8") : await officialLicense();
rmSync(files, { recursive: true, force: true });
mkdirSync(files, { recursive: true });
await bundleHub(join(files, "hub.cjs"));
copyFileSync(node, join(files, "node.exe"));
for (const name of ["install.ps1", "uninstall.ps1", "README.txt", "TableOS Local Hub.cmd"]) writeFileSync(join(files, name), readFileSync(join("local-hub/windows", name), "utf8").replace(/\r?\n/g, "\r\n"));
writeFileSync(join(files, "LICENSE-node.txt"), license);
const names = ["node.exe", "hub.cjs", "install.ps1", "uninstall.ps1", "README.txt", "TableOS Local Hub.cmd", "LICENSE-node.txt"];
writeFileSync(join(files, "files.sha256"), names.filter((n) => n !== "install.ps1").map((n) => `${sha256(join(files, n))}  ${n}\r\n`).join(""));
names.push("files.sha256");

if (process.platform !== "win32") {
  console.log(`The files are in ${files}. The setup file itself can only be made on Windows.`);
} else {
  // IExpress is part of Windows. It wants short names without spaces, so it works in a folder of its own.
  const work = mkdtempSync(join(tmpdir(), "hub-setup-"));
  const setup = join(out, `TableOS-Local-Hub-Setup-${VERSION}.exe`);
  const made = join(work, "setup.exe");
  const sed = join(work, "setup.sed");
  writeFileSync(sed, [
    "[Version]", "Class=IEXPRESS", "SEDVersion=3", "[Options]", "PackagePurpose=InstallApp", "ShowInstallProgramWindow=1", "HideExtractAnimation=0", "UseLongFileName=1", "InsideCompressed=0", "CAB_FixedSize=0", "CAB_ResvCodeSigning=6144", "RebootMode=N",
    "InstallPrompt=", "DisplayLicense=", "FinishMessage=", `TargetName=${made}`, "FriendlyName=TableOS Local Hub", "AppLaunched=powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File install.ps1", "PostInstallCmd=<None>", "AdminQuietInstCmd=", "UserQuietInstCmd=", "SourceFiles=SourceFiles",
    "[Strings]", ...names.map((n, i) => `FILE${i}="${n}"`), "[SourceFiles]", `SourceFiles0=${files}\\`, "[SourceFiles0]", ...names.map((_, i) => `%FILE${i}%=`), "",
  ].join("\r\n"), "latin1");
  spawnSync("iexpress.exe", ["/N", "/Q", sed], { stdio: "inherit", timeout: 600_000 });
  if (!existsSync(made)) throw new Error(`Windows could not make the setup file. The same files are in ${files}: run install.ps1 there.`);
  copyFileSync(made, setup);
  rmSync(work, { recursive: true, force: true });
  writeFileSync(`${setup}.sha256`, `${sha256(setup)}  ${setup.split(/[\\/]/).at(-1)}\r\n`);
  console.log(`${setup} (${(statSync(setup).size / 1e6).toFixed(0)} MB)\nSHA-256 ${sha256(setup)}\nIt is not signed. Sign it with your own code-signing certificate before you publish it, or Windows warns about an unknown publisher.`);
}
