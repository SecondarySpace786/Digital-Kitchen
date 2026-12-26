const NUMBER = /\d+(?:,\d+)*(?:\.\d+)?/g;

const toNumber = (text: string) => Number(text.replaceAll(",", ""));

/** Formats `value` with the separators and decimals used by `sample`. */
function formatLike(value: number, sample: string) {
  const [whole, fraction] = sample.split(".");
  const [plain, decimals] = value.toFixed(fraction?.length ?? 0).split(".");
  let digits = plain;
  const groups = whole.split(",");
  if (groups.length > 1) {
    const last = groups[groups.length - 1].length;
    // Lakh grouping repeats twos before the final three.
    const repeat = groups.length > 2 ? groups[groups.length - 2].length : last;
    let grouped = digits.slice(-last);
    for (let rest = digits.slice(0, -last); rest; rest = rest.slice(0, -repeat)) {
      grouped = `${rest.slice(-repeat)},${grouped}`;
    }
    digits = grouped;
  }
  return decimals ? `${digits}.${decimals}` : digits;
}

/** The text of a statistic part of the way from one value to the next. */
export function interpolateStat(from: string, to: string, progress: number) {
  if (progress >= 1) return to;
  const starts = from.match(NUMBER) ?? [];
  let index = 0;
  return to.replace(NUMBER, (target) => {
    const start = toNumber(starts[index++] ?? "0");
    return formatLike(start + (toNumber(target) - start) * progress, target);
  });
}
