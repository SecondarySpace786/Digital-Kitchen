import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** What the running Hub, its supervisor and the commands tell each other through the data folder. It works while the Hub itself cannot start. */
export class Notes {
  constructor(readonly folder: string) {}
  private path = (name: string) => join(this.folder, name);
  get logFile() { return this.path("hub.log"); }

  write(text: string) {
    try {
      mkdirSync(this.folder, { recursive: true });
      if (existsSync(this.logFile) && statSync(this.logFile).size > 2_000_000) renameSync(this.logFile, this.path("hub.old.log"));
      appendFileSync(this.logFile, `${new Date().toISOString()} ${text}\n`);
    } catch { /* A full disk must not end the supervisor. */ }
  }

  /** Why the last start failed, in words for the person at this computer. */
  get problem() { try { return readFileSync(this.path("problem.txt"), "utf8") || null; } catch { return null; } }
  set problem(text: string | null) { try { if (text) writeFileSync(this.path("problem.txt"), text); else rmSync(this.path("problem.txt"), { force: true }); } catch { /* Only a hint. */ } }

  get isStopAsked() { return existsSync(this.path("stop.request")); }
  askToStop() { if (existsSync(this.folder)) writeFileSync(this.path("stop.request"), ""); }
  clearStop() { rmSync(this.path("stop.request"), { force: true }); }
}

export const RESTART = 75;
export const DAMAGED = 70;
const LONGEST_PAUSE_MS = 60_000;
const LOOK_MS = 500;

/** Starts the Hub again when it ends by mistake, more slowly each time if it keeps failing, until somebody stops it. */
export async function supervise(notes: Notes, runOnce: () => Promise<number>, pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))) {
  notes.clearStop();
  for (let failures = 0; !notes.isStopAsked; ) {
    const started = Date.now();
    const code = await runOnce();
    if (code === 0) return;
    if (code === DAMAGED) return notes.write("The data file is damaged. Nothing was changed. Restore a backup with: restore --file <backup> --code <recovery code>");
    if (code === RESTART) { failures = 0; continue; }
    failures = Date.now() - started > 60_000 ? 1 : failures + 1;
    notes.write(`Stopped with code ${code}. Starting again (${failures}).`);
    for (let left = Math.min(1000 * 2 ** (failures - 1), LONGEST_PAUSE_MS); left > 0 && !notes.isStopAsked; left -= LOOK_MS) await pause(Math.min(left, LOOK_MS));
  }
}

/** A start that failed, for somebody who is not a programmer. */
export function startProblem(error: unknown, port: number, consolePort: number) {
  const { code, message } = error as NodeJS.ErrnoException;
  if (code === "EADDRINUSE") return `Another program on this computer already uses port ${port} or ${consolePort}. Often this is a Local Hub that runs under another Windows account. Sign in there and stop it, or restart the computer, then start the Hub again.`;
  if (code === "EACCES") return `Windows does not let the Hub use port ${port}. Restart the computer, then start the Hub again.`;
  if (/disk is full|ENOSPC/i.test(message)) return "The disk of this computer is full. Free some space, then start the Hub again. Nothing was deleted.";
  return message;
}
