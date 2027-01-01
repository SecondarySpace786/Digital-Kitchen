import { existsSync } from "node:fs";
import { Client } from "pg";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");

const LOCAL = ["localhost", "127.0.0.1", "[::1]"];

export interface Target {
  client: Client;
  /** Short, safe to print: never contains the user name or password. */
  id: string;
  isLocal: boolean;
  lines: string[];
}

export const isLocalUrl = (url: string) => LOCAL.includes(new URL(url).hostname);

export async function connectTo(url = process.env.DATABASE_URL): Promise<Target> {
  if (!url) throw new Error("DATABASE_URL is not set.");
  const address = new URL(url);
  // The same certificate check as today, asked for by its exact name so that pg does not print a warning.
  if (address.searchParams.get("sslmode") === "require") address.searchParams.set("sslmode", "verify-full");
  const client = new Client({ connectionString: address.toString(), connectionTimeoutMillis: 15_000, application_name: "tableos-db-tools" });
  await client.connect();
  const { rows: [about] } = await client.query(`SELECT current_database() AS name, current_schema() AS schema, current_setting('server_version') AS version,
    current_setting('neon.project_id', true) AS project, current_setting('neon.branch_id', true) AS branch, pg_size_pretty(pg_database_size(current_database())) AS size`);
  return {
    client,
    id: `${isLocalUrl(url) ? "local" : address.hostname.split(".")[0].replace(/-pooler$/, "")}/${about.name}`,
    isLocal: isLocalUrl(url),
    lines: [
      `Server     ${address.hostname}`,
      `Database   ${about.name}, schema ${about.schema}, ${about.size}, PostgreSQL ${about.version}`,
      ...(about.project ? [`Neon       project ${about.project}, branch ${about.branch}`] : []),
    ],
  };
}

/** Runs a script's work and ends with a plain message instead of a stack trace. */
export function main(work: () => Promise<number | void>) {
  work().then((code) => process.exit(code ?? 0)).catch((error) => {
    console.error(`\nStopped: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
}
