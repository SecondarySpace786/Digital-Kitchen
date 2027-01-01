// Fills an empty local database with ten made-up restaurants.
// LOAD_DATABASE_URL=postgres://...@127.0.0.1/... node tests/load/seed.mjs
import bcrypt from "bcryptjs";
import pg from "pg";
import { emailOf, localUrl, PASSWORD, RESTAURANTS, ROLES, slugOf, TABLES, tokenOf } from "./local.mjs";

const db = new pg.Client(localUrl("LOAD_DATABASE_URL"));
await db.connect();
const run = async (label, sql, values) => {
  const at = Date.now();
  const { rowCount } = await db.query(sql, values);
  console.log(`${label}: ${rowCount} rows, ${Date.now() - at} ms`);
};

if ((await db.query(`SELECT 1 FROM "Restaurant" LIMIT 1`)).rowCount) throw new Error("The database is not empty.");
// Triggers would send a message for every row.
await db.query("SET session_replication_role = replica");

// The first restaurant is much larger than the others, as in real life.
const SIZE = `CREATE TEMP TABLE size AS SELECT r, 'r' || r AS id, CASE WHEN r = 1 THEN 20000 ELSE 3334 END AS orders, CASE WHEN r = 1 THEN 4000 ELSE 667 END AS customers FROM generate_series(1, ${RESTAURANTS}) r`;
await db.query(SIZE);

await run("restaurants", `INSERT INTO "Restaurant" (id, name, slug, "updatedAt") SELECT id, 'Load Restaurant ' || r, 'load-' || r, now() FROM size`);
const hash = await bcrypt.hash(PASSWORD, 10);
for (let r = 1; r <= RESTAURANTS; r++) {
  for (const [i, role] of ROLES.entries()) {
    await db.query(`INSERT INTO "User" (id, name, email, "passwordHash", role, "restaurantId", "updatedAt") VALUES ($1, $2, $3, $4, $5::"UserRole", $6, now())`, [`r${r}-u${i}`, `${role} ${i}`, emailOf(r, i), hash, role, `r${r}`]);
  }
  for (let t = 1; t <= TABLES; t++) {
    await db.query(`INSERT INTO "Table" (id, "restaurantId", number, "qrCodeToken", capacity, "updatedAt") VALUES ($1, $2, $3, $4, 6, now())`, [`r${r}-t${t}`, `r${r}`, String(t), tokenOf(r, t)]);
  }
}
if (slugOf(1) !== "load-1") throw new Error("Names do not match.");
await run("stations", `INSERT INTO "KitchenStation" (id, "restaurantId", name, code, "updatedAt") SELECT id || '-s' || s, id, 'Station ' || s, 'S' || s, now() FROM size, generate_series(1, 2) s`);
await run("categories", `INSERT INTO "MenuCategory" (id, "restaurantId", name, "sortOrder", "updatedAt") SELECT id || '-c' || c, id, 'Category ' || c, c, now() FROM size, generate_series(1, 8) c`);
await run("dishes", `INSERT INTO "MenuItem" (id, "restaurantId", "categoryId", "kitchenStationId", name, description, "basePrice", "updatedAt")
  SELECT id || '-m' || m, id, id || '-c' || (m % 8 + 1), id || '-s' || (m % 2 + 1), 'Dish ' || m, 'Made fresh for the test', 200 + m * 15, now() FROM size, generate_series(1, 60) m`);
await run("customers", `INSERT INTO "Customer" (id, "restaurantId", name, email, phone, "loyaltyPoints", "totalVisits", "createdAt", "updatedAt")
  SELECT id || '-k' || k, id, 'Guest ' || k, 'g' || k || '.' || id || '@example.invalid', '+92300' || lpad((r * 100000 + k)::text, 7, '0'), k % 500, k % 20, now() - (k % 180) * interval '1 day', now() FROM size, generate_series(1, customers) k`);
await run("visits", `INSERT INTO "DiningSession" (id, "restaurantId", "tableId", status, "openedAt", "closedAt")
  SELECT id || '-v' || n, id, id || '-t' || (n % ${TABLES} + 1), 'CLOSED', t.at, t.at + interval '50 minutes' FROM size, generate_series(1, orders) n, LATERAL (SELECT now() - interval '1 hour' - (n::float / orders) * interval '180 days' AS at) t`);
await run("orders", `INSERT INTO "Order" (id, "restaurantId", "tableId", "customerId", "diningSessionId", "orderNumber", "orderType", "guestName", status, subtotal, "taxAmount", "serviceCharge", "discountAmount", "totalAmount", "createdAt", "approvedAt", "readyAt", "servedAt", "completedAt", "updatedAt")
  SELECT id || '-o' || n, id, id || '-t' || (n % ${TABLES} + 1), CASE WHEN n % 3 > 0 THEN id || '-k' || (n % customers + 1) END, id || '-v' || n, 'H' || lpad(n::text, 6, '0'),
    (CASE n % 10 WHEN 0 THEN 'TAKEAWAY' WHEN 1 THEN 'DELIVERY' ELSE 'DINE_IN' END)::"OrderType", 'Guest ' || n, (CASE WHEN n % 20 = 0 THEN 'CANCELLED' ELSE 'COMPLETED' END)::"OrderStatus",
    1000, 50, 0, 0, 1050, t.at, t.at + interval '1 minute', t.at + interval '20 minutes', t.at + interval '25 minutes', CASE WHEN n % 20 > 0 THEN t.at + interval '45 minutes' END, t.at + interval '45 minutes'
  FROM size, generate_series(1, orders) n, LATERAL (SELECT now() - interval '1 hour' - (n::float / orders) * interval '180 days' AS at) t`);
await run("order items", `INSERT INTO "OrderItem" (id, "orderId", "menuItemId", "kitchenStationId", "nameSnapshot", "unitPrice", quantity)
  SELECT id || '-i' || n || '-' || p, id || '-o' || n, id || '-m' || ((n * p) % 60 + 1), id || '-s' || ((n * p) % 2 + 1), 'Dish ' || ((n * p) % 60 + 1), 500, 1 FROM size, generate_series(1, orders) n, generate_series(1, 2) p`);
await run("payments", `INSERT INTO "Payment" (id, "restaurantId", "orderId", amount, "totalPaid", method, status, "createdAt", "updatedAt")
  SELECT 'p-' || id, "restaurantId", id, "totalAmount", "totalAmount", (CASE WHEN length(id) % 2 = 0 THEN 'CASH' ELSE 'CARD' END)::"PaymentMethod", 'SUCCEEDED', "completedAt", "completedAt" FROM "Order" WHERE status = 'COMPLETED'`);
await run("refunds", `INSERT INTO "PaymentRefund" (id, "restaurantId", "paymentId", "orderId", amount, reason, "createdAt") SELECT 'f-' || id, "restaurantId", id, "orderId", 100, 'Cold food', "createdAt" + interval '5 minutes' FROM "Payment" WHERE hashtext(id) % 100 = 0`);
await run("ingredients", `INSERT INTO "Ingredient" (id, "restaurantId", name, "baseUnit", "purchaseUnit", "averageCost", "updatedAt") SELECT id || '-g' || g, id, 'Ingredient ' || g, 'g', 'kg', 0.5, now() FROM size, generate_series(1, 40) g`);
await run("batches", `INSERT INTO "IngredientBatch" (id, "restaurantId", "ingredientId", received, remaining, "unitCost") SELECT 'b-' || id, "restaurantId", id, 9000000, 9000000, 0.5 FROM "Ingredient"`);
await run("stock movements", `INSERT INTO "StockMovement" (id, "restaurantId", "ingredientId", type, quantity, "unitCost", cost, "orderId", "createdAt")
  SELECT 'w-' || o.id || '-' || p, o."restaurantId", o."restaurantId" || '-g' || (abs(hashtext(o.id)) % 40 + 1), 'CONSUMPTION', -150, 0.5, 75, o.id, o."createdAt" FROM "Order" o, generate_series(1, 2) p WHERE o.status = 'COMPLETED'`);
await run("recipes", `INSERT INTO "Recipe" (id, "restaurantId", "menuItemId", name, "updatedAt") SELECT 'e-' || id, "restaurantId", id, name, now() FROM "MenuItem"`);
await run("recipe lines", `INSERT INTO "RecipeLine" (id, "recipeId", "ingredientId", quantity, unit) SELECT 'l-' || m.id || '-' || p, 'e-' || m.id, m."restaurantId" || '-g' || ((abs(hashtext(m.id)) + p) % 40 + 1), 150, 'g' FROM "MenuItem" m, generate_series(1, 2) p`);
await run("inventory settings", `INSERT INTO "InventorySettings" (id, "restaurantId", enabled, "enabledAt") SELECT 'n-' || id, id, true, now() - interval '180 days' FROM size`);
await run("expenses", `INSERT INTO "Expense" (id, "restaurantId", title, "categoryCode", amount, date, status, "paidAmount") SELECT 'x-' || id || '-' || n, id, 'Expense ' || n, '6020', 500 + n, now() - n * interval '9 hours', 'APPROVED', 500 + n FROM size, generate_series(1, 480) n`);
await run("reviews", `INSERT INTO "Review" (id, "restaurantId", "customerId", rating, comment, "createdAt") SELECT 'q-' || id, "restaurantId", "customerId", abs(hashtext(id)) % 5 + 1, 'A made-up comment', "completedAt" FROM "Order" WHERE status = 'COMPLETED' AND abs(hashtext(id)) % 10 = 0`);
await run("complaints", `INSERT INTO "Complaint" (id, "restaurantId", reference, title, category, "categoryGroup", source, description, status, "createdAt", "updatedAt") SELECT 'z-' || id || '-' || n, id, 'C-' || n, 'Late order', 'SLOW_SERVICE', 'SERVICE', 'STAFF', 'A made-up complaint', 'RESOLVED', now() - n * interval '1 day', now() FROM size, generate_series(1, 150) n`);
await run("bookings", `INSERT INTO "TableBooking" (id, "restaurantId", type, status, "guestName", "guestPhone", "partySize", "reservedFor", "createdAt", "updatedAt") SELECT 'k-' || id || '-' || n, id, 'RESERVATION', 'SEATED', 'Guest ' || n, '+923000000000', 4, now() - n * interval '10 hours', now() - n * interval '11 hours', now() FROM size, generate_series(1, 400) n`);
await run("riders", `INSERT INTO "DeliveryRider" (id, "restaurantId", "riderCode", name, phone, "updatedAt") SELECT id || '-d', id, 'LOAD' || r, 'Rider ' || r, '+923111111111', now() FROM size`);
await run("deliveries", `INSERT INTO "Delivery" (id, "restaurantId", "orderId", "riderId", "deliveryCode", "customerName", "customerPhone", "deliveryAddress", "orderAmount", "paymentStatus", status, "actualDeliveryAt", "createdAt", "updatedAt")
  SELECT 'd-' || id, "restaurantId", id, "restaurantId" || '-d', 'D' || id, "guestName", '+923000000000', 'Test street 1', "totalAmount", 'SUCCEEDED', 'DELIVERED', "completedAt", "createdAt", "updatedAt" FROM "Order" WHERE "orderType" = 'DELIVERY' AND status = 'COMPLETED'`);
await run("points", `INSERT INTO "LoyaltyTransaction" (id, "restaurantId", "customerId", "orderId", "pointsDelta", reason, "createdAt") SELECT 'y-' || id, "restaurantId", "customerId", id, 10, 'Order', "completedAt" FROM "Order" WHERE status = 'COMPLETED' AND "customerId" IS NOT NULL`);
await run("shifts", `INSERT INTO "StaffShift" (id, "restaurantId", "userId", "clockInAt", "clockOutAt", "totalMinutes") SELECT 'h-' || u.id || '-' || n, u."restaurantId", u.id, now() - n * interval '1 day', now() - n * interval '1 day' + interval '8 hours', 480 FROM "User" u, generate_series(1, 180) n`);
await run("activity", `INSERT INTO "StaffActivityLog" (id, "restaurantId", "userId", action, "entityType", "entityId", "createdAt") SELECT 'a-' || id, "restaurantId", "restaurantId" || '-u1', 'Completed order ' || "orderNumber", 'Order', id, "completedAt" FROM "Order" WHERE status = 'COMPLETED'`);
await db.query("SET session_replication_role = DEFAULT");
await db.query("VACUUM ANALYZE");
console.log((await db.query("SELECT pg_size_pretty(pg_database_size(current_database())) AS size")).rows[0].size);
await db.end();
