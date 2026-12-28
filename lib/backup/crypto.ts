import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/errors";

/**
 * Container layout, readable by scripts/decrypt-backup.mjs:
 * "TOSBK1" | salt(16) | iv(12) | AES-256-GCM ciphertext | tag(16)
 * Key = scrypt(secret, salt, 32) with N=32768, r=8, p=1.
 */
const MAGIC = Buffer.from("TOSBK1");
const SALT = 16;
const IV = 12;
const TAG = 16;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

export const isEncrypted = (data: Uint8Array) =>
  data.length > MAGIC.length && MAGIC.equals(data.subarray(0, MAGIC.length));

export function encrypt(data: Uint8Array, secret: string): Buffer {
  const salt = randomBytes(SALT);
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", scryptSync(secret, salt, 32, SCRYPT), iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, body, cipher.getAuthTag()]);
}

export function decrypt(data: Uint8Array, secret: string): Buffer {
  const buffer = Buffer.from(data);
  const saltEnd = MAGIC.length + SALT;
  const ivEnd = saltEnd + IV;
  if (!isEncrypted(buffer) || buffer.length < ivEnd + TAG) {
    throw new AppError("This is not an encrypted backup file.", 400, "INVALID_BACKUP_FILE");
  }
  const key = scryptSync(secret, buffer.subarray(MAGIC.length, saltEnd), 32, SCRYPT);
  const decipher = createDecipheriv("aes-256-gcm", key, buffer.subarray(saltEnd, ivEnd));
  decipher.setAuthTag(buffer.subarray(buffer.length - TAG));
  try {
    return Buffer.concat([decipher.update(buffer.subarray(ivEnd, buffer.length - TAG)), decipher.final()]);
  } catch {
    throw new AppError("Wrong backup password, or the file is damaged.", 400, "WRONG_PASSWORD");
  }
}

/** Server-side secret for stored backups and signatures. Keep it stable across deployments. */
export function serverSecret(): string {
  const secret =
    process.env.BACKUP_ENCRYPTION_KEY || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new AppError("Set BACKUP_ENCRYPTION_KEY to use backups.", 503, "BACKUP_NOT_CONFIGURED");
  }
  return secret;
}

export const sign = (data: string) =>
  createHmac("sha256", `tableos-backup-signature:${serverSecret()}`).update(data).digest("hex");

export function verifySignature(data: string, signature: unknown): boolean {
  if (typeof signature !== "string") return false;
  const expected = Buffer.from(sign(data));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
