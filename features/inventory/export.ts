import { toCsv, type Cell } from "@/lib/csv";
import { workbook } from "@/lib/xlsx";

export { toCsv, type Cell };

function download(name: string, content: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(content);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function downloadCsv(name: string, columns: string[], rows: Cell[][]) {
  download(`${name}.csv`, new Blob(["﻿", toCsv(columns, rows)], { type: "text/csv;charset=utf-8" }));
}

export const toXlsx = (columns: string[], rows: Cell[][]): Uint8Array => workbook([{ name: "Report", columns, rows }]);

export function downloadXlsx(name: string, columns: string[], rows: Cell[][]) {
  download(`${name}.xlsx`, new Blob([toXlsx(columns, rows) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
}
