import "server-only";
import { Client, type QueryConfig } from "pg";
import type { Topic } from "@/lib/realtime/topics";

export interface ChangeEvent {
  restaurantId: string;
  topic: Topic;
  keys: string[];
}

export interface ChangeSubscriber {
  onChange: (event: ChangeEvent) => void;
  onLost: () => void;
}

interface Feed {
  subscribers: Set<ChangeSubscriber>;
  client: Promise<Client> | null;
}

const CHANNEL = "tableos_changes";
const CONNECT_TIMEOUT_MS = 10_000;
/** A connection can die without a word. Asking it something regularly is the only way to notice. */
const HEARTBEAT_MS = 25_000;
const HEARTBEAT_TIMEOUT_MS = 8_000;
const globalForFeed = globalThis as unknown as { tableosFeed?: Feed };
const feed: Feed = (globalForFeed.tableosFeed ??= { subscribers: new Set(), client: null });

/**
 * LISTEN needs a session connection, which Neon's "-pooler" hosts do not keep.
 * `pg` already verifies the certificate for these SSL modes but warns that it will stop,
 * so full verification is spelled out. DATABASE_URL itself stays as Prisma expects it.
 */
export function toListenerUrl(url: string) {
  const direct = url.replace("-pooler.", ".");
  if (direct.includes("uselibpqcompat=true")) return direct;
  return direct.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/, "$1verify-full");
}

function listenerUrl() {
  const url = process.env.REALTIME_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  return toListenerUrl(url);
}

/** Detaches first, so a connection we are done with cannot affect its replacement. */
async function retire(client: Client) {
  client.removeAllListeners();
  client.on("error", () => {});
  await client.end().catch(() => {});
}

/** Ends itself once the connection is no longer the shared one. */
function watch(client: Client, connection: Promise<Client>) {
  const timer = setInterval(() => {
    if (feed.client !== connection) return clearInterval(timer);
    client.query({ text: "SELECT 1", query_timeout: HEARTBEAT_TIMEOUT_MS } as QueryConfig).catch(() => {
      clearInterval(timer);
      if (feed.client === connection) drop(client);
    });
  }, HEARTBEAT_MS);
  timer.unref?.();
}

function drop(client: Client) {
  feed.client = null;
  const lost = [...feed.subscribers];
  feed.subscribers.clear();
  lost.forEach((subscriber) => subscriber.onLost());
  void retire(client);
}

async function connect() {
  const client = new Client({ connectionString: listenerUrl(), keepAlive: true, connectionTimeoutMillis: CONNECT_TIMEOUT_MS });
  client.on("error", () => drop(client));
  client.on("end", () => drop(client));
  client.on("notification", ({ payload }) => {
    if (!payload) return;
    const { r, t, k } = JSON.parse(payload) as { r: string; t: Topic; k: string[] };
    feed.subscribers.forEach((s) => s.onChange({ restaurantId: r, topic: t, keys: k }));
  });

  try {
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
    const { rowCount } = await client.query("SELECT 1 FROM pg_trigger WHERE tgname = 'tableos_realtime' LIMIT 1");
    if (!rowCount) throw new Error("Real-time triggers are missing. Run: pnpm db:realtime");
    return client;
  } catch (error) {
    await retire(client);
    throw error;
  }
}

/** Shares one database connection between every stream on this server instance. */
export async function subscribeToChanges(subscriber: ChangeSubscriber) {
  feed.subscribers.add(subscriber);
  try {
    if (!feed.client) {
      const connection = (feed.client = connect());
      void connection.then((client) => watch(client, connection), () => {});
    }
    await feed.client;
  } catch (error) {
    feed.client = null;
    feed.subscribers.delete(subscriber);
    throw error;
  }

  return () => {
    feed.subscribers.delete(subscriber);
    if (feed.subscribers.size > 0 || !feed.client) return;
    const idle = feed.client;
    feed.client = null;
    void idle.then(retire).catch(() => {});
  };
}
