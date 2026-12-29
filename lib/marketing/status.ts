import type { GeminiErrorCode } from "./gemini/errors";
import type { CapabilityStatus, GeminiState, MarketingStatus } from "./studio";

export interface CheckResult {
  ok: boolean;
  code?: GeminiErrorCode;
  model: string;
  /** Set when another model answered for the configured one. */
  usedModel?: string;
  at: string;
  lastSuccessAt?: string;
}

export type Capability = "connection" | "image" | "text";
export type Checks = Partial<Record<Capability, CheckResult>>;

const FAILURE_STATE: Partial<Record<GeminiErrorCode, GeminiState>> = {
  NOT_CONFIGURED: "Not Configured",
  INVALID_API_KEY: "Invalid API Key",
  MODEL_UNAVAILABLE: "Model Unavailable",
  BILLING_REQUIRED: "Billing Required",
  QUOTA_EXCEEDED: "Quota Exceeded",
  RATE_LIMITED: "Rate Limited",
  TEMPORARILY_UNAVAILABLE: "Temporarily Unavailable",
  CONNECTION_FAILED: "Connection Failed",
};

/** A refused prompt says nothing about whether the model works. */
export const affectsStatus = (code: GeminiErrorCode) => code in FAILURE_STATE;

/** A key alone only ever reads "Configured"; "Connected" needs a successful call to the current model. */
export function capabilityStatus(configured: boolean, model: string, check?: CheckResult): CapabilityStatus {
  const current = check?.model === model ? check : undefined;
  const state: GeminiState = !configured
    ? "Not Configured"
    : !current
      ? "Configured"
      : current.ok
        ? "Connected"
        : (FAILURE_STATE[current.code!] ?? "Configured");
  return { state, model, usedModel: current?.ok ? current.usedModel : undefined, checkedAt: current?.at ?? null, lastSuccessAt: current?.lastSuccessAt ?? null };
}

export function recordCheck(checks: Checks, capability: Capability, result: Omit<CheckResult, "lastSuccessAt">): Checks {
  const previous = checks[capability];
  const lastSuccessAt = result.ok ? result.at : previous?.model === result.model ? previous.lastSuccessAt : undefined;
  return { ...checks, [capability]: { ...result, lastSuccessAt } };
}

export function buildStatus(input: {
  apiKey: boolean;
  simulated: boolean;
  imagesEnabled: boolean;
  imageModel: string;
  textModel: string;
  checks: Checks;
}): MarketingStatus {
  const { apiKey, simulated, imagesEnabled, imageModel, textModel, checks } = input;
  const configured = apiKey || simulated;
  const image = capabilityStatus(configured, imageModel, checks.image);
  return {
    simulated,
    imagesEnabled,
    apiKeyConfigured: apiKey,
    // The connection test covers the key, not one model.
    connection: capabilityStatus(configured, "connection", checks.connection),
    image,
    text: capabilityStatus(configured, textModel, checks.text),
    billing: image.state === "Billing Required" ? "required" : !simulated && image.lastSuccessAt ? "verified" : "unverified",
  };
}
