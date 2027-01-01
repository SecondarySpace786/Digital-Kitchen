import "server-only";
import { AppError } from "@/lib/errors";

const FAILURES_TO_OPEN = 5;
const OPEN_MS = 30_000;
const services = new Map<string, { failures: number; openUntil: number }>();

export class ServiceUnavailableError extends AppError {
  constructor(service: string) {
    super(`${service} is not answering right now. Please try again in a moment.`, 503, "SERVICE_UNAVAILABLE");
  }
}

/**
 * Calls an outside service with a time limit. After several failures in a row it is left alone
 * for half a minute, so a broken service cannot keep every request waiting.
 */
export async function fetchOutside(service: string, url: string, init: RequestInit = {}, timeoutMs = 10_000) {
  const state = services.get(service) ?? { failures: 0, openUntil: 0 };
  services.set(service, state);
  if (state.openUntil > Date.now()) throw new ServiceUnavailableError(service);
  const failed = () => {
    if (++state.failures >= FAILURES_TO_OPEN) {
      state.failures = 0;
      state.openUntil = Date.now() + OPEN_MS;
      console.error("[SERVICE_PAUSED]", service);
    }
  };
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    if (response.status >= 500) failed();
    else state.failures = 0;
    return response;
  } catch (error) {
    failed();
    console.error("[SERVICE_FAILED]", service, error instanceof Error ? error.name : "unknown");
    throw new ServiceUnavailableError(service);
  }
}

/** For tests. */
export const resetServices = () => services.clear();
