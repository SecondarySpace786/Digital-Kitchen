import "server-only";
import { Client } from "pg";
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

function drop(client: Client) {
  feed.client = null;
  const lost = [...feed.subscribers];
  feed.subscribers.clear();
  lost.forEach((subscriber) => subscriber.onLost());
  void retire(client);
}

async function connect() {
  const client = new Client({ connectionString: listenerUrl(), keepAlive: true });
  client.on("error", () => drop(client));
  client.on("end", () => drop(client));
  client.on("notification", ({ payload }) => {
    if (!payload) return;
    const { r, t, k } = JSON.parse(payload) as { r: string; t: Topic; k: string[] };
    feed.subscribers.forEach((s) => s.onChange({ restaurantId: r, topic: t, keys: k }));
  });

  await client.connect();
  await client.query(`LISTEN ${CHANNEL}`);
  const { rowCount } = await client.query(
    "SELECT 1 FROM pg_trigger WHERE tgname = 'tableos_realtime' LIMIT 1"
  );
  if (!rowCount) {
    await retire(client);
    throw new Error("Real-time triggers are missing. Run: pnpm db:realtime");
  }
  return client;
}

/** Shares one database connection between every stream on this server instance. */
export async function subscribeToChanges(subscriber: ChangeSubscriber) {
  feed.subscribers.add(subscriber);
  try {
    await (feed.client ??= connect());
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
