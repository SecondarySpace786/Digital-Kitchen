// Cuts the live connection of several open screens and measures how they recover.
// LOAD_DATABASE_URL=... LOAD_URL=http://localhost:3160 node tests/load/outage.mjs
import pg from "pg";
import { emailOf, localUrl, PASSWORD } from "./local.mjs";

const base = localUrl("LOAD_URL").replace(/\/$/, "");
const db = new pg.Client(localUrl("LOAD_DATABASE_URL"));
await db.connect();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const quantile = (list, q) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] ?? 0);

async function signIn(email) {
  const jar = new Map();
  const call = async (path, init = {}) => {
    const response = await fetch(base + path, { redirect: "manual", ...init, headers: { origin: base, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers } });
    for (const line of response.headers.getSetCookie()) { const [pair] = line.split(";"); const at = pair.indexOf("="); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
    return response;
  };
  const { csrfToken } = await (await call("/api/auth/csrf")).json();
  await (await call("/api/auth/callback/credentials", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrfToken, email, password: PASSWORD, callbackUrl: base }) })).text();
  return call;
}

/** One open screen that reconnects after a second, as the app does. */
function screen(call, stop) {
  const heard = [];
  (async () => {
    while (!stop.aborted) {
      try {
        const response = await call("/api/realtime", { signal: stop });
        let rest = "";
        for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
          rest += chunk; const parts = rest.split("\n\n"); rest = parts.pop();
          for (const part of parts) heard.push({ at: performance.now(), event: part.match(/event: (\w+)/)?.[1], topic: part.match(/data: (.*)/)?.[1] });
          if (heard.at(-1)?.event === "lost") break;
        }
      } catch { /* the next attempt follows */ }
      if (!stop.aborted) await sleep(1000);
    }
  })();
  return heard;
}

const stop = new AbortController();
const owners = await Promise.all([1, 2, 3, 4, 5].map((r) => signIn(emailOf(r, 0))));
const screens = owners.flatMap((call) => [screen(call, stop.signal), screen(call, stop.signal), screen(call, stop.signal)]);
await sleep(3000);
console.log(`${screens.filter((s) => s.some((e) => e.event === "ready")).length} of ${screens.length} screens connected`);

const touch = (r) => db.query(`UPDATE "Table" SET "updatedAt" = now(), notes = 'x' || random() WHERE id = $1`, [`r${r}-t5`]).catch(() => db.query(`UPDATE "MenuItem" SET "updatedAt" = now(), description = 'x' || random() WHERE id = $1`, [`r${r}-m5`]));
const measure = async (label) => {
  const delays = [];
  let strangers = 0;
  for (let i = 0; i < 20; i++) {
    const r = (i % 5) + 1, marks = screens.map((s) => s.length), at = performance.now();
    await touch(r);
    await sleep(250);
    screens.forEach((s, n) => { const first = s.slice(marks[n]).find((e) => e.event === "change"); if (Math.floor(n / 3) + 1 === r) delays.push(first ? first.at - at : 9999); else if (first) strangers++; });
  }
  console.log(`${label}: change reaches a screen in p50 ${quantile(delays, 0.5)} ms, p95 ${quantile(delays, 0.95)} ms, missed ${delays.filter((d) => d === 9999).length} of ${delays.length}, seen by another restaurant ${strangers}`);
};
await measure("Before the outage");

const marks = screens.map((s) => s.length), at = performance.now();
const { rows } = await db.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE 'SELECT 1%' AND state = 'idle' AND pid <> pg_backend_pid()`);
console.log(`Cut ${rows.length} database feed(s)`);
await sleep(100);
await touch(1);
await sleep(12_000);
const back = screens.map((s, n) => s.slice(marks[n]).find((e) => e.event === "ready")?.at - at);
console.log(`Back after p50 ${quantile(back.filter((b) => b), 0.5)} ms, slowest ${quantile(back.filter((b) => b), 1)} ms, ${back.filter((b) => b).length} of ${screens.length} screens (each reloads its data when it is back)`);
await measure("After the outage");
stop.abort();
await db.end();
process.exit(0);
