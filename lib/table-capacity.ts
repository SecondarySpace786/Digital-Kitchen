/**
 * True when every party can have a table of its own at the same time.
 * A party larger than every table is seated by staff at joined tables and is left out.
 */
export function partiesFit(parties: number[], tables: number[]) {
  const seats = tables.toSorted((a, b) => b - a);
  const sizes = parties.filter((size) => size <= (seats[0] ?? 0)).sort((a, b) => b - a);
  return sizes.length <= seats.length && sizes.every((size, i) => size <= seats[i]);
}
