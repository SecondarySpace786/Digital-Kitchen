import { fetchOnce } from "@/lib/request-key";

export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Sends JSON and returns the reply, throwing the server's message on failure. */
export async function requestJson<T>(url: string, method: "POST" | "PATCH", body: unknown): Promise<T> {
  const send = method === "POST" ? fetchOnce : fetch;
  const res = await send(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const details = Object.values(data?.error?.details ?? {}).flat()[0];
    throw new RequestError((details as string) ?? data?.error?.message ?? "Request failed. Try again.", res.status);
  }
  return data as T;
}
