/** Sends JSON and returns the reply, throwing the server's message on failure. */
export async function requestJson<T>(url: string, method: "POST" | "PATCH", body: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const details = Object.values(data?.error?.details ?? {}).flat()[0];
    throw new Error((details as string) ?? data?.error?.message ?? "Request failed. Try again.");
  }
  return data as T;
}
