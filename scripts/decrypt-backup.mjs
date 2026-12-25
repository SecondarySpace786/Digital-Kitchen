// Offline recovery for protected backups: needs only Node, no app and no database.
//
//   node scripts/decrypt-backup.mjs <output> <input> [more parts in order]
//
// Set BACKUP_SECRET to the backup password (downloaded files) or to the server's
// encryption key (files copied straight from backup storage).
import { createDecipheriv, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [output, ...inputs] = process.argv.slice(2);
const secret = process.env.BACKUP_SECRET;
if (!output || !inputs.length || !secret) {
  console.error("Usage: BACKUP_SECRET=... node scripts/decrypt-backup.mjs <output> <input> [parts...]");
  process.exit(1);
}

const data = Buffer.concat(inputs.map((file) => readFileSync(file)));
if (data.subarray(0, 6).toString() !== "TOSBK1") {
  console.error("This is not an encrypted backup file.");
  process.exit(1);
}

const key = scryptSync(secret, data.subarray(6, 22), 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(22, 34));
decipher.setAuthTag(data.subarray(-16));
try {
  writeFileSync(output, Buffer.concat([decipher.update(data.subarray(34, -16)), decipher.final()]));
  console.log(`Written ${output}`);
} catch {
  console.error("Wrong password or key, or the file is damaged.");
  process.exit(1);
}
