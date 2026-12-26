/** Flattens a stored variant or modifier list into readable text. */
export function describeOptions(...values: unknown[]): string {
  return values
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .map((option) =>
      typeof option === "string" ? option : ((option as { name?: string } | null)?.name ?? "")
    )
    .filter(Boolean)
    .join(", ");
}
