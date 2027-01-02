import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Must be imported before anything that creates a database client. */
const url = process.env.BACKUP_TEST_DATABASE_URL;
if (!url) throw new Error("Set BACKUP_TEST_DATABASE_URL to a disposable local database.");
const { hostname } = new URL(url.replace(/^prisma\+/, ""));
if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
  throw new Error("Backup tests delete data and only run against a local database.");
}

process.env.DATABASE_URL = url;
process.env.BACKUP_STORAGE = "local";
process.env.BACKUP_STORAGE_DIR = mkdtempSync(path.join(os.tmpdir(), "backup-test-"));
process.env.BACKUP_ENCRYPTION_KEY = "integration-test-key";
// Blank values stop .env from supplying live credentials.
for (const name of [
  "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET",
  "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_NOTIFY_TO",
  "SMTP_USER", "SMTP_PASS", "RESEND_API_KEY", "STRIPE_SECRET_KEY", "GEMINI_API_KEY", "GEMINI_TEXT_MODEL", "GEMINI_IMAGE_MODEL",
]) {
  process.env[name] = "";
}
