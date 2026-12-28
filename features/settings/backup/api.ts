const BASE = "/api/restaurant/backup";
const UPLOAD_PART = 3 * 1024 * 1024;

export interface ProgressState {
  label: string;
  done: number;
  total: number;
}

async function failure(response: Response) {
  const body = await response.json().catch(() => null);
  return new Error(body?.error?.message ?? `Request failed (${response.status}).`);
}

export async function requestJson<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(BASE + path, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await failure(response);
  return response.json() as Promise<T>;
}

/** Runs a long operation and reports the progress the server streams back. */
export async function requestWithProgress<T>(
  path: string,
  body: unknown,
  onProgress: (progress: ProgressState) => void
): Promise<T> {
  const response = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return readProgress<T>(response, onProgress);
}

/** Reads a newline-delimited progress stream up to its result. */
export async function readProgress<T>(response: Response, onProgress: (progress: ProgressState) => void): Promise<T> {
  if (!response.ok || !response.body) throw await failure(response);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    buffer += chunk.value;
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line);
      if (event.type === "progress") onProgress(event);
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "result") return event.result as T;
    }
  }
  throw new Error("The connection closed before the operation finished. Check the history before retrying.");
}

export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function saveResponse(response: Response) {
  if (!response.ok) throw await failure(response);
  const fileName = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
  saveBlob(await response.blob(), fileName ?? "backup");
}

export async function downloadBackup(id: string, password?: string) {
  await saveResponse(
    await fetch(`${BASE}/history/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: password || undefined }),
    })
  );
}

export const downloadOrdersCsv = async () => saveResponse(await fetch(`${BASE}?format=csv`));

export async function uploadFile(file: File, onProgress: (progress: ProgressState) => void) {
  const uploadId = crypto.randomUUID().replaceAll("-", "");
  const parts = Math.max(1, Math.ceil(file.size / UPLOAD_PART));
  for (let index = 0; index < parts; index++) {
    const response = await fetch(`${BASE}/uploads?uploadId=${uploadId}&index=${index}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file.slice(index * UPLOAD_PART, (index + 1) * UPLOAD_PART),
    });
    if (!response.ok) throw await failure(response);
    onProgress({ label: "Uploading backup", done: index + 1, total: parts });
  }
  return uploadId;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Never";
