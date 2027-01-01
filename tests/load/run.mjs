// Plays guests and staff against a local production build and prints one line per number of people.
// LOAD_DATABASE_URL=... LOAD_URL=http://localhost:3160 node tests/load/run.mjs 10,25,50 20 [server process id]
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { emailOf, localUrl, PASSWORD, RESTAURANTS, ROLES, slugOf, TABLES, tokenOf } from "./local.mjs";

const base = localUrl("LOAD_URL").replace(/\/$/, "");
const db = new pg.Client(localUrl("LOAD_DATABASE_URL"));
await db.connect();
const stages = (process.argv[2] ?? "10,25,50").split(",").map(Number);
const seconds = Number(process.argv[3] ?? 20);
const serverPid = process.argv[4];
/** Stop raising the load when the server is clearly past its limit. */
const LIMIT = { errors: 0.05, p95: 8000 };

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (low, high) => low + Math.random() * (high - low);
const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : 0);

let samples = [];
let syncs = [];
let problems = new Map();
let running = true;

/** One person: own cookies and own address, as behind a real proxy. */
function person(n) {
  const jar = new Map();
  const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
  const raw = async (path, init = {}) => {
    const response = await fetch(base + path, { redirect: "manual", ...init, headers: { "x-forwarded-for": ip, origin: base, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers } });
    for (const line of response.headers.getSetCookie()) { const [pair] = line.split(";"); const at = pair.indexOf("="); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
    return response;
  };
  /** Statuses in `fine` are correct answers, such as a full table. */
  const call = async (kind, path, body, { method = body ? "POST" : "GET", fine = [] } = {}) => {
    const at = performance.now();
    let status = 0, text = "";
    try {
      const response = await raw(path, { method, signal: AbortSignal.timeout(30_000), ...(body && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
      status = response.status;
      text = await response.text();
    } catch (error) { text = error.name; }
    if (!running) return null;
    const ok = (status >= 200 && status < 400) || fine.includes(status);
    samples.push({ kind, ms: performance.now() - at, ok, write: method !== "GET" });
    if (!ok) { const key = `${kind} ${status} ${text.slice(0, 110)}`; problems.set(key, (problems.get(key) ?? 0) + 1); }
    try { return ok ? JSON.parse(text) : null; } catch { return null; }
  };
  return { jar, raw, call };
}

async function signIn(p, email) {
  const { csrfToken } = await (await p.raw("/api/auth/csrf")).json();
  const response = await p.raw("/api/auth/callback/credentials", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrfToken, email, password: PASSWORD, callbackUrl: base }) });
  await response.text();
  if (![...p.jar.keys()].some((k) => k.includes("session-token"))) throw new Error(`Sign-in failed for ${email}: ${response.status}`);
}

const staff = new Map();
async function staffMember(n, restaurant, role) {
  const place = pick(ROLES.flatMap((r, i) => (r === role ? [i] : [])));
  const email = emailOf(restaurant, place);
  const p = person(n);
  if (!staff.has(email)) staff.set(email, signIn(p, email).then(() => new Map(p.jar)));
  for (const [k, v] of await staff.get(email)) p.jar.set(k, v);
  return p;
}

const orderedAt = new Map();
const parts = {
  async guest(n, restaurant) {
    const p = person(n), table = 1 + Math.floor(Math.random() * TABLES), at = `/api/public/r/${slugOf(restaurant)}/t/${tokenOf(restaurant, table)}`;
    await p.call("guest join", `${at}/session`, {}, { fine: [403, 409] });
    while (running) {
      const data = await p.call("guest menu", at);
      await sleep(between(2000, 6000));
      const dish = `r${restaurant}-m${1 + Math.floor(Math.random() * 60)}`, requestId = randomUUID();
      orderedAt.set(restaurant, performance.now());
      // 409: the table moved on, 403: the visit was closed. Both are right answers.
      await p.call("guest order", `${at}/orders`, { items: [{ menuItemId: dish, quantity: 1 }], requestId, guestName: `Guest ${n}` }, { fine: [403, 409] });
      await sleep(between(3000, 8000));
      if (!data) await sleep(1000);
    }
  },
  async booker(n, restaurant) {
    const p = person(n), at = `/api/public/r/${slugOf(restaurant)}/bookings`;
    while (running) {
      await p.call("booking page", at);
      await sleep(between(3000, 8000));
      const reservedFor = new Date(Date.now() + between(1, 25) * 86_400_000); reservedFor.setUTCHours(12, 0, 0, 0);
      await p.call("booking", at, { type: "RESERVATION", guestName: `Guest ${n}`, guestPhone: `+92300${String(1_000_000 + n * 7 + Math.floor(Math.random() * 1e6)).slice(0, 7)}`, partySize: 2, reservedFor: reservedFor.toISOString() }, { fine: [409, 422, 429] });
      await sleep(between(4000, 9000));
    }
  },
  async waiter(n, restaurant) {
    const p = await staffMember(n, restaurant, "WAITER");
    while (running) {
      await p.call("floor map", "/api/floor-map");
      await sleep(between(1500, 4000));
      const list = await p.call("orders list", "/api/orders");
      await sleep(between(1500, 4000));
      const ready = list?.orders?.filter((o) => o.status === "READY");
      if (ready?.length) await p.call("order status", `/api/orders/${pick(ready).id}`, { status: "SERVED" }, { method: "PATCH", fine: [409, 422] });
    }
  },
  async kitchen(n, restaurant) {
    const p = await staffMember(n, restaurant, "KITCHEN");
    const boss = await staffMember(n, restaurant, "MANAGER");
    while (running) {
      await p.call("kitchen screen", "/api/kitchen-stations");
      await sleep(between(1000, 3000));
      const list = await boss.call("orders list", "/api/orders");
      const open = list?.orders?.filter((o) => ["PENDING_APPROVAL", "APPROVED", "PREPARING"].includes(o.status));
      if (open?.length) { const o = pick(open); await boss.call("order status", `/api/orders/${o.id}`, { status: { PENDING_APPROVAL: "APPROVED", APPROVED: "PREPARING", PREPARING: "READY" }[o.status] }, { method: "PATCH", fine: [409, 422] }); }
      await sleep(between(1500, 4000));
    }
  },
  async cashier(n, restaurant) {
    const p = await staffMember(n, restaurant, "CASHIER");
    while (running) {
      await p.call("till", "/api/pos");
      await sleep(between(2000, 4000));
      const data = await p.call("bills", "/api/payments");
      await sleep(between(1500, 4000));
      const bill = data?.bills?.length ? pick(data.bills) : null;
      const due = Number(bill?.remainingAmount ?? bill?.balance ?? bill?.due ?? 0);
      if (due > 0) await p.call("payment", "/api/payments", { orderId: bill.id ?? bill.orderId, amount: due, method: "CASH", requestId: randomUUID() }, { fine: [409, 422] });
    }
  },
  async owner(n, restaurant) {
    const p = await staffMember(n, restaurant, "OWNER");
    while (running) {
      await p.call("dashboard", "/api/dashboard/overview");
      await p.call("bell", "/api/notifications");
      await p.call("badges", "/api/navigation/badges");
      await sleep(between(4000, 9000));
      await p.call("report", "/api/analytics/sheet?page=sales&tab=overview&period=last_30_days");
      await sleep(between(6000, 12000));
    }
  },
};
/** Twelve guests, one booking and seven staff in every twenty people, so that each stage has every role. */
const MIX = ["guest", "waiter", "guest", "kitchen", "guest", "cashier", "guest", "owner", "guest", "booker", "guest", "guest", "waiter", "guest", "guest", "kitchen", "guest", "guest", "cashier", "guest"];

/** An owner's open screen: time from a guest pressing "order" until the screen is told. */
async function watch(restaurant, stop) {
  const p = await staffMember(900_000 + restaurant, restaurant, "OWNER");
  while (!stop.aborted) {
    try {
      const response = await p.raw("/api/realtime", { signal: stop });
      let rest = "";
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        rest += chunk; const events = rest.split("\n\n"); rest = events.pop();
        for (const event of events) if (/data: Order$/m.test(event) && orderedAt.has(restaurant)) { syncs.push(performance.now() - orderedAt.get(restaurant)); orderedAt.delete(restaurant); }
      }
    } catch { /* reconnect below */ }
    if (!stop.aborted) await sleep(500);
  }
}

function serverUse() {
  if (!serverPid) return null;
  const [cpu, memory] = execFileSync("powershell", ["-NoProfile", "-Command", `$p = Get-Process -Id ${Number(serverPid)}; "$($p.TotalProcessorTime.TotalSeconds) $($p.WorkingSet64 / 1MB)"`]).toString().trim().split(" ").map(Number);
  return { cpu, memory, at: Date.now() };
}

for (let r = 1; r <= RESTAURANTS; r++) for (const role of ["WAITER", "KITCHEN", "CASHIER", "MANAGER", "OWNER"]) await staffMember(r, r, role);
const stop = new AbortController();
const watchers = Array.from({ length: RESTAURANTS }, (_, i) => watch(i + 1, stop.signal));
await sleep(1500);

const results = [];
let id = Math.floor(Math.random() * 60_000);
for (const people of stages) {
  samples = []; syncs = []; problems = new Map(); running = true;
  const start = Date.now(), before = serverUse();
  let connections = 0;
  const crowd = Array.from({ length: people }, async (_, i) => { await sleep(Math.random() * Math.min(5000, seconds * 250)); await parts[MIX[i % MIX.length]](++id, 1 + Math.floor(Math.random() * RESTAURANTS)); });
  while (Date.now() - start < seconds * 1000) {
    await sleep(1000);
    connections = Math.max(connections, Number((await db.query("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()")).rows[0].count));
  }
  const took = (Date.now() - start) / 1000, after = serverUse();
  running = false;
  const of = (list) => list.map((s) => s.ms).sort((a, b) => a - b);
  const all = of(samples), writes = of(samples.filter((s) => s.write)), live = syncs.sort((a, b) => a - b), errors = samples.filter((s) => !s.ok).length / (samples.length || 1);
  const kinds = Object.fromEntries([...new Set(samples.map((s) => s.kind))].sort().map((k) => { const own = samples.filter((s) => s.kind === k), t = of(own); return [k, { n: own.length, p50: Math.round(quantile(t, 0.5)), p95: Math.round(quantile(t, 0.95)), errors: own.filter((s) => !s.ok).length }]; }));
  const line = {
    people, rps: +(samples.length / took).toFixed(1), avg: Math.round(all.reduce((a, b) => a + b, 0) / (all.length || 1)), p95: Math.round(quantile(all, 0.95)), p99: Math.round(quantile(all, 0.99)), writeP95: Math.round(quantile(writes, 0.95)),
    errorRate: `${(errors * 100).toFixed(2)}%`, connections, syncP50: Math.round(quantile(live, 0.5)), syncP95: Math.round(quantile(live, 0.95)), syncs: live.length,
    ...(before && { cpu: `${Math.round(((after.cpu - before.cpu) / ((after.at - before.at) / 1000)) * 100)}%`, memoryMB: Math.round(after.memory) }), kinds, problems: Object.fromEntries(problems),
  };
  results.push(line);
  console.log(JSON.stringify({ ...line, kinds: undefined, problems: undefined }));
  if (process.env.LOAD_KINDS) for (const [k, v] of Object.entries(kinds).sort((a, b) => b[1].p95 - a[1].p95)) console.log("  ", k, JSON.stringify(v));
  for (const [k, v] of problems) console.log("  !", v, k);
  if (process.env.LOAD_OUT) writeFileSync(process.env.LOAD_OUT, JSON.stringify(results, null, 1));
  if (errors > LIMIT.errors || quantile(all, 0.95) > LIMIT.p95) { console.log(`Stopped: ${errors > LIMIT.errors ? "too many errors" : "answers too slow"} with ${people} people.`); break; }
  await Promise.race([Promise.all(crowd), sleep(10_000)]);
}
stop.abort();
await Promise.race([Promise.all(watchers), sleep(1000)]);
await db.end();
process.exit(0);
