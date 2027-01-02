/**
 * Measures the head office screens for organizations of 1 to 100 branches on a disposable local database.
 * BACKUP_TEST_DATABASE_URL=... tsx --conditions=react-server tests/load/organization.load.ts [sizes] [orders per branch]
 */
import "../integration/env";
import { PrismaClient } from "@prisma/client";

const url = new URL(process.env.DATABASE_URL!);
url.searchParams.set("connection_limit", "10");
const client = new PrismaClient({ datasourceUrl: url.href, log: [{ emit: "event", level: "query" }] });
let queries = 0;
client.$on("query", () => { queries++; });
(globalThis as { prisma?: unknown }).prisma = client;

const sizes = (process.argv[2] ?? "1,5,10,25,50,100").split(",").map(Number);
const ordersEach = Number(process.argv[3] ?? 4000);
const ROUNDS = 20;

const SCREENS: [string, string, string][] = [
  ["Overview, today", "sheet", "page=overview&tab=summary&period=today"],
  ["Overview, last 30 days", "sheet", "page=overview&tab=summary&period=last_30_days"],
  ["Comparison, this month", "sheet", "page=comparison&tab=ranking&period=this_month"],
  ["Trends, 3 months", "sheet", "page=comparison&tab=trends&period=last_3_months"],
  ["Dishes, last month", "sheet", "page=comparison&tab=dishes&period=last_month"],
  ["Profit and loss, last month", "sheet", "page=overview&tab=profit&period=last_month"],
  ["Balance sheet", "sheet", "page=overview&tab=balance"],
  ["Cash flow, last month", "sheet", "page=overview&tab=cash&period=last_month"],
  ["Branches", "branches", ""],
  ["Branch health", "health", ""],
  ["Stock of all branches", "stock", ""],
  ["Transfers", "transfers", ""],
  ["Customers, first page", "customers", ""],
  ["Shared menu", "menu", ""],
  ["Staff", "staff", ""],
];

const at = (sorted: number[], part: number) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * part) - 1)];

/** Fills one branch with three months of trade, in the database itself. */
async function fill(id: string, number: number) {
  const run = (sql: string) => client.$executeRawUnsafe(sql.replaceAll("$B", id));
  const when = (every: string) => `now() - (random() * interval '90 days') - interval '1 minute' * ${every}`;
  await run(`INSERT INTO "MenuCategory"(id,"restaurantId",name,"updatedAt") VALUES ('$B-c','$B','Main',now())`);
  await run(`INSERT INTO "MenuItem"(id,"restaurantId","categoryId",name,"basePrice","updatedAt") SELECT '$B-d'||n,'$B','$B-c','Dish '||n,300+n*10,now() FROM generate_series(1,60) n`);
  await run(`INSERT INTO "Customer"(id,"restaurantId",name,phone,"updatedAt") SELECT '$B-g'||n,'$B','Guest '||n,'+92000'||lpad((${number}*1000+n)::text,7,'0'),now() FROM generate_series(1,300) n`);
  await run(`INSERT INTO "Order"(id,"restaurantId","orderNumber",status,"orderType","customerId",subtotal,"totalAmount","createdAt","updatedAt","approvedAt","readyAt","servedAt","completedAt")
    SELECT '$B-o'||n,'$B','ORD-'||n,'COMPLETED','TAKEAWAY','$B-g'||(n%300+1),1000+n%700,1000+n%700,t,t,t,t+interval '12 minutes',t+interval '15 minutes',t+interval '20 minutes' FROM (SELECT n, ${when("20")} AS t FROM generate_series(1,${ordersEach}) n) x`);
  await run(`INSERT INTO "OrderItem"(id,"orderId","menuItemId","nameSnapshot","unitPrice",quantity,status) SELECT '$B-i'||n||'-'||k,'$B-o'||n,'$B-d'||((n*k)%60+1),'Dish '||((n*k)%60+1),500+(n%700)/2,1,'SERVED' FROM generate_series(1,${ordersEach}) n, generate_series(1,2) k`);
  await run(`INSERT INTO "Payment"(id,"restaurantId","orderId",amount,"totalPaid",method,status,"createdAt","updatedAt") SELECT id||'-p','$B',id,"totalAmount","totalAmount",'CASH','SUCCEEDED',"createdAt","createdAt" FROM "Order" WHERE "restaurantId"='$B'`);
  await run(`INSERT INTO "Ingredient"(id,"restaurantId",name,"baseUnit","purchaseUnit","minimumStock","reorderLevel","averageCost","updatedAt") SELECT '$B-s'||n,'$B','Ingredient '||n,'g','kg',500,800,0.5,now() FROM generate_series(1,45) n`);
  await run(`INSERT INTO "IngredientBatch"(id,"restaurantId","ingredientId",received,remaining,"unitCost","expiresAt") SELECT '$B-b'||n||'-'||k,'$B','$B-s'||n,5000,(n*k*37)%3000,0.5,now()+interval '1 day'*(k*20) FROM generate_series(1,45) n, generate_series(1,3) k`);
  await run(`INSERT INTO "User"(id,"restaurantId",name,email,"passwordHash",role,"updatedAt") SELECT '$B-u'||n,'$B','Person '||n,'$B-u'||n||'@example.invalid','x','WAITER',now() FROM generate_series(1,12) n`);
  await run(`INSERT INTO "StaffShift"(id,"restaurantId","userId","clockInAt","clockOutAt") SELECT '$B-h'||n||'-'||k,'$B','$B-u'||n,now()-interval '1 day'*k,now()-interval '1 day'*k+interval '8 hours' FROM generate_series(1,12) n, generate_series(1,60) k`);
  await run(`INSERT INTO "Expense"(id,"restaurantId",title,"categoryCode",amount,date) SELECT '$B-x'||n,'$B','Cost '||n,'6100',2500,now()-interval '1 day'*n FROM generate_series(1,60) n`);
  await run(`INSERT INTO "Complaint"(id,"restaurantId",reference,title,category,"categoryGroup",source,description,"createdAt","updatedAt") SELECT '$B-k'||n,'$B','CMP-$B-'||n,'Cold','Cold food','Food','PHONE','x',now()-interval '1 day'*n,now() FROM generate_series(1,40) n`);
}

async function main() {
  const { act, addBranch, clearOrgs, createOrg, read, signIn } = await import("../integration/organization-world");
  const { ensureChart, syncLedger } = await import("@/services/finance/ledger.service");
  const world = await createOrg("load");
  const ids = [world.restaurant.id];
  const add = async (id: string) => {
    await fill(id, ids.length);
    await client.financeSettings.upsert({ where: { restaurantId: id }, create: { restaurantId: id, activatedAt: new Date() }, update: { activatedAt: new Date() } });
    await ensureChart(client, id);
    await syncLedger(id);
  };
  await add(ids[0]);
  const table: Record<string, Record<string, string>> = {};
  for (const size of sizes) {
    while (ids.length < size) {
      const id = await addBranch(await signIn(world.owner.id), `Branch ${ids.length}`, `BR-${String(ids.length).padStart(3, "0")}`);
      ids.push(id);
      await add(id);
    }
    await client.$executeRawUnsafe("ANALYZE");
    const actor = await signIn(world.owner.id);
    if (size >= 2) await act(actor, "transfers", "request", { fromId: ids[0], toId: ids[1], items: [{ ingredientId: `${ids[0]}-s2`, quantity: 1 }] }).catch(() => null);
    const measure = async (name: string, work: () => Promise<unknown>) => {
      await work();
      const times: number[] = [];
      let bytes = 0;
      queries = 0;
      for (let i = 0; i < ROUNDS; i++) {
        const started = performance.now();
        const result = await work();
        times.push(performance.now() - started);
        bytes = JSON.stringify(result)?.length ?? 0;
      }
      const sorted = times.sort((a, b) => a - b);
      (table[name] ??= {})[size] = `${Math.round(at(sorted, 0.5))}/${Math.round(at(sorted, 0.95))} ms, ${Math.round(queries / ROUNDS)} q, ${Math.round(bytes / 1024)} KB`;
    };
    await measure("Open a branch (sign-in of a request)", () => signIn(world.owner.id, ids.at(-1)));
    for (const [name, resource, query] of SCREENS) await measure(name, () => read(actor, resource, query));

    // Ten people open the overview at once, with ten connections for the server.
    const started = performance.now();
    let most = 0;
    const watch = setInterval(() => void client.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state = 'active'`.then(([r]) => { most = Math.max(most, r.n); }, () => {}), 50);
    await Promise.all(Array.from({ length: 10 }, () => read(actor, "sheet", "page=overview&tab=summary&period=today")));
    clearInterval(watch);
    (table["Ten overviews at once"] ??= {})[size] = `${Math.round(performance.now() - started)} ms, ${most} connections`;
    console.log(`${size} branches measured`);
  }
  console.table(table);
  console.log(JSON.stringify(table));
  await clearOrgs();
  await client.$disconnect();
}
main().catch((error) => { console.error(error); process.exit(1); });
