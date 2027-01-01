/** Reads a reply that arrives as one JSON value per line, and hands over each value as soon as it is complete. */
export async function readLines<T>(body: ReadableStream<Uint8Array>, onLine: (line: T) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += decoder.decode(value, { stream: !done });
    const lines = rest.split("\n");
    rest = done ? "" : lines.pop()!;
    for (const line of lines) if (line.trim()) onLine(JSON.parse(line) as T);
    if (done) return;
  }
}
