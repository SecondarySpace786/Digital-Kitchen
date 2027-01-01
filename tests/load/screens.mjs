// Times every heavy read of the largest restaurant for one owner.
// LOAD_DATABASE_URL=... LOAD_URL=http://localhost:3160 node tests/load/screens.mjs [out.json]
import { writeFileSync } from "node:fs";
import { emailOf, localUrl, PASSWORD } from "./local.mjs";

const base = localUrl("LOAD_URL").replace(/\/$/, "");
const jar = new Map();
const get = async (path, init = {}) => {
  const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(60_000), ...init, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers } });
  for (const line of response.headers.getSetCookie()) { const [pair] = line.split(";"); const at = pair.indexOf("="); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
  return response;
};
const { csrfToken } = await (await get("/api/auth/csrf")).json();
await get("/api/auth/callback/credentials", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrfToken, email: emailOf(1, 0), password: PASSWORD, callbackUrl: base }) });

const PATHS = [
  "/api/customers", "/api/orders", "/api/payments", "/api/floor-map", "/api/bookings", "/api/reviews", "/api/staff", "/api/pos", "/api/kitchen-stations", "/api/menu/items",
  "/api/dashboard/overview", "/api/notifications", "/api/navigation/badges", "/api/workforce", "/api/staff/live",
  ...["overview", "transactions", "expenses", "reports", "receivable", "payable"].map((r) => `/api/finance/${r}`),
  ...["overview", "ingredients", "movements", "suppliers", "purchases", "reports"].map((r) => `/api/inventory/${r}`),
  "/api/cx/complaints", "/api/cx/insights", "/api/delivery", "/api/loyalty", "/api/loyalty/members",
  "/api/analytics/sheet?page=overview&tab=dashboard&period=last_6_months", "/api/analytics/sheet?page=customers&tab=retention&period=last_6_months", "/api/analytics/sheet?page=menu&tab=dishes&period=last_6_months",
  "/dashboard", "/dashboard/customers", "/dashboard/orders", "/dashboard/reviews", "/dashboard/payments", "/dashboard/menu", "/r/load-1/t/load-token-1-1", "/delivery/load-1", "/book/load-1", "/reviews/load-1",
];
const rows = [];
for (const path of PATHS) {
  const times = [];
  let status, size;
  for (let i = 0; i < 3; i++) {
    const at = performance.now();
    try { const response = await get(path); size = (await response.arrayBuffer()).byteLength; status = response.status; } catch (error) { status = error.name; }
    times.push(performance.now() - at);
    if (times[0] > 15_000) break;
  }
  rows.push({ path, status, first: Math.round(times[0]), best: Math.round(Math.min(...times)), kB: Math.round((size ?? 0) / 1024) });
}
rows.sort((a, b) => b.best - a.best);
for (const r of rows) console.log(`${String(r.best).padStart(6)} ms  first ${String(r.first).padStart(6)}  ${String(r.kB).padStart(6)} kB  ${r.status}  ${r.path}`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(rows, null, 1));
