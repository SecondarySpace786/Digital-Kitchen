import { strToU8, zipSync } from "fflate";

export type Cell = string | number | null | undefined;

function download(name: string, content: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(content);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** A leading =, +, - or @ would run as a formula in a spreadsheet. */
const inert = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);

export function toCsv(columns: string[], rows: Cell[][]): string {
  const cell = (value: Cell) => {
    const text = typeof value === "number" ? String(value) : inert(String(value ?? ""));
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}

export function downloadCsv(name: string, columns: string[], rows: Cell[][]) {
  download(`${name}.csv`, new Blob(["﻿", toCsv(columns, rows)], { type: "text/csv;charset=utf-8" }));
}

const xml = (text: string) => text.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function toXlsx(columns: string[], rows: Cell[][]): Uint8Array {
  const sheet = [columns, ...rows]
    .map((row) => `<row>${row.map((value) =>
      typeof value === "number" ? `<c><v>${value}</v></c>` : `<c t="inlineStr"><is><t>${xml(String(value ?? ""))}</t></is></c>`
    ).join("")}</row>`)
    .join("");
  const ns = "http://schemas.openxmlformats.org";
  const relation = (target: string, type: string) =>
    `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/${type}" Target="${target}"/></Relationships>`;
  const part = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${part}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${part}.worksheet+xml"/></Types>`,
    "_rels/.rels": relation("xl/workbook.xml", "officeDocument"),
    "xl/workbook.xml": `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": relation("worksheets/sheet1.xml", "worksheet"),
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, body]) => [path, strToU8(body)])));
}

export function downloadXlsx(name: string, columns: string[], rows: Cell[][]) {
  download(`${name}.xlsx`, new Blob([toXlsx(columns, rows) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
}
