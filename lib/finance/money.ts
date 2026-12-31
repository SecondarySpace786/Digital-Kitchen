/** Sums are done in whole paisa so that no rounding drifts in. */
export const toMinor = (value: unknown) => Math.round(Number(value ?? 0) * 100);
export const fromMinor = (minor: number) => minor / 100;
export const roundMoney = (value: number) => fromMinor(toMinor(value));
export const sumMoney = (values: unknown[]) => fromMinor(values.reduce<number>((total, v) => total + toMinor(v), 0));
/** Null when there is nothing to take a share of. Refunds can make a total negative. */
export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10_000) / 100 : null);
