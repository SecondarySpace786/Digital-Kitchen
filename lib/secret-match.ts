export type MatchState = "idle" | "match" | "mismatch";

/** Nothing is judged until the confirmation is being typed. Comparison is exact. */
export function matchState(value: string, confirm: string): MatchState {
  if (!confirm) return "idle";
  return value === confirm ? "match" : "mismatch";
}
