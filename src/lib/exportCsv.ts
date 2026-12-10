export interface ExportColumn<T> {
  label: string;
  value: (row: T) => string | number | null | undefined;
  /** Sum shown in a TOTAL row appended to the export (CSV and PDF). Omit for
   * non-numeric columns — the TOTAL row leaves those cells blank. */
  total?: (rows: T[]) => number;
}

function cell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

function escapeCsv(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** One cell per column: the computed sum for columns with `total`, "TOTAL" as
 * a label in the first column that has none, blank elsewhere. Returns null if
 * no column defines `total` (nothing to append). */
function computeTotalsRow<T>(rows: T[], columns: ExportColumn<T>[]): string[] | null {
  if (!columns.some(c => c.total)) return null;
  let labelPlaced = false;
  return columns.map(c => {
    if (c.total) return String(c.total(rows));
    if (!labelPlaced) { labelPlaced = true; return "TOTAL"; }
    return "";
  });
}

/** Builds the raw CSV text — exposed separately so callers needing a Blob for
 * something other than an immediate download (e.g. a future email attachment) can reuse it. */
export function toCsvString<T>(rows: T[], columns: ExportColumn<T>[]): string {
  const header = columns.map(c => escapeCsv(c.label)).join(",");
  const body = rows
    .map(r => columns.map(c => escapeCsv(cell(c.value(r)))).join(","))
    .join("\n");
  const totalsRow = computeTotalsRow(rows, columns);
  const totalsLine = totalsRow ? `\n${totalsRow.map(escapeCsv).join(",")}` : "";
  return `${header}\n${body}${totalsLine}`;
}

export function exportToCsv<T>(filename: string, rows: T[], columns: ExportColumn<T>[]) {
  if (!rows.length) return;
  const csv = toCsvString(rows, columns);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}


export async function exportToExcel<T>(filename: string, rows: T[], columns: ExportColumn<T>[], title?: string) {
  if (!rows.length) return;
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  const sheet = book.addWorksheet("Report");
  let start = 1;
  if (title) {
    sheet.getCell(1, 1).value = title;
    sheet.getCell(1, 1).font = { bold: true, size: 13 };
    start = 3;
  }
  const header = sheet.getRow(start);
  columns.forEach((column, index) => { header.getCell(index + 1).value = column.label; });
  header.font = { bold: true };
  rows.forEach((row, rowIndex) => {
    const line = sheet.getRow(start + 1 + rowIndex);
    columns.forEach((column, index) => { line.getCell(index + 1).value = column.value(row) ?? ""; });
  });
  const totals = computeTotalsRow(rows, columns);
  if (totals) {
    const line = sheet.getRow(start + 1 + rows.length);
    totals.forEach((value, index) => { line.getCell(index + 1).value = value !== "" && !Number.isNaN(Number(value)) ? Number(value) : value; });
    line.font = { bold: true };
  }
  columns.forEach((column, index) => {
    const widest = Math.max(column.label.length, ...rows.slice(0, 200).map(row => cell(column.value(row)).length));
    sheet.getColumn(index + 1).width = Math.min(40, widest + 2);
  });
  const buffer = await book.xlsx.writeBuffer();
  downloadBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export async function exportToPdf<T>(filename: string, rows: T[], columns: ExportColumn<T>[], title?: string) {
  if (!rows.length) return;
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: columns.length > 6 ? "landscape" : "portrait", unit: "pt", format: "a4" });
  doc.setFontSize(13);
  doc.text(title ?? filename, 40, 40);
  doc.setFontSize(9);
  doc.text(`Generated ${new Date().toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}`, 40, 56);
  const totals = computeTotalsRow(rows, columns);
  autoTable(doc, {
    startY: 68,
    head: [columns.map(column => column.label)],
    body: rows.map(row => columns.map(column => cell(column.value(row)))),
    foot: totals ? [totals] : undefined,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [33, 37, 41] },
    footStyles: { fillColor: [233, 236, 239], textColor: [33, 37, 41], fontStyle: "bold" },
  });
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
