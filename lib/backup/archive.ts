import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { AppError } from "@/lib/errors";
import { sha256, sign, verifySignature } from "@/lib/backup/crypto";
import { fromLegacyDocument } from "@/lib/backup/legacy";
import { ENTITIES, SETTINGS_MODELS, type ModelName, type Row } from "@/lib/backup/registry";

export const BACKUP_FORMAT = "tableos-backup";
export const SCHEMA_VERSION = 2;

export const LIMITS = {
  fileBytes: 150 * 1024 * 1024,
  unzippedBytes: 400 * 1024 * 1024,
  entries: 10_000,
  rows: 500_000,
};

export type BackupData = Partial<Record<ModelName, Row[]>>;

export interface AssetEntry {
  url: string;
  path: string;
  sha256: string;
  bytes: number;
  mime: string;
}

export interface Manifest {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  kind: "full" | "data";
  createdAt: string;
  restaurant: { id: string; name: string; slug: string; currency: string; timezone: string };
  counts: Partial<Record<ModelName, number>>;
  assets: AssetEntry[];
  missingAssets: Array<{ url: string; reason: string }>;
}

export interface BackupDocument {
  manifest: Manifest;
  data: BackupData;
  /** Binary files keyed by their archive path. Empty for data-only backups. */
  files: Map<string, Uint8Array>;
  /** True only when this installation signed the file and nothing changed since. */
  signed: boolean;
  legacy: boolean;
}

const ROOT = "Digital-Restaurant-Backup/";
const SECTIONS = ["manifest.json", "database.json", "settings.json", "relationships.json", "backup-report.json"];
const ASSET_PATH = /^assets\/[a-z-]+\/[a-f0-9]{16,64}\.[a-z0-9]{2,5}$/;

const invalid = (message: string) => new AppError(message, 400, "INVALID_BACKUP_FILE");

function sections(manifest: Manifest, data: BackupData) {
  const pick = (settings: boolean) =>
    Object.fromEntries(
      Object.entries(data).filter(([model]) => SETTINGS_MODELS.includes(model as ModelName) === settings)
    );
  return {
    "manifest.json": manifest,
    "database.json": pick(false),
    "settings.json": pick(true),
    "relationships.json": ENTITIES.flatMap((spec) =>
      Object.entries(spec.refs ?? {}).map(([field, target]) => ({ model: spec.model, field, target }))
    ),
    "backup-report.json": {
      status: manifest.missingAssets.length ? "INCOMPLETE" : "COMPLETE",
      counts: manifest.counts,
      files: manifest.assets.length,
      missingAssets: manifest.missingAssets,
      excluded: "Passwords, PINs, sessions, API keys, SMTP and payment gateway secrets are never exported.",
    },
  };
}

export function buildZip(manifest: Manifest, data: BackupData, files: Map<string, Uint8Array>): Buffer {
  const entries: Zippable = {};
  const checksums: Record<string, string> = {};
  for (const [name, content] of Object.entries(sections(manifest, data))) {
    const bytes = strToU8(JSON.stringify(content, null, 2));
    checksums[name] = sha256(bytes);
    entries[ROOT + name] = bytes;
  }
  for (const [path, bytes] of files) {
    checksums[path] = sha256(bytes);
    entries[ROOT + path] = [bytes, { level: 0 }];
  }
  const checksumText = JSON.stringify(checksums, null, 2);
  entries[`${ROOT}checksums.json`] = strToU8(checksumText);
  entries[`${ROOT}signature.json`] = strToU8(JSON.stringify({ signature: sign(checksumText) }));
  return Buffer.from(zipSync(entries, { level: 6 }));
}

export function buildJson(manifest: Manifest, data: BackupData): Buffer {
  const parts = sections(manifest, data);
  const body = {
    manifest: parts["manifest.json"],
    database: parts["database.json"],
    settings: parts["settings.json"],
    relationships: parts["relationships.json"],
  };
  const checksums = Object.fromEntries(
    Object.entries(body).map(([name, content]) => [name, sha256(JSON.stringify(content))])
  );
  return Buffer.from(
    JSON.stringify({ ...body, checksums, signature: sign(JSON.stringify(checksums)) })
  );
}

function parseJson(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw invalid(`${name} is not valid JSON.`);
  }
}

function readZip(bytes: Uint8Array) {
  let total = 0;
  let count = 0;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (file) => {
        total += file.originalSize;
        count += 1;
        if (total > LIMITS.unzippedBytes || count > LIMITS.entries) {
          throw invalid("The archive is too large to open safely.");
        }
        return true;
      },
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw invalid("The ZIP file is corrupted or incomplete.");
  }

  const files = new Map<string, Uint8Array>();
  for (const [name, content] of Object.entries(entries)) {
    const path = name.startsWith(ROOT) ? name.slice(ROOT.length) : name;
    const known = SECTIONS.includes(path) || path === "checksums.json" || path === "signature.json";
    if (!known && !ASSET_PATH.test(path)) throw invalid(`Unexpected file in archive: ${path}`);
    files.set(path, content);
  }
  return files;
}

function assertManifest(value: unknown): Manifest {
  const manifest = value as Manifest | undefined;
  if (manifest?.format !== BACKUP_FORMAT || typeof manifest.restaurant?.id !== "string") {
    throw invalid("This file is not a Digital Restaurant backup.");
  }
  if (manifest.schemaVersion !== SCHEMA_VERSION) {
    throw new AppError(
      `Backup version ${manifest.schemaVersion} is not supported. This app reads version ${SCHEMA_VERSION} and legacy 1.0.`,
      400,
      "UNSUPPORTED_BACKUP_VERSION"
    );
  }
  if (!Array.isArray(manifest.assets) || !Array.isArray(manifest.missingAssets)) {
    throw invalid("The backup manifest is incomplete.");
  }
  return manifest;
}

function assertChecksum(actual: string, expected: unknown, name: string) {
  if (actual !== expected) {
    throw new AppError(`Integrity check failed for ${name}.`, 400, "CHECKSUM_MISMATCH");
  }
}

function parseZip(bytes: Uint8Array): BackupDocument {
  const entries = readZip(bytes);
  const read = (name: string) => {
    const content = entries.get(name);
    if (!content) throw invalid(`The archive is missing ${name}.`);
    return content;
  };

  const manifest = assertManifest(parseJson(read("manifest.json"), "manifest.json"));
  const checksumBytes = read("checksums.json");
  const checksums = parseJson(checksumBytes, "checksums.json") as Record<string, string>;
  for (const name of Object.keys(checksums)) assertChecksum(sha256(read(name)), checksums[name], name);
  for (const name of entries.keys()) {
    if (name !== "checksums.json" && name !== "signature.json" && !checksums[name]) {
      throw invalid(`${name} is not covered by the checksum list.`);
    }
  }

  const files = new Map<string, Uint8Array>();
  for (const asset of manifest.assets) {
    const content = read(asset.path);
    assertChecksum(sha256(content), asset.sha256, asset.path);
    files.set(asset.path, content);
  }

  const signatureBytes = entries.get("signature.json");
  const signature = signatureBytes
    ? (parseJson(signatureBytes, "signature.json") as { signature?: unknown }).signature
    : undefined;

  return {
    manifest,
    data: {
      ...(parseJson(read("database.json"), "database.json") as BackupData),
      ...(parseJson(read("settings.json"), "settings.json") as BackupData),
    },
    files,
    signed: verifySignature(strFromU8(checksumBytes), signature),
    legacy: false,
  };
}

function parseJsonDocument(bytes: Uint8Array): BackupDocument {
  const body = parseJson(bytes, "The backup file") as Record<string, unknown> | null;
  if (body?.version === "1.0") return fromLegacyDocument(body);

  const manifest = assertManifest(body?.manifest);
  const checksums = (body!.checksums ?? {}) as Record<string, string>;
  for (const name of ["manifest", "database", "settings", "relationships"]) {
    assertChecksum(sha256(JSON.stringify(body![name])), checksums[name], name);
  }
  return {
    manifest,
    data: { ...(body!.database as BackupData), ...(body!.settings as BackupData) },
    files: new Map(),
    signed: verifySignature(JSON.stringify(checksums), body!.signature),
    legacy: false,
  };
}

/** Reads a decrypted backup (.zip or .json) and verifies its integrity. */
export function parseBackup(bytes: Uint8Array): BackupDocument {
  if (bytes.length > LIMITS.fileBytes) throw invalid("The backup file is too large.");
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  return isZip ? parseZip(bytes) : parseJsonDocument(bytes);
}
