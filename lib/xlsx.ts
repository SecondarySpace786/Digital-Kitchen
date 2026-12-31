import { strToU8, zipSync } from "fflate";
import type { Cell } from "@/lib/csv";

export interface XlsxSheet { name: string; /** Lines above the table, such as the title and the dates. */ heading?: string[]; columns: string[]; rows: Cell[][] }

const NS = "http://schemas.openxmlformats.org";
const PART = "application/vnd.openxmlformats-officedocument.spreadsheetml";
/** Control characters are not allowed in XML and would make Excel refuse the file. */
const xml = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

const relations = (list: [string, string][]) =>
  `<Relationships xmlns="${NS}/package/2006/relationships">${list.map(([target, type], i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join("")}</Relationships>`;

/** Excel allows 31 characters, some of them not at all, and every name once. */
function sheetNames(names: string[]) {
  const used = new Set<string>();
  return names.map((name) => {
    const base = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet";
    let own = base;
    for (let n = 2; used.has(own.toLowerCase()); n++) own = `${base.slice(0, 27)} ${n}`;
    used.add(own.toLowerCase());
    return own;
  });
}

const STYLES = `<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`;

export function workbook(sheets: XlsxSheet[]): Uint8Array {
  const names = sheetNames(sheets.map((s) => s.name));
  const cell = (value: Cell, bold = false) => (typeof value === "number" && Number.isFinite(value) ? `<c s="2"><v>${value}</v></c>` : `<c t="inlineStr"${bold ? ' s="1"' : ""}><is><t xml:space="preserve">${xml(String(value ?? ""))}</t></is></c>`);
  const line = (values: Cell[], bold = false) => `<row>${values.map((v) => cell(v, bold)).join("")}</row>`;
  const body = ({ heading = [], columns, rows }: XlsxSheet) => {
    const widths = columns.map((c, i) => Math.min(60, Math.max(8, ...[c, ...rows.slice(0, 200).map((r) => String(r[i] ?? ""))].map((t) => t.length + 2))));
    return `<worksheet xmlns="${NS}/spreadsheetml/2006/main">${widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : ""}<sheetData>${heading.map((h, i) => line([h], i === 0)).join("")}${line(columns, true)}${rows.map((r) => line(r)).join("")}</sheetData></worksheet>`;
  };
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${PART}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${PART}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${PART}.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": relations([["xl/workbook.xml", "officeDocument"]]),
    "xl/workbook.xml": `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": relations([...sheets.map((_, i): [string, string] => [`worksheets/sheet${i + 1}.xml`, "worksheet"]), ["styles.xml", "styles"]]),
    "xl/styles.xml": STYLES,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, body(s)])),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, content]) => [path, strToU8(content)])));
}
