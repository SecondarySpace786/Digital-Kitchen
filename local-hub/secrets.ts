import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Identity } from "./certificate";
import { shellEnv } from "./shell";

export interface Secrets {
  hubId: string;
  cloudUrl: string;
  origins: string[];
  restaurantId: string;
  restaurantName: string;
  token: string;
  authority: Identity;
  /** Opens the backups on another computer. Shown to the owner once, and again in the console on this computer. */
  recoveryCode: string;
}

/** Windows ties the file to this person's account on this computer, so a copied file is worth nothing. */
function windows(action: "Protect" | "Unprotect", input: string) {
  const script = `Add-Type -AssemblyName System.Security; $in = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${action}($in, $null, 'CurrentUser'))`;
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { input, encoding: "utf8", windowsHide: true, timeout: 30_000, env: shellEnv() });
  if (result.status !== 0 || !result.stdout.trim()) throw new Error(`Windows could not ${action === "Protect" ? "protect" : "open"} the Hub's identity. It can only be opened by the Windows account that made it.`);
  return result.stdout.trim();
}

/** Writes beside the file and swaps, so a power cut leaves either the old or the new one. */
export function writeSafely(path: string, content: string | Buffer, mode = 0o600) {
  writeFileSync(`${path}.new`, content, { mode, flush: true });
  renameSync(`${path}.new`, path);
}

export class SecretFile {
  private path: string;
  constructor(folder: string) { this.path = join(folder, "identity.dat"); }
  read(): Secrets | null {
    if (!existsSync(this.path)) return null;
    const [kind, body] = readFileSync(this.path, "utf8").split(":");
    return JSON.parse(Buffer.from(kind === "dpapi" ? windows("Unprotect", body) : body, "base64").toString("utf8")) as Secrets;
  }
  write(secrets: Secrets) {
    const body = Buffer.from(JSON.stringify(secrets)).toString("base64");
    writeSafely(this.path, process.platform === "win32" ? `dpapi:${windows("Protect", body)}` : `plain:${body}`);
  }
}
