// Calls every API route as another restaurant's owner, as each role and as a stranger.
// LOAD_DATABASE_URL=... LOAD_URL=http://localhost:3160 node tests/load/access.mjs [out.json]
import { globSync, readFileSync, writeFileSync } from "node:fs";
import pg from "pg";
import { emailOf, localUrl, PASSWORD, ROLES } from "./local.mjs";

const base = localUrl("LOAD_URL").replace(/\/$/, "");
const db = new pg.Client(localUrl("LOAD_DATABASE_URL"));
await db.connect();

const routes = globSync("app/api/**/route.ts").map((file) => {
  const path = "/" + file.replaceAll("\\", "/").replace(/^app\//, "").replace(/\/route\.ts$/, "");
  const source = readFileSync(file, "utf8");
  return { path, methods: ["GET", "POST", "PATCH", "PUT", "DELETE"].filter((m) => new RegExp(`export (async function|const) ${m}\\b|export const \\{[^}]*\\b${m}\\b`).test(source)) };
}).filter((r) => !/nextauth|\/preview|\/session\/end|\/demo\/session|\/cron\/|\/realtime|\/webhook/.test(r.path));

const RESOURCES = { finance: ["overview", "transactions", "expenses", "drawer", "receivable", "payable", "statements", "menu-profit", "budgets", "reports", "settings"], inventory: ["overview", "ingredients", "movements", "suppliers", "purchases", "reports", "recipes", "settings"] };
/** A record of the first restaurant that fits the place of the parameter. */
const recordFor = (path) =>
  /orders|receipt/.test(path) ? "r1-o7" : /payments/.test(path) ? "p-r1-o7" : /bookings/.test(path) ? "k-r1-3" : /delivery\/riders?/.test(path) ? "r1-d" : /delivery/.test(path) ? "d-r1-o11"
  : /tables|floor/.test(path) ? "r1-t2" : /staff|users|roles/.test(path) ? "r1-u2" : /menu\/items/.test(path) ? "r1-m2" : /menu\/categories/.test(path) ? "r1-c2" : /kitchen/.test(path) ? "r1-s1"
  : /complaints|cx/.test(path) ? "z-r1-3" : /reviews/.test(path) ? "q-r1-o7" : /customers|loyalty/.test(path) ? "r1-k7" : /restaurants?/.test(path) ? "r1" : "r1-o7";
const fill = (path) => {
  const group = path.split("/")[2];
  const paths = /\[resource\]/.test(path) ? (RESOURCES[group] ?? ["overview"]).map((r) => path.replace("[resource]", r)) : [path];
  return paths.map((p) => p.replace("[slug]", "load-1").replace("[token]", "load-token-1-1").replace(/\[\.\.\.\w+\]/, "x").replace(/\[\w+\]/g, () => recordFor(p)));
};

async function visitor(email) {
  const jar = new Map();
  const call = async (path, init = {}) => {
    const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(60_000), ...init, headers: { origin: base, "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers } });
    for (const line of response.headers.getSetCookie()) { const [pair] = line.split(";"); const at = pair.indexOf("="); const value = pair.slice(at + 1); if (value) jar.set(pair.slice(0, at), value); else jar.delete(pair.slice(0, at)); }
    return { status: response.status, text: await response.text() };
  };
  if (email) {
    const { csrfToken } = JSON.parse((await call("/api/auth/csrf")).text);
    await call("/api/auth/callback/credentials", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrfToken, email, password: PASSWORD, callbackUrl: base }) });
    if (![...jar.keys()].some((k) => k.includes("session-token"))) throw new Error(`Sign-in failed for ${email}`);
  }
  return call;
}

/** Everything stored for the first restaurant, as one fingerprint per table. */
async function fingerprint() {
  const { rows } = await db.query(`SELECT table_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'restaurantId' UNION SELECT 'Restaurant' ORDER BY 1`);
  const prints = {};
  for (const { name } of rows) {
    const own = name === "Restaurant" ? `id = 'r1'` : `"restaurantId" = 'r1'`;
    prints[name] = (await db.query(`SELECT count(*) || ':' || coalesce(sum(xmin::text::bigint), 0) AS print FROM "${name}" WHERE ${own}`)).rows[0].print;
  }
  return prints;
}

const failures = [];
const isPublic = (path) => /^\/api\/(public|restaurants\/slug-check|health|session|auth|webhooks|preview|demo|account)/.test(path);
const reads = routes.filter((r) => r.methods.includes("GET")).flatMap((r) => fill(r.path));
const foreign = /"r1-[a-z]\d|"[a-z]-r1-|\.r1@example|Load Restaurant 1"/;

const stranger = await visitor(null);
let refused = 0;
for (const path of reads.filter((p) => !isPublic(p))) {
  const { status } = await stranger(path);
  if (status === 401 || status === 403 || (status >= 300 && status < 400)) refused++;
  else if (status < 400 || status >= 500) failures.push(`stranger GET ${path} ${status}`);
}
console.log(`Stranger: ${refused} private reads refused`);

const other = await visitor(emailOf(2, 0));
let clean = 0;
for (const path of reads.filter((p) => !p.startsWith("/api/public"))) {
  const { status, text } = await other(path);
  if (status >= 500) failures.push(`other owner GET ${path} ${status}`);
  if (foreign.test(text)) failures.push(`other owner GET ${path} shows data of the first restaurant: ${text.match(foreign)[0]}`);
  else clean++;
}
console.log(`Owner of restaurant 2: ${clean} reads without data of restaurant 1`);

const attacker = await visitor(emailOf(2, 0));
if ((await attacker("/api/orders")).status !== 200) throw new Error("The other owner is not signed in.");
const before = await fingerprint();
const ids = { id: "r1-o7", orderId: "r1-o7", tableId: "r1-t2", customerId: "r1-k7", menuItemId: "r1-m2", categoryId: "r1-c2", riderId: "r1-d", userId: "r1-u2", deliveryId: "d-r1-o11", paymentId: "p-r1-o7", bookingId: "k-r1-3", ingredientId: "r1-g1", restaurantId: "r1" };
const BODIES = [{}, { ...ids, status: "CANCELLED", action: "cancel", amount: 1, reason: "test", name: "Changed", isActive: false, method: "CASH", role: "WAITER" }, { ...ids, status: "SERVED", action: "update", isAvailable: false, name: "Changed", price: 1, basePrice: 1 }];
const codes = {};
let writes = 0;
for (const route of routes.filter((r) => !isPublic(r.path) && !/upload|backup|logout|ai/.test(r.path))) for (const method of route.methods.filter((m) => m !== "GET")) for (const path of fill(route.path)) for (const body of method === "DELETE" ? [ids] : BODIES) {
  const { status, text } = await attacker(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  writes++;
  if (process.env.SHOW) console.log(method, path, status, text.slice(0, 120));
  codes[status] = (codes[status] ?? 0) + 1;
  if (status >= 500) failures.push(`other owner ${method} ${path} ${status} ${text.slice(0, 80)}`);
  if (status < 300 && foreign.test(text)) failures.push(`other owner ${method} ${path} answered with data of the first restaurant`);
}
const after = await fingerprint();
for (const name of Object.keys(before)) if (before[name] !== after[name]) failures.push(`${name} of the first restaurant changed: ${before[name]} -> ${after[name]}`);
console.log(`Owner of restaurant 2: ${writes} writes aimed at restaurant 1, answers ${JSON.stringify(codes)}`);

const roles = {};
for (const role of [...new Set(ROLES)]) {
  const call = await visitor(emailOf(3, ROLES.indexOf(role)));
  const seen = [];
  for (const path of reads.filter((p) => !isPublic(p) && !/r1|load-/.test(p))) {
    const { status } = await call(path);
    if (status >= 500) failures.push(`${role} GET ${path} ${status}`);
    if (status === 200) seen.push(path.replace("/api/", ""));
  }
  roles[role] = seen;
  console.log(`${role}: ${seen.length} reads allowed`);
}
console.log(failures.length ? `\n${failures.length} problems\n${failures.join("\n")}` : "\nNo problems");
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ failures, codes, writes, roles }, null, 1));
await db.end();
process.exit(failures.length ? 1 : 0);
