import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** A file in the person's own Startup folder: no administrator needed, and visible in Windows' own list of startup apps. */
const path = () => (process.platform === "win32" && process.env.APPDATA && process.env.TABLEOS_HUB_LAUNCHER ? join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "TableOS Local Hub.vbs") : null);

/** Null when this installation cannot start by itself. */
export const hasAutostart = () => { const file = path(); return file ? existsSync(file) : null; };
export function setAutostart(on: boolean) {
  const file = path();
  if (!file) return;
  if (on) writeFileSync(file, `\ufeffCreateObject("WScript.Shell").Run """${process.env.TABLEOS_HUB_LAUNCHER}"" start", 0, False\r\n`, "utf16le");
  else rmSync(file, { force: true });
}
