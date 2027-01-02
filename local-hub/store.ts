import { randomUUID } from "node:crypto";
import { existsSync, statfsSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { HubEvent } from "@/lib/local-hub/model";
import type { LogRow } from "@/lib/local-hub/protocol";

/** Each entry brings the database one version further. Never change one that was released: add the next. */
const MIGRATIONS = [`
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE devices (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  CREATE TABLE codes (hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, used_at INTEGER, data TEXT NOT NULL) STRICT;
  CREATE TABLE orders (id TEXT PRIMARY KEY, cloud_id TEXT UNIQUE, is_open INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL) STRICT;
  CREATE INDEX orders_open ON orders (is_open);
  CREATE TABLE tables (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  CREATE TABLE requests (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  CREATE TABLE sales (id TEXT PRIMARY KEY, local_reference TEXT NOT NULL UNIQUE, order_id TEXT, cash INTEGER NOT NULL, status TEXT NOT NULL, accepted_at INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
  CREATE TABLE operations (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_try INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, data TEXT NOT NULL, result TEXT) STRICT;
  CREATE INDEX operations_waiting ON operations (status, seq);
  CREATE INDEX operations_subject ON operations (subject, status);
  CREATE TABLE answers (id TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL) STRICT;
  CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, data TEXT NOT NULL) STRICT;
  CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, device_id TEXT, message TEXT NOT NULL) STRICT;
  CREATE TABLE printers (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  CREATE TABLE jobs (id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, status TEXT NOT NULL, created_at INTEGER NOT NULL, next_try INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL) STRICT;
  CREATE INDEX jobs_waiting ON jobs (status, created_at);
`];

const DAY = 86_400_000;
type Row = Record<string, string | number | null>;
/** Simple tables that hold one document per id. */
type Shelf = "devices" | "tables" | "requests" | "printers";

export class DamagedDatabaseError extends Error {}
export class DiskFullError extends Error {}

/** Everything the Hub must not forget. A change is on the disk before anybody hears that it happened. */
export class Store {
  private db: DatabaseSync;
  private prepared = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
  private depth = 0;

  constructor(readonly path: string) {
    this.db = new DatabaseSync(path, { timeout: 5000 });
    try {
      this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA wal_autocheckpoint = 500;");
      const problem = this.check();
      if (problem) throw new DamagedDatabaseError(problem);
      this.migrate();
    } catch (error) {
      this.db.close();
      // A damaged file is reported and left alone. Replacing it is a person's decision.
      throw error instanceof DamagedDatabaseError || !/malformed|not a database/i.test(String(error)) ? error : new DamagedDatabaseError(String((error as Error).message));
    }
  }

  private migrate() {
    const version = Number((this.db.prepare("PRAGMA user_version").get() as Row).user_version);
    if (version > MIGRATIONS.length) throw new Error("This data was written by a newer version of the Local Hub. Install the newest version.");
    // A program from before the update can still open this copy.
    const kept = `${this.path}.before-v${MIGRATIONS.length}`;
    if (version && version < MIGRATIONS.length && !existsSync(kept)) this.copyTo(kept);
    for (let next = version; next < MIGRATIONS.length; next++) this.tx(() => { this.db.exec(MIGRATIONS[next]); this.db.exec(`PRAGMA user_version = ${next + 1}`); });
    if (!this.meta("epoch")) this.setMeta("epoch", randomUUID());
  }

  /** What is wrong with the file, or null. */
  check(): string | null {
    const rows = this.db.prepare("PRAGMA quick_check(5)").all() as Row[];
    return rows.length === 1 && rows[0].quick_check === "ok" ? null : rows.map((r) => r.quick_check).join("; ");
  }

  private sql(text: string) {
    let statement = this.prepared.get(text);
    if (!statement) this.prepared.set(text, (statement = this.db.prepare(text)));
    return statement;
  }
  all<T = Row>(text: string, ...values: SQLInputValue[]) { return this.sql(text).all(...values) as T[]; }
  get<T = Row>(text: string, ...values: SQLInputValue[]) { return this.sql(text).get(...values) as T | undefined; }
  run(text: string, ...values: SQLInputValue[]) { return this.sql(text).run(...values); }

  /** All of it or none of it. */
  tx<T>(work: () => T): T {
    if (this.depth) return work();
    this.db.exec("BEGIN IMMEDIATE");
    this.depth++;
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      try { this.db.exec("ROLLBACK"); } catch { /* SQLite already rolled back. */ }
      throw /disk is full|disk I\/O/i.test(String(error)) ? new DiskFullError("The Hub's disk is full or failing. Nothing was saved.") : error;
    } finally {
      this.depth--;
    }
  }

  meta(key: string) { return this.get<{ value: string }>("SELECT value FROM meta WHERE key = ?", key)?.value ?? null; }
  setMeta(key: string, value: string | null) {
    if (value === null) this.run("DELETE FROM meta WHERE key = ?", key);
    else this.run("INSERT INTO meta VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value);
  }
  json<T>(key: string) { const value = this.meta(key); return value ? (JSON.parse(value) as T) : null; }

  list<T>(shelf: Shelf) { return this.all<{ data: string }>(`SELECT data FROM ${shelf}`).map((r) => JSON.parse(r.data) as T); }
  find<T>(shelf: Shelf, id: string) { const row = this.get<{ data: string }>(`SELECT data FROM ${shelf} WHERE id = ?`, id); return row ? (JSON.parse(row.data) as T) : null; }
  put(shelf: Shelf, item: { id: string }) { this.run(`INSERT INTO ${shelf} VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data`, item.id, JSON.stringify(item)); }
  remove(shelf: Shelf, id: string) { this.run(`DELETE FROM ${shelf} WHERE id = ?`, id); }

  event(event: Omit<HubEvent, "seq">): HubEvent {
    const { lastInsertRowid } = this.run("INSERT INTO events (at, data) VALUES (?, ?)", Date.parse(event.at), JSON.stringify(event));
    return { ...event, seq: Number(lastInsertRowid) };
  }
  /** Changes with every accepted action, so an unchanged one means that a new backup would hold nothing new. */
  get lastOperation() { return Number(this.get<{ seq: number }>("SELECT seq FROM sqlite_sequence WHERE name = 'operations'")?.seq ?? 0); }
  get seq() { return Number(this.get<{ seq: number }>("SELECT seq FROM sqlite_sequence WHERE name = 'events'")?.seq ?? 0); }

  /** A note about the work must never stop the work, for example while the disk is full. */
  log(kind: string, message: string, deviceId: string | null = null) { try { this.run("INSERT INTO logs (at, kind, device_id, message) VALUES (?, ?, ?, ?)", Date.now(), kind, deviceId, message.slice(0, 500)); } catch (error) { console.error(message, error); } }
  logs(deviceId: string | null = null, before: number | null = null, limit = 100): LogRow[] {
    return this.all<{ id: number; at: number; kind: string; device_id: string | null; message: string }>(
      "SELECT * FROM logs WHERE (?1 IS NULL OR device_id = ?1) AND (?2 IS NULL OR id < ?2) ORDER BY id DESC LIMIT ?3", deviceId, before, limit,
    ).map((r) => ({ id: r.id, at: new Date(r.at).toISOString(), kind: r.kind, message: r.message, deviceId: r.device_id }));
  }

  /** Removes what nobody needs any more. Work the cloud does not have yet is never touched. */
  tidy(now = Date.now()) {
    this.tx(() => {
      this.run("DELETE FROM events WHERE at < ?", now - 3 * DAY);
      this.run("DELETE FROM logs WHERE at < ? OR id <= (SELECT MAX(id) - 20000 FROM logs)", now - 90 * DAY);
      this.run("DELETE FROM codes WHERE expires_at < ?", now - DAY);
      this.run("DELETE FROM answers WHERE at < ?", now - 7 * DAY);
      this.run("DELETE FROM jobs WHERE status = 'DONE' AND created_at < ?", now - 30 * DAY);
      this.run("DELETE FROM operations WHERE status NOT IN ('PENDING', 'REVIEW') AND created_at < ?", now - 30 * DAY);
      this.run("DELETE FROM sales WHERE status IN ('SYNCED', 'DISCARDED') AND accepted_at < ?", now - 30 * DAY);
      this.run("DELETE FROM orders WHERE is_open = 0 AND updated_at < ? AND id NOT IN (SELECT subject FROM operations WHERE status IN ('PENDING', 'REVIEW'))", now - 7 * DAY);
    });
  }

  size() { return statSync(this.path).size + (statSync(`${this.path}-wal`, { throwIfNoEntry: false })?.size ?? 0); }
  free() { try { const disk = statfsSync(dirname(this.path)); return disk.bavail * disk.bsize; } catch { return null; } }
  /** A consistent copy while the Hub keeps working. */
  copyTo(path: string) { this.db.prepare("VACUUM INTO ?").run(path); }
  close() { this.prepared.clear(); try { this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); } catch { /* The next start reads the log. */ } this.db.close(); }
}
