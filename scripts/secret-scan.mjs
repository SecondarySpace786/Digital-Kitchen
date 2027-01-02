import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

/** Finds passwords and keys before they are shared: node scripts/secret-scan.mjs [--staged]. It names the place, never the value. */

const git = (...args) => execFileSync("git", args, { maxBuffer: 512 * 1024 * 1024 });
const list = (...args) => git(...args).toString("utf8").split("\0").filter(Boolean);
const staged = process.argv.includes("--staged");
const files = staged ? list("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z") : list("ls-files", "-z", "--cached", "--others", "--exclude-standard");

const RULES = [
  ["a private key", /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----\s*\n[A-Za-z0-9+/=\s]{60,}/],
  ["a database address with its password", /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?):\/\/(?!user:)[^\s:@/"'`<>]+:(?!password@|postgres@|[*.$<{[])[^\s@"'`<>]{6,}@(?!localhost|127\.0\.0\.1|\[::1\]|host\b|example|[^\s/]*\.test\b)[^\s"'`]+/i],
  ["a Google key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["an AWS key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ["a Stripe key", /\b(?:sk|rk)_live_[0-9A-Za-z]{16,}|\bwhsec_[0-9A-Za-z]{32,}/],
  ["a Resend key", /\bre_[0-9A-Za-z]{8,}_[0-9A-Za-z]{16,}\b/],
  ["a WhatsApp or Meta token", /\bEAA[A-Za-z0-9]{80,}\b/],
  ["a Slack token", /\bxox[abprs]-[0-9A-Za-z-]{20,}/],
  ["an npm token", /\bnpm_[A-Za-z0-9]{36}\b/],
];
const FORBIDDEN = /(^|\/)\.env(\.(?!example$)[^/]*)?$|\.(pfx|p12|keystore)$|(^|\/)identity\.dat$/i;

/** The developer's own secrets, so that one in an unusual form is found too. */
const own = existsSync(".env") ? [...readFileSync(".env", "utf8").matchAll(/^\s*([A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASS|PASSWORD|DATABASE_URL|DIRECT_URL)[A-Z0-9_]*)\s*=\s*["']?([^"'\r\n]{12,})/gm)].filter(([, name, value]) => !name.startsWith("NEXT_PUBLIC_") && !/localhost|127\.0\.0\.1/.test(value)).map(([, name, value]) => [`the value of ${name} from .env`, value.trim()]) : [];

const found = [];
for (const file of files) {
  if (FORBIDDEN.test(file)) { found.push(`${file}: this kind of file is never shared`); continue; }
  let content;
  try { content = staged ? git("show", `:${file}`) : readFileSync(file); } catch { continue; }
  if (content.length > 5_000_000 || content.subarray(0, 8000).includes(0)) continue;
  const text = content.toString("utf8");
  const at = (index) => `${file}:${text.slice(0, index).split("\n").length}`;
  for (const [what, rule] of RULES) { const hit = rule.exec(text); if (hit) found.push(`${at(hit.index)}: ${what}`); }
  for (const [what, value] of own) { const index = text.indexOf(value); if (index >= 0) found.push(`${at(index)}: ${what}`); }
}
if (found.length) {
  console.error(`Secrets were found. Remove them, and replace any that was already shared:\n${[...new Set(found)].map((f) => `  ${f}`).join("\n")}`);
  process.exit(1);
}
console.log(`No secrets in ${files.length} files.`);
