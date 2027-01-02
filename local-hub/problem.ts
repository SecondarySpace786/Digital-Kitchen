import type { Refusal } from "@/lib/local-hub/rules";

/** An answer a person can read. Anything else that goes wrong is logged and answered in general terms. */
export class Problem extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) { super(message); }
}

export function allowed<T extends object>(result: T | Refusal): T {
  if ("code" in result && "message" in result && Object.keys(result).length === 2) throw new Problem(result.code as string, result.message as string);
  return result as T;
}
