import { toCsv, type Cell } from "@/lib/csv";
import { createPdf, type PdfBlock } from "@/lib/pdf";
import { workbook } from "@/lib/xlsx";
import { gridsOf, KEY_FIGURES, show, type Grid, type Sheet, type Unit } from "./sheet";

export const FORMATS = { pdf: "PDF", csv: "CSV", xlsx: "Excel" } as const;
export type Format = keyof typeof FORMATS;

export interface Report { title: string; /** Extra lines such as the chosen filters. */ about: string[]; sheet: Sheet }
export interface Cover { restaurant: string; currency: string; timezone: string; from: string; to: string; /** Already in the restaurant's own time. */ generated: string; demo: boolean; by?: string }

const coverLines = (cover: Cover, report: Report) => [
  `${cover.from === cover.to ? cover.from : `${cover.from} to ${cover.to}`} (${cover.timezone})`, ...report.about,
  `Amounts in ${cover.currency}. Generated ${cover.generated}${cover.by ? ` by ${cover.by}` : ""}.`, ...(cover.demo ? ["Demo restaurant: these figures are made up."] : []),
];
const isNumber = (unit: Unit) => !["TEXT", "DATE"].includes(unit);
const text = (value: Cell, unit: Unit) => (typeof value === "number" ? show(value, unit === "PERCENT" || unit === "MINUTES" || unit === "HOURS" ? "NUMBER" : unit) : value === null || value === undefined ? "" : String(value));
const MOST_IN_PDF = 1500;

function pdfOf(cover: Cover, reports: Report[], title: string) {
  const blocks: PdfBlock[] = [{ kind: "text", text: cover.restaurant }, { kind: "title", text: title }];
  let widest = 0;
  reports.forEach((report, i) => {
    const lines = coverLines(cover, report);
    if (reports.length > 1) blocks.push(...(i ? [{ kind: "line" } as const] : []), { kind: "heading", text: report.title });
    for (const line of i ? report.about : lines) blocks.push({ kind: "small", text: line });
    for (const notice of report.sheet.notices) blocks.push({ kind: "small", text: `Note: ${notice.text}` });
    const totals = new Set(report.sheet.tables.filter((t) => t.total).map((t) => t.title));
    const drawn = new Set(report.sheet.charts.filter((c) => c.rows.length <= 40 && c.series.length === 1).map((c) => c.title));
    const addGrid = (grid: Grid) => {
      widest = Math.max(widest, grid.columns.length);
      blocks.push({ kind: "heading", text: grid.title });
      if (grid.note) blocks.push({ kind: "small", text: grid.note });
      if (!grid.rows.length) { blocks.push({ kind: "text", text: "There are no records for this choice." }); return; }
      const hasTotal = totals.has(grid.title);
      const shown = grid.rows.length > MOST_IN_PDF ? [...grid.rows.slice(0, MOST_IN_PDF), ...(hasTotal ? [grid.rows.at(-1)!] : [])] : grid.rows;
      blocks.push({ kind: "table", columns: grid.columns, right: grid.units.map(isNumber), rows: shown.map((r) => r.map((v, c) => text(v, grid.units[c]))), lastIsTotal: hasTotal });
      if (shown.length < grid.rows.length) blocks.push({ kind: "small", text: `The first ${MOST_IN_PDF} of ${grid.rows.length} lines. Choose Excel or CSV for all of them.` });
    };
    const [figures, rest] = [true, false].map((first) => gridsOf(report.sheet, cover.currency).filter((g) => (g.title === KEY_FIGURES) === first && (!drawn.has(g.title) || totals.has(g.title))));
    figures.forEach(addGrid);
    for (const chart of report.sheet.charts.filter((c) => c.rows.length && c.rows.length <= 40)) {
      const [first] = chart.series;
      if (chart.rows.every((r) => !r[first.key])) { blocks.push({ kind: "heading", text: chart.title }, { kind: "text", text: "Nothing in this period." }); continue; }
      blocks.push({ kind: "heading", text: chart.series.length > 1 ? `${chart.title}: ${first.label}` : chart.title }, { kind: "bars", rows: chart.rows.map((r) => ({ label: String(r.label ?? r.at), value: Number(r[first.key] ?? 0), text: show(r[first.key] as number, chart.unit, chart.unit === "MONEY" ? cover.currency : "") })) });
    }
    rest.forEach(addGrid);
  });
  return createPdf(title, blocks, { landscape: widest > 7, footer: `${cover.restaurant} · ${title}${cover.demo ? " · Demo" : ""}` });
}

const gridsWithTitle = (cover: Cover, reports: Report[]) => reports.flatMap((r) => gridsOf(r.sheet, cover.currency).map((g): Grid & { report: Report } => ({ ...g, report: r })));

function csvOf(cover: Cover, reports: Report[]) {
  const blocks = reports.flatMap((r) => [toCsv([cover.restaurant, r.title], [...coverLines(cover, r).map((l): Cell[] => [l]), ...r.sheet.notices.map((n): Cell[] => [`Note: ${n.text}`])]), ...gridsOf(r.sheet, cover.currency).map((g) => `${toCsv([g.title], [])}\r\n${toCsv(g.columns, g.rows)}`)]);
  return `\ufeff${blocks.join("\r\n\r\n")}`;
}

/** One file for one or several reports. Every format is made from the same tables that the screen shows. */
export function fileOf(format: Format, cover: Cover, reports: Report[], title = reports[0].title): { type: string; body: Uint8Array | string; rows: number } {
  const grids = gridsWithTitle(cover, reports);
  const rows = grids.reduce((s, g) => s + g.rows.length, 0);
  if (format === "csv") return { type: "text/csv; charset=utf-8", body: csvOf(cover, reports), rows };
  if (format === "xlsx") return { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", rows, body: workbook([
    { name: "About", columns: [cover.restaurant], rows: reports.flatMap((r) => [[r.title], ...coverLines(cover, r).map((l): Cell[] => [l]), ...r.sheet.notices.map((n): Cell[] => [`Note: ${n.text}`]), [""]]) },
    ...grids.map((g) => ({ name: g.title, heading: g.note ? [g.title, g.note] : [g.title], columns: g.columns, rows: g.rows })),
  ]) };
  return { type: "application/pdf", body: new Uint8Array(pdfOf(cover, reports, title)), rows };
}

export const fileName = (title: string, cover: Pick<Cover, "from" | "to">, format: Format) => `${title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "report"}-${cover.from}${cover.from === cover.to ? "" : `-to-${cover.to}`}.${format}`;
