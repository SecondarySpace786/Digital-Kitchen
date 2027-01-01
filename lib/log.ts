import "server-only";

/**
 * Logs what failed and where. Database errors quote the values that were being saved, such as names,
 * phone numbers or password hashes, so only the last line of the message is kept.
 */
export function logError(label: string, error: unknown) {
  const failure = error instanceof Error ? error : new Error(String(error));
  const code = (failure as { code?: unknown }).code;
  console.error(`[${label}]`, JSON.stringify({
    error: failure.name,
    ...(typeof code === "string" ? { code } : {}),
    message: failure.message.trim().split("\n").at(-1)?.slice(0, 300),
    at: failure.stack?.split("\n").filter((line) => line.trimStart().startsWith("at ")).slice(0, 4).map((line) => line.trim().slice(3)),
  }));
}
