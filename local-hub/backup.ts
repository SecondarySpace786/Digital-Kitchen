import { createCipheriv, createDecipheriv, randomBytes, randomInt, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { Problem } from "./problem";
import type { Secrets } from "./secrets";
import { writeSafely } from "./secrets";
import { Store } from "./store";

const MAGIC = "TABLEOS-HUB-BACKUP-1";
const KEEP_HOURLY = 24;
const KEEP_DAILY = 14;
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const newRecoveryCode = () => Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")).join("-");
const keyOf = (code: string, salt: Buffer) => scryptSync(code.toUpperCase().replace(/[^A-Z0-9]/g, ""), salt, 32, { N: 2 ** 15, r: 8, maxmem: 64 * 1024 * 1024 });

/** One encrypted file with the database and the Hub's identity. Without the recovery code it cannot be read. */
export function seal(database: Buffer, secrets: Secrets, createdAt = new Date()): Buffer {
  const salt = randomBytes(16), iv = randomBytes(12);
  const head = Buffer.from(JSON.stringify({ magic: MAGIC, createdAt: createdAt.toISOString(), hubId: secrets.hubId, restaurant: secrets.restaurantName, salt: salt.toString("base64"), iv: iv.toString("base64") }) + "\n");
  const identity = Buffer.from(JSON.stringify(secrets));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(identity.length);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secrets.recoveryCode, salt), iv).setAAD(head);
  const body = Buffer.concat([cipher.update(gzipSync(Buffer.concat([length, identity, database]))), cipher.final()]);
  return Buffer.concat([head, cipher.getAuthTag(), body]);
}

export function open(file: Buffer, code: string): { database: Buffer; secrets: Secrets; createdAt: string } {
  const end = file.indexOf(10) + 1;
  let head: { magic?: string; createdAt: string; salt: string; iv: string } | null = null;
  try { head = JSON.parse(file.subarray(0, end).toString("utf8")); } catch { /* Reported below. */ }
  if (head?.magic !== MAGIC) throw new Problem("NOT_A_BACKUP", "This file is not a Local Hub backup.");
  const decipher = createDecipheriv("aes-256-gcm", keyOf(code, Buffer.from(head.salt, "base64")), Buffer.from(head.iv, "base64")).setAAD(file.subarray(0, end));
  decipher.setAuthTag(file.subarray(end, end + 16));
  try {
    const content = gunzipSync(Buffer.concat([decipher.update(file.subarray(end + 16)), decipher.final()]));
    const size = content.readUInt32BE(0);
    return { secrets: JSON.parse(content.subarray(4, 4 + size).toString("utf8")) as Secrets, database: content.subarray(4 + size), createdAt: head.createdAt };
  } catch {
    throw new Problem("WRONG_RECOVERY_CODE", "The recovery code does not fit, or the file is damaged.");
  }
}

export class Backups {
  message: string | null = null;
  constructor(private store: Store, private secrets: () => Secrets | null, private folder: string, private work: string) { mkdirSync(folder, { recursive: true }); }
  private files = () => readdirSync(this.folder).filter((f) => /^tableos-hub-.*\.backup$/.test(f)).sort();
  last() { const file = this.files().at(-1); return file ? statSync(join(this.folder, file)).mtime.toISOString() : null; }
  status() { return { lastAt: this.last(), folder: this.folder, protected: this.secrets() !== null, message: this.message }; }

  make(now = new Date()) {
    const secrets = this.secrets();
    if (!secrets) throw new Problem("NOT_PAIRED", "Connect this Hub to your restaurant first.");
    const copy = join(this.work, `copy-${randomUUID()}.db`);
    try {
      this.store.copyTo(copy);
      writeSafely(join(this.folder, `tableos-hub-${now.toISOString().replace(/[:.]/g, "-")}.backup`), seal(readFileSync(copy), secrets, now));
      this.message = null;
      this.thin();
    } catch (error) {
      this.message = error instanceof Problem ? error.message : `The last backup failed: ${(error as Error).message}`;
      this.store.log("BACKUP", this.message);
      throw new Problem("BACKUP_FAILED", this.message);
    } finally {
      rmSync(copy, { force: true });
    }
    return this.status();
  }

  /** Keeps the last day hour by hour and two weeks day by day. */
  private thin() {
    const files = this.files().reverse();
    const days = new Set<string>();
    files.forEach((file, index) => {
      const day = file.slice(12, 22);
      const keep = index < KEEP_HOURLY || (!days.has(day) && days.size < KEEP_DAILY);
      days.add(day);
      if (!keep) rmSync(join(this.folder, file));
    });
  }
}

/** Puts a backup in place while the Hub is stopped. What was there is kept beside it, never deleted. */
export function restoreFiles(folder: string, file: Buffer, code: string, saveSecrets: (secrets: Secrets) => void, now = Date.now()) {
  const { database, secrets, createdAt } = open(file, code);
  const fresh = join(folder, `restore-${randomUUID()}.db`);
  writeFileSync(fresh, database, { flush: true });
  const check = new Store(fresh);
  check.tx(() => {
    // Numbers and times devices remember from before mean nothing for the restored data.
    check.setMeta("epoch", randomUUID());
    check.setMeta("restoredFrom", createdAt);
    check.log("BACKUP", `Restored from the backup of ${createdAt}`);
  });
  check.close();
  const current = join(folder, "hub.db");
  for (const part of ["", "-wal", "-shm"]) if (existsSync(current + part)) renameSync(current + part, join(folder, `${basename(current)}.before-restore-${now}${part}`));
  renameSync(fresh, current);
  saveSecrets(secrets);
  return { createdAt, secrets };
}
