import { fingerprint, REALTIME_TRIGGER } from "./expected";

/** What a database really contains. Only names and types are read, never a restaurant's rows. */
export interface ActualDatabase {
  columns: { table: string; column: string; type: string }[];
  indexes: { name: string; valid: boolean }[];
  constraints: { name: string; valid: boolean }[];
  enums: { name: string; values: string[] }[];
  triggers: { table: string; enabled: boolean }[];
  functions: { name: string; code: string }[];
  /** Null when Prisma Migrate has never managed this database. */
  updates: { name: string; done: boolean }[] | null;
}

type Run = <Row>(sql: string) => Promise<Row[]>;
const OURS = "'public'::regnamespace";

export async function readDatabase(run: Run): Promise<ActualDatabase> {
  const columns = await run<ActualDatabase["columns"][number]>(`
    SELECT c.relname AS "table", a.attname AS "column", format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END AS type
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
    WHERE c.relnamespace = ${OURS} AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped`);
  const indexes = await run<ActualDatabase["indexes"][number]>(`
    SELECT c.relname AS name, i.indisvalid AS valid FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relnamespace = ${OURS}`);
  const constraints = await run<ActualDatabase["constraints"][number]>(`
    SELECT conname AS name, convalidated AS valid FROM pg_constraint WHERE connamespace = ${OURS}`);
  const enums = await run<ActualDatabase["enums"][number]>(`
    SELECT t.typname AS name, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS values
    FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid WHERE t.typnamespace = ${OURS} GROUP BY 1`);
  const triggers = await run<ActualDatabase["triggers"][number]>(`
    SELECT c.relname AS "table", t.tgenabled <> 'D' AS enabled FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE c.relnamespace = ${OURS} AND t.tgname = '${REALTIME_TRIGGER}'`);
  const functions = await run<ActualDatabase["functions"][number]>(`SELECT proname AS name, prosrc AS code FROM pg_proc WHERE pronamespace = ${OURS}`);
  const managed = columns.some((c) => c.table === "_prisma_migrations");
  const updates = managed
    ? await run<{ name: string; done: boolean }>(`
        SELECT migration_name AS name, bool_or(finished_at IS NOT NULL) AS done FROM "_prisma_migrations" WHERE rolled_back_at IS NULL GROUP BY 1`)
    : null;
  return { columns, indexes, constraints, enums, triggers, functions: functions.map((f) => ({ name: f.name, code: fingerprint(f.code) })), updates };
}
