import type { Client } from "pg";

const TOTALS: Record<string, string> = {
  "Order totals": `SELECT SUM("totalAmount") FROM "Order"`,
  "Payments received": `SELECT SUM(amount) FROM "Payment" WHERE status = 'SUCCEEDED'`,
  "Payments refunded": `SELECT SUM(amount) FROM "Payment" WHERE status = 'REFUNDED'`,
  Expenses: `SELECT SUM(amount) FROM "Expense"`,
  "Expense payments": `SELECT SUM(amount) FROM "ExpensePayment"`,
  "Supplier payments": `SELECT SUM(amount) FROM "SupplierPayment"`,
  "Ledger debits": `SELECT SUM(debit) FROM "JournalLine"`,
  "Ledger credits": `SELECT SUM(credit) FROM "JournalLine"`,
  "Stock on hand": `SELECT SUM(remaining) FROM "IngredientBatch"`,
  "Loyalty points": `SELECT SUM("loyaltyPoints") FROM "Customer"`,
};

export interface Facts {
  rows: Record<string, number>;
  /** Fingerprint of every row in a table, so even one changed letter shows. */
  marks: Record<string, string>;
  totals: Record<string, string>;
}

export const tableNames = async (client: Client) =>
  (await client.query<{ name: string }>(`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY 1`)).rows.map((r) => r.name);

/** Call inside a read-only transaction, so all numbers belong to the same moment. */
export async function readFacts(client: Client): Promise<Facts> {
  const facts: Facts = { rows: {}, marks: {}, totals: {} };
  for (const name of await tableNames(client)) {
    const { rows: [row] } = await client.query(`SELECT COUNT(*)::int AS rows, COALESCE(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') AS mark FROM "${name}" t`);
    facts.rows[name] = row.rows;
    facts.marks[name] = row.mark;
  }
  for (const [name, sql] of Object.entries(TOTALS)) facts.totals[name] = String(Object.values((await client.query(sql)).rows[0])[0] ?? 0);
  return facts;
}

/** Differences in tables that existed before. Tables added since then are not listed. */
export const changedFacts = (before: Facts, after: Facts) => [
  ...Object.keys(before.rows).filter((t) => before.marks[t] !== after.marks[t]).map((t) => `${t}: ${before.rows[t]} rows before, ${after.rows[t] ?? "table missing"} after${before.rows[t] === after.rows[t] ? ", contents differ" : ""}`),
  ...Object.keys(before.totals).filter((t) => before.totals[t] !== after.totals[t]).map((t) => `${t}: ${before.totals[t]} before, ${after.totals[t]} after`),
];

export const allRows = (facts: Facts) => Object.values(facts.rows).reduce((sum, n) => sum + n, 0);
