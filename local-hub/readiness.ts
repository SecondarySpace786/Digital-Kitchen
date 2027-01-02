import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { hasAutostart } from "./autostart";
import { powershell } from "./printers";
import { Problem } from "./problem";

/** One thing about this computer that decides whether the Hub is there when it is needed. */
export interface Check { id: "network" | "firewall" | "sleep" | "autostart" | "trust" | "backup"; ok: boolean | null; title: string; advice: string | null }
/** Facts from Windows. Null means that Windows did not say. */
export interface Facts { networks: string[] | null; firewall: boolean | null; sleepSeconds: number | null; trusted: boolean | null; account: string | null }

const thumbprint = (certificate: string) => createHash("sha1").update(Buffer.from(certificate.replace(/-----[^-]+-----|\s/g, ""), "base64")).digest("hex").toUpperCase();

/** Read only. Every line works without an administrator, and in every language of Windows. */
const LOOK = `$ErrorActionPreference = 'SilentlyContinue'
$mark, $program = [Console]::In.ReadToEnd().Trim() -split '\\|', 2
$sleep = $null
$values = @([regex]::Matches((powercfg /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE | Out-String), '0x[0-9a-fA-F]{8}') | ForEach-Object { [Convert]::ToInt64($_.Value, 16) })
if ($values.Count -ge 2) { $sleep = $values[$values.Count - 2] }
$rules = @((New-Object -ComObject HNetCfg.FwPolicy2).Rules | Where-Object { $_.ApplicationName -eq $program -and $_.Direction -eq 1 -and $_.Enabled })
@{
  networks = @(Get-NetConnectionProfile | ForEach-Object { [string]$_.NetworkCategory })
  firewall = [bool]($rules | Where-Object { $_.Action -eq 1 }) -and -not ($rules | Where-Object { $_.Action -eq 0 })
  sleepSeconds = $sleep
  trusted = [bool](@(Get-ChildItem Cert:\\CurrentUser\\Root, Cert:\\LocalMachine\\Root | Where-Object { $_.Thumbprint -eq $mark }).Count)
  account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
} | ConvertTo-Json -Compress`;

const UNKNOWN: Facts = { networks: null, firewall: null, sleepSeconds: null, trusted: null, account: null };
export async function lookAtComputer(certificate: string): Promise<Facts> {
  if (process.platform !== "win32") return UNKNOWN;
  try { return { ...UNKNOWN, ...(JSON.parse(await powershell(["-Command", LOOK], `${thumbprint(certificate)}|${process.execPath}`, 30_000)) as Partial<Facts>) }; } catch { return UNKNOWN; }
}

export function judge(facts: Facts, { autostart, backupFolder, dataFolder }: { autostart: boolean | null; backupFolder: string; dataFolder: string }): Check[] {
  const isPublic = facts.networks === null || !facts.networks.length ? null : facts.networks.every((n) => n === "Public" || n === "0");
  const disk = (path: string) => path.slice(0, 2).toUpperCase();
  const check = (id: Check["id"], ok: boolean | null, good: string, bad: string, advice: string): Check => ({ id, ok, title: ok === null ? `${good}: unknown` : ok ? good : bad, advice: ok === false ? advice : null });
  return [
    check("network", isPublic === null ? null : !isPublic, "The network is private", "Windows treats this network as public, so other devices are kept out", "Only for the restaurant's own staff network: Windows Settings, Network & internet, your network, and choose “Private network”."),
    check("firewall", facts.firewall, "The firewall lets devices reach the Hub", "The firewall has no rule for the Hub", "Run the setup file again and answer Yes to the firewall question. Do not switch the firewall off."),
    check("sleep", facts.sleepSeconds === null ? null : facts.sleepSeconds === 0, "This computer stays awake", `This computer goes to sleep after ${Math.round((facts.sleepSeconds ?? 0) / 60)} minutes without use, and the Hub with it`, "Windows Settings, System, Power & battery: when plugged in, put the device to sleep: Never. The screen may still switch off."),
    check("autostart", autostart, "The Hub starts when somebody signs in to Windows", "The Hub does not start by itself", "Switch on “Start with Windows” above."),
    check("trust", facts.trusted, "Browsers on this computer trust the Hub", "Browsers on this computer do not trust the Hub yet", "Needed only if this computer is also a till or a kitchen screen. Press “Trust on this computer”. Windows asks you to confirm."),
    check("backup", disk(backupFolder) !== disk(dataFolder), "Backups are on another disk", "Backups are on the same disk as the data", "If this disk fails, both are gone. Connect a USB disk and choose a folder on it below."),
  ];
}

export async function readiness(certificate: string, folders: { backupFolder: string; dataFolder: string }) {
  const facts = await lookAtComputer(certificate);
  return { account: facts.account, checks: judge(facts, { autostart: hasAutostart(), ...folders }) };
}

/** Windows shows its own question with the fingerprint, and only the person at this computer can answer it. */
export async function trustHere(certificate: string, folder: string, on: boolean) {
  if (process.platform !== "win32") throw new Problem("NEEDS_WINDOWS", "Install the certificate by hand on this computer.");
  const file = join(folder, "certificate.crt");
  writeFileSync(file, certificate);
  const command = on ? "certutil.exe -user -addstore Root $file" : `certutil.exe -user -delstore Root ${thumbprint(certificate)}`;
  await powershell(["-Command", `$file = [Console]::In.ReadToEnd().Trim(); ${command} | Out-Null; exit $LASTEXITCODE`], file, 3 * 60_000).catch(() => { throw new Problem("NOT_CONFIRMED", "Nothing was changed, because Windows' question was not confirmed."); });
}
