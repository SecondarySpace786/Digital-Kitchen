import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getCloudinaryConfig, type CloudinaryConfig } from "@/lib/cloudinary";
import { AppError } from "@/lib/errors";
import { fetchOutside } from "@/lib/outside";

/** Private object storage that lives outside the database. Keys use "/" separators. */
export interface BackupStorage {
  put(key: string, data: Uint8Array): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  list(prefix: string): Promise<Array<{ key: string; size: number }>>;
  delete(key: string): Promise<void>;
}

const KEY = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)*$/;

function assertKey(key: string) {
  if (!KEY.test(key) || key.includes("..")) throw new AppError("Invalid storage key.", 400);
}

export function localStorage(root: string): BackupStorage {
  const resolve = (key: string) => {
    assertKey(key);
    return path.join(root, ...key.split("/"));
  };
  return {
    async put(key, data) {
      const target = resolve(key);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(`${target}.tmp`, data);
      await fs.rename(`${target}.tmp`, target);
    },
    async get(key) {
      return fs.readFile(resolve(key)).catch(() => null);
    },
    async list(prefix) {
      const names = await fs.readdir(resolve(prefix)).catch(() => [] as string[]);
      return Promise.all(
        names
          .filter((name) => !name.endsWith(".tmp"))
          .map(async (name) => ({
            key: `${prefix}/${name}`,
            size: (await fs.stat(path.join(resolve(prefix), name))).size,
          }))
      );
    },
    async delete(key) {
      await fs.rm(resolve(key), { force: true });
    },
  };
}

/** Raw, access-controlled Cloudinary files. Only signed requests can read them. */
export function cloudinaryStorage(config: CloudinaryConfig): BackupStorage {
  const api = `https://api.cloudinary.com/v1_1/${config.cloudName}`;
  const signed = (params: Record<string, string>) => {
    const all: Record<string, string> = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
    const toSign = Object.keys(all).sort().map((k) => `${k}=${all[k]}`).join("&");
    const signature = createHash("sha1").update(toSign + config.apiSecret).digest("hex");
    return new URLSearchParams({ ...all, signature, api_key: config.apiKey });
  };
  const fail = async (action: string, response: Response) => {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    const reason = body?.error?.message ? `: ${body.error.message}` : "";
    return new AppError(
      `Backup storage could not ${action} (status ${response.status}${reason}).`,
      502,
      "BACKUP_STORAGE_FAILED"
    );
  };
  const publicId = (key: string) => {
    assertKey(key);
    return `tableos-backups/${key}`;
  };

  return {
    async put(key, data) {
      const form = new FormData();
      for (const [name, value] of signed({ public_id: publicId(key), type: "authenticated", overwrite: "true" })) {
        form.append(name, value);
      }
      // Cloudinary rejects raw uploads by file name extension, so the name has none.
      form.append("file", new Blob([new Uint8Array(data)]), "backup");
      const response = await fetchOutside("Backup storage", `${api}/raw/upload`, { method: "POST", body: form }, FILE_TIMEOUT_MS);
      if (!response.ok) throw await fail("save the file", response);
    },
    async get(key) {
      const query = signed({ public_id: publicId(key), type: "authenticated" });
      const response = await fetchOutside("Backup storage", `${api}/raw/download?${query}`, {}, FILE_TIMEOUT_MS);
      if (response.status === 404) return null;
      if (!response.ok) throw await fail("read the file", response);
      return Buffer.from(await response.arrayBuffer());
    },
    async list(prefix) {
      assertKey(prefix);
      const found: Array<{ key: string; size: number }> = [];
      let cursor = "";
      do {
        const query = new URLSearchParams({ prefix: `tableos-backups/${prefix}/`, max_results: "500" });
        if (cursor) query.set("next_cursor", cursor);
        const response = await fetchOutside("Backup storage", `${api}/resources/raw/authenticated?${query}`, {
          headers: { Authorization: `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")}` },
        });
        if (!response.ok) throw await fail("list files", response);
        const body = (await response.json()) as {
          resources: Array<{ public_id: string; bytes: number }>;
          next_cursor?: string;
        };
        found.push(
          ...body.resources.map((r) => ({ key: r.public_id.slice("tableos-backups/".length), size: r.bytes }))
        );
        cursor = body.next_cursor ?? "";
      } while (cursor);
      return found;
    },
    async delete(key) {
      const body = signed({ public_id: publicId(key), type: "authenticated", invalidate: "true" });
      const response = await fetchOutside("Backup storage", `${api}/raw/destroy`, { method: "POST", body });
      if (!response.ok) throw await fail("delete the file", response);
    },
  };
}

/** Sending or reading one part of a backup may take much longer than other calls. */
const FILE_TIMEOUT_MS = 60_000;

/** Free Cloudinary plans cap a raw file at 10 MB, and Vercel caps a request at 4.5 MB. */
const PART_BYTES = 9 * 1024 * 1024;
const PART = /\.p(\d{3})$/;

/** Splits large files into numbered parts so any size fits the provider limit. */
export function chunked(storage: BackupStorage, partBytes = PART_BYTES): BackupStorage {
  async function partsOf(key: string) {
    const prefix = key.slice(0, key.lastIndexOf("/"));
    const all = await storage.list(prefix);
    return all.filter((o) => o.key.replace(PART, "") === key).sort((a, b) => a.key.localeCompare(b.key));
  }
  return {
    async put(key, data) {
      const count = Math.max(1, Math.ceil(data.length / partBytes));
      for (let i = 0; i < count; i++) {
        const name = `${key}.p${String(i).padStart(3, "0")}`;
        await storage.put(name, data.subarray(i * partBytes, (i + 1) * partBytes));
      }
    },
    async get(key) {
      const parts = await partsOf(key);
      if (!parts.length) return null;
      const buffers = await Promise.all(parts.map((part) => storage.get(part.key)));
      if (buffers.some((b) => !b)) return null;
      return Buffer.concat(buffers as Buffer[]);
    },
    async list(prefix) {
      const sizes = new Map<string, number>();
      for (const part of await storage.list(prefix)) {
        const key = part.key.replace(PART, "");
        sizes.set(key, (sizes.get(key) ?? 0) + part.size);
      }
      return [...sizes].map(([key, size]) => ({ key, size }));
    },
    async delete(key) {
      for (const part of await partsOf(key)) await storage.delete(part.key);
    },
  };
}

export function backupStorageKind(): "cloudinary" | "local" | null {
  const forced = process.env.BACKUP_STORAGE?.trim().toLowerCase();
  if (forced !== "local" && getCloudinaryConfig()) return "cloudinary";
  // Vercel's filesystem is temporary, so local storage there would lose backups.
  return process.env.VERCEL ? null : "local";
}

export function getBackupStorage(): BackupStorage {
  const kind = backupStorageKind();
  if (kind === "cloudinary") return chunked(cloudinaryStorage(getCloudinaryConfig()!));
  if (kind === "local") {
    return chunked(localStorage(process.env.BACKUP_STORAGE_DIR || path.join(process.cwd(), ".backups")));
  }
  throw new AppError(
    "Backup storage is not configured. Add the Cloudinary variables to this deployment.",
    503,
    "BACKUP_NOT_CONFIGURED"
  );
}
