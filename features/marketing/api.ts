export class StudioError extends Error {
  constructor(message: string, readonly code = "REQUEST_FAILED") {
    super(message);
  }
}

export async function marketingApi<T>(path: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> {
  const response = await fetch(`/api/marketing/${path}`, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new StudioError("Could not reach the server. Check your connection.", "CONNECTION_FAILED");
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || json === null) {
    throw new StudioError(json?.error?.message ?? "The request failed. Try again.", json?.error?.code);
  }
  return json as T;
}

/** `crypto.randomUUID` is missing on plain-HTTP network addresses. */
export const newRequestId = () =>
  globalThis.crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (globalThis.crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16),
  );
