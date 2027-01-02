import { execFileSync } from "node:child_process";
import { chmodSync } from "node:fs";

/** Lets git run the checks in .githooks before a commit. Build servers do not commit, so they skip it. */
if (!process.env.CI && !process.env.VERCEL) {
  try {
    const current = (() => { try { return execFileSync("git", ["config", "--get", "core.hooksPath"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } })();
    if (current && current !== ".githooks") console.log(`Git already uses the hooks in ${current}. The ones in .githooks were not turned on.`);
    else { execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "ignore" }); if (process.platform !== "win32") chmodSync(".githooks/pre-commit", 0o755); }
  } catch { /* A copy without git has nothing to check. */ }
}
