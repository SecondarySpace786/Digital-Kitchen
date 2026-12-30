export type Cell = string | number | null | undefined;

/** A leading =, +, - or @ would run as a formula in a spreadsheet. */
const inert = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);

export function toCsv(columns: string[], rows: Cell[][]): string {
  const cell = (value: Cell) => {
    const text = typeof value === "number" ? String(value) : inert(String(value ?? ""));
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
