// After a load run: money, stock and relations must still agree.
// LOAD_DATABASE_URL=... node tests/load/consistency.mjs
import pg from "pg";
import { localUrl } from "./local.mjs";

const db = new pg.Client(localUrl("LOAD_DATABASE_URL"));
await db.connect();
const CHECKS = {
  "orders paid more than their total": `SELECT o.id FROM "Order" o JOIN "Payment" p ON p."orderId" = o.id AND p.status = 'SUCCEEDED' GROUP BY o.id HAVING SUM(p.amount) > o."totalAmount"`,
  "refunds larger than the payment": `SELECT p.id FROM "Payment" p JOIN "PaymentRefund" f ON f."paymentId" = p.id GROUP BY p.id HAVING SUM(f.amount) > p."totalPaid"`,
  "order numbers used twice in one restaurant": `SELECT 1 FROM "Order" GROUP BY "restaurantId", "orderNumber" HAVING count(*) > 1`,
  "receipt numbers used twice": `SELECT 1 FROM "DigitalReceipt" GROUP BY "receiptNumber" HAVING count(*) > 1`,
  "journal entries that do not balance": `SELECT "entryId" FROM "JournalLine" GROUP BY "entryId" HAVING SUM(debit) <> SUM(credit)`,
  "payments under another restaurant than their order": `SELECT p.id FROM "Payment" p JOIN "Order" o ON o.id = p."orderId" WHERE p."restaurantId" <> o."restaurantId"`,
  "dishes of another restaurant on an order": `SELECT i.id FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" JOIN "MenuItem" m ON m.id = i."menuItemId" WHERE m."restaurantId" <> o."restaurantId"`,
  "orders on another restaurant's table": `SELECT o.id FROM "Order" o JOIN "Table" t ON t.id = o."tableId" WHERE t."restaurantId" <> o."restaurantId"`,
  "orders without items": `SELECT o.id FROM "Order" o WHERE NOT EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."orderId" = o.id)`,
  "order totals that differ from their items": `SELECT o.id FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id WHERE o."orderNumber" NOT LIKE 'H%' GROUP BY o.id HAVING SUM(i."unitPrice" * i.quantity) <> o.subtotal`,
  "ingredients whose reserved amount differs from the open orders": `SELECT g.id FROM "Ingredient" g LEFT JOIN (SELECT l->>'ingredientId' AS id, SUM((l->>'quantity')::numeric) AS held FROM "OrderStock" s, jsonb_array_elements(s.lines) l WHERE s.state = 'RESERVED' GROUP BY 1) h ON h.id = g.id WHERE g.reserved <> COALESCE(h.held, 0)`,
  "tables with two open visits": `SELECT "tableId" FROM "DiningSession" WHERE status <> 'CLOSED' GROUP BY "tableId" HAVING count(*) > 1`,
};
let bad = 0;
for (const [name, sql] of Object.entries(CHECKS)) {
  const { rowCount } = await db.query(sql);
  if (rowCount) bad++;
  console.log(`${rowCount ? "WRONG" : "ok   "} ${name}: ${rowCount}`);
}
const { rows: [n] } = await db.query(`SELECT (SELECT count(*)::int FROM "Order" WHERE "orderNumber" NOT LIKE 'H%') AS orders, (SELECT count(*)::int FROM "Payment" WHERE id NOT LIKE 'p-%') AS payments, (SELECT count(*)::int FROM "TableBooking" WHERE id NOT LIKE 'k-%') AS bookings`);
console.log(`Made during the run: ${n.orders} orders, ${n.payments} payments, ${n.bookings} bookings`);
await db.end();
process.exit(bad ? 1 : 0);
