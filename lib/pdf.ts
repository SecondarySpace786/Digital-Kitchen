import { deflateSync } from "node:zlib";

export type PdfBlock =
  | { kind: "title" | "heading" | "text" | "small"; text: string }
  | { kind: "row"; label: string; value: string; bold?: boolean }
  | { kind: "line" }
  | { kind: "table"; columns: string[]; /** Numbers stand on the right. */ right: boolean[]; rows: string[][]; lastIsTotal?: boolean }
  | { kind: "bars"; rows: { label: string; value: number; text: string }[] };

export interface PdfOptions { landscape?: boolean; /** Printed at the bottom of every page, beside the page number. */ footer?: string }

const A4 = { short: 595, long: 842, margin: 48 };
const STYLE = { title: 18, heading: 12, text: 10, small: 8.5, row: 10, cell: 8 };
const ORANGE = "0.85 0.47 0.02";

const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278,
  584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/** The built-in PDF fonts cover Western European letters only; anything else prints as "?". */
const plain = (text: string) =>
  text
    .replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[\u2013\u2014]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2022/g, "\u00b7").replace(/\u20a8/g, "Rs").replace(/[^\n\x20-\x7e\xa1-\xff]/gu, "?");

const widthOf = (text: string, size: number, bold: boolean) =>
  ([...text].reduce((sum, c) => sum + (WIDTHS[c.charCodeAt(0) - 32] ?? 556), 0) / 1000) * size * (bold ? 1.07 : 1);

function wrap(text: string, size: number, bold: boolean, limit: number) {
  const lines: string[] = [];
  for (const paragraph of plain(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      let rest = word;
      while (widthOf(rest, size, bold) > limit) {
        let cut = rest.length - 1;
        while (cut > 1 && widthOf(rest.slice(0, cut), size, bold) > limit) cut--;
        if (line) lines.push(line);
        lines.push(rest.slice(0, cut));
        line = "";
        rest = rest.slice(cut);
      }
      const next = line ? `${line} ${rest}` : rest;
      if (widthOf(next, size, bold) > limit) {
        lines.push(line);
        line = rest;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

const escape = (text: string) => text.replace(/[\\()]/g, "\\$&");

/** Gives each column the room its text needs. When that is too much, wide columns shrink first. */
function columnWidths(columns: string[], rows: string[][], size: number, room: number) {
  const pad = 8;
  const wish = columns.map((c, i) => pad + Math.max(...plain(c).split(" ").map((w) => widthOf(w, size, true)), ...rows.slice(0, 400).map((r) => widthOf(plain(r[i] ?? ""), size, true))));
  const full = wish.reduce((a, b) => a + b, 0);
  if (full <= room) return wish.map((w) => (w * room) / full);
  let limit = room;
  for (let low = 0, high = room, i = 0; i < 30; i++) {
    limit = (low + high) / 2;
    if (wish.reduce((s, w) => s + Math.min(w, limit), 0) > room) high = limit; else low = limit;
  }
  return wish.map((w) => Math.min(w, limit));
}

/** A small A4 document. Long text wraps inside its own column, so nothing overlaps or is cut off. */
export function createPdf(title: string, blocks: PdfBlock[], options: PdfOptions = {}): Buffer {
  const PAGE = { width: options.landscape ? A4.long : A4.short, height: options.landscape ? A4.short : A4.long, margin: A4.margin };
  const CONTENT = PAGE.width - PAGE.margin * 2;
  const pages: string[][] = [[]];
  let y = PAGE.height - PAGE.margin;
  const need = (height: number) => {
    if (y - height >= PAGE.margin) return;
    pages.push([]);
    y = PAGE.height - PAGE.margin;
  };
  const put = (text: string, x: number, size: number, bold: boolean) =>
    pages.at(-1)!.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${escape(text)}) Tj ET`);

  const fill = (color: string, x: number, bottom: number, width: number, height: number) => pages.at(-1)!.push(`${color} rg ${x.toFixed(2)} ${bottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f 0 g`);

  const drawTable = ({ columns, right, rows, lastIsTotal }: Extract<PdfBlock, { kind: "table" }>) => {
    const size = STYLE.cell, height = size * 1.35, widths = columnWidths(columns, rows, size, CONTENT);
    const drawRow = (cells: string[], bold: boolean, shade?: string) => {
      const lines = cells.map((c, i) => wrap(c, size, bold, widths[i] - 8));
      const tall = Math.max(...lines.map((l) => l.length)) * height + 5;
      const top = y;
      if (shade) fill(shade, PAGE.margin, top - tall, CONTENT, tall);
      for (let n = 0; n < Math.max(...lines.map((l) => l.length)); n++) {
        y = top - 2 - (n + 1) * height + 2.5;
        let x = PAGE.margin;
        lines.forEach((l, i) => {
          if (l[n]) put(l[n], right[i] ? x + widths[i] - 4 - widthOf(l[n], size, bold) : x + 4, size, bold);
          x += widths[i];
        });
      }
      y = top - tall;
      pages.at(-1)!.push(`0.88 G 0.5 w ${PAGE.margin} ${y.toFixed(2)} m ${PAGE.width - PAGE.margin} ${y.toFixed(2)} l S 1 w`);
    };
    const tallOf = (cells: string[], bold: boolean) => Math.max(...cells.map((c, i) => wrap(c, size, bold, widths[i] - 8).length)) * height + 5;
    const head = () => drawRow(columns, true, "0.95 0.93 0.9");
    y -= 6;
    need(tallOf(columns, true) + (rows[0] ? tallOf(rows[0], false) : 0));
    head();
    rows.forEach((row, i) => {
      const bold = !!lastIsTotal && i === rows.length - 1;
      const before = pages.length;
      need(tallOf(row, bold));
      if (pages.length > before) head();
      drawRow(row, bold, bold ? "0.98 0.96 0.93" : undefined);
    });
    y -= 8;
  };

  const drawBars = ({ rows }: Extract<PdfBlock, { kind: "bars" }>) => {
    const size = STYLE.small, height = 14, names = CONTENT * 0.3, values = CONTENT * 0.18, room = CONTENT - names - values;
    const [low, high] = [Math.min(0, ...rows.map((r) => r.value)), Math.max(0, ...rows.map((r) => r.value))];
    const scale = room / (high - low || 1), zero = PAGE.margin + names + -low * scale;
    for (const row of rows) {
      need(height);
      y -= height;
      const name = wrap(row.label, size, false, names - 6);
      put(name.length > 1 ? `${name[0].slice(0, -1)}...` : name[0], PAGE.margin, size, false);
      const length = Math.max(0.6, Math.abs(row.value) * scale);
      if (row.value) fill(row.value < 0 ? "0.55 0.53 0.5" : ORANGE, row.value < 0 ? zero - length : zero, y - 1.5, length, 8);
      const text = plain(row.text);
      put(text, PAGE.width - PAGE.margin - widthOf(text, size, true), size, true);
    }
    y -= 8;
  };

  for (const [index, block] of blocks.entries()) {
    if (block.kind === "table") { drawTable(block); continue; }
    if (block.kind === "bars") { drawBars(block); continue; }
    if (block.kind === "line") {
      need(14);
      y -= 7;
      pages.at(-1)!.push(`0.8 G ${PAGE.margin} ${y} m ${PAGE.width - PAGE.margin} ${y} l S`);
      y -= 7;
      continue;
    }
    const size = STYLE[block.kind];
    const height = size * 1.45;
    if (block.kind === "row") {
      const bold = !!block.bold;
      const labels = wrap(block.label, size, bold, CONTENT * 0.55);
      const values = wrap(block.value, size, true, CONTENT * 0.42);
      for (let i = 0; i < Math.max(labels.length, values.length); i++) {
        need(height);
        y -= height;
        if (labels[i]) put(labels[i], PAGE.margin, size, bold);
        if (values[i]) put(values[i], PAGE.width - PAGE.margin - widthOf(values[i], size, true), size, true);
      }
      continue;
    }
    const bold = block.kind === "title" || block.kind === "heading";
    if (block.kind === "heading") y -= 6;
    // A heading never stands alone at the bottom of a page.
    if (block.kind === "heading" && ["table", "bars", "text", "small"].includes(blocks[index + 1]?.kind)) need(80);
    for (const line of wrap(block.text, size, bold, CONTENT)) {
      need(height);
      y -= height;
      put(line, PAGE.margin, size, bold);
    }
  }

  if (options.footer !== undefined) pages.forEach((commands, i) => {
    const number = `Page ${i + 1} of ${pages.length}`, size = STYLE.cell;
    commands.push(`0.45 g BT /F1 ${size} Tf ${PAGE.margin} 26 Td (${escape(plain(options.footer!))}) Tj ET BT /F1 ${size} Tf ${(PAGE.width - PAGE.margin - widthOf(number, size, false)).toFixed(2)} 26 Td (${number}) Tj ET 0 g`);
  });

  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => objects.push(typeof body === "string" ? Buffer.from(body, "latin1") : body);
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ");
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  add(`<< /Title (${escape(plain(title))}) >>`);
  pages.forEach((commands, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    const stream = deflateSync(Buffer.from(commands.join("\n"), "latin1"));
    add(Buffer.concat([Buffer.from(`<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`), stream, Buffer.from("\nendstream")]));
  });

  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let position = parts[0].length;
  const offsets = objects.map((body, i) => {
    const start = position;
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from("\nendobj\n")]);
    parts.push(chunk);
    position += chunk.length;
    return start;
  });
  const table = offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${position}\n%%EOF`));
  return Buffer.concat(parts);
}

export const pdfResponse = (name: string, pdf: Buffer) =>
  new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"`, "Cache-Control": "private, no-store" },
  });
