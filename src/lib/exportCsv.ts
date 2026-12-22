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

let business = "";
export function setExportBusiness(name: string | null | undefined) {
  business = name?.trim() ?? "";
}
const generated = () => `Generated ${new Date().toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}`;
const escapeHtml = (value: string) => value.replace(/[&<>"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);

export function exportToWord<T>(filename: string, rows: T[], columns: ExportColumn<T>[], title?: string, subtitle?: string) {
  if (!rows.length) return;
  const numeric = columns.map(column => rows.every(row => { const value = column.value(row); return value == null || value === "" || typeof value === "number"; }));
  const td = (value: string, index: number, tag = "td") => `<${tag} style="border:1px solid #999;padding:3pt 5pt;${numeric[index] ? "text-align:right;" : ""}">${escapeHtml(value)}</${tag}>`;
  const totals = computeTotalsRow(rows, columns);
  const landscape = columns.length > 6;
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${escapeHtml(title ?? filename)}</title>
<style>@page Section1 { size: ${landscape ? "841.9pt 595.3pt; mso-page-orientation: landscape" : "595.3pt 841.9pt"}; margin: 36pt; } div.Section1 { page: Section1; }
body { font-family: Calibri, Arial, sans-serif; font-size: 9pt; } table { border-collapse: collapse; width: 100%; } th { background: #e9ecef; }</style></head>
<body><div class="Section1">${business ? `<p style="margin:0;font-size:11pt;font-weight:bold">${escapeHtml(business)}</p>` : ""}
<h2 style="margin:4pt 0;font-size:13pt">${escapeHtml(title ?? filename)}</h2>${subtitle ? `<p style="margin:0">${escapeHtml(subtitle)}</p>` : ""}<p style="color:#555;margin:0 0 8pt">${generated()}</p>
<table><thead><tr>${columns.map((column, index) => td(column.label, index, "th")).join("")}</tr></thead>
<tbody>${rows.map(row => `<tr>${columns.map((column, index) => td(cell(column.value(row)), index)).join("")}</tr>`).join("")}</tbody>
${totals ? `<tfoot><tr style="font-weight:bold">${totals.map((value, index) => td(String(value), index)).join("")}</tr></tfoot>` : ""}</table></div></body></html>`;
  downloadBlob(new Blob(["\ufeff", html], { type: "application/msword" }), filename.endsWith(".doc") ? filename : `${filename}.doc`);
}

export function exportToCsv<T>(filename: string, rows: T[], columns: ExportColumn<T>[]) {
  if (!rows.length) return;
  const csv = toCsvString(rows, columns);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}


export async function exportToExcel<T>(filename: string, rows: T[], columns: ExportColumn<T>[], title?: string, subtitle?: string) {
  if (!rows.length) return;
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  const sheet = book.addWorksheet("Report");
  let start = 1;
  if (business) {
    sheet.getCell(1, 1).value = business;
    sheet.getCell(1, 1).font = { bold: true, size: 11 };
    start = 2;
  }
  if (title) {
    sheet.getCell(start, 1).value = title;
    sheet.getCell(start, 1).font = { bold: true, size: 13 };
    start += 1;
    if (subtitle) { sheet.getCell(start, 1).value = subtitle; start += 1; }
    start += 1;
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

export async function exportToPdf<T>(filename: string, rows: T[], columns: ExportColumn<T>[], title?: string, subtitle?: string) {
  if (!rows.length) return;
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: columns.length > 6 ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const top = business ? 16 : 0;
  if (business) {
    doc.setFontSize(10);
    doc.text(business, 40, 36);
  }
  doc.setFontSize(13);
  doc.text(title ?? filename, 40, 40 + top);
  doc.setFontSize(9);
  if (subtitle) doc.text(subtitle, 40, 56 + top);
  doc.text(generated(), 40, (subtitle ? 70 : 56) + top);
  const totals = computeTotalsRow(rows, columns);
  autoTable(doc, {
    startY: (subtitle ? 82 : 68) + top,
    head: [columns.map(column => column.label)],
    body: rows.map(row => columns.map(column => cell(column.value(row)))),
    foot: totals ? [totals] : undefined,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [33, 37, 41] },
    footStyles: { fillColor: [233, 236, 239], textColor: [33, 37, 41], fontStyle: "bold" },
  });
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

export type ExportSection = { title: string; rows: unknown[]; columns: ExportColumn<unknown>[] };
type PackFormat = "csv" | "xlsx" | "pdf" | "doc";

export async function exportPack(format: PackFormat, filename: string, title: string, subtitle: string, sections: ExportSection[]) {
  const empty = "No records in this period.";
  const lines = (section: ExportSection) => section.rows.map(row => section.columns.map(column => cell(column.value(row))));
  if (format === "csv") {
    const parts = [business, title, subtitle, generated(), ""].filter((line, index) => line || index === 4).map(escapeCsv);
    for (const section of sections) {
      parts.push(escapeCsv(section.title));
      parts.push(section.rows.length ? toCsvString(section.rows, section.columns) : empty, "");
    }
    downloadBlob(new Blob(["\ufeff", parts.join("\n")], { type: "text/csv;charset=utf-8;" }), `${filename}.csv`);
  }
  if (format === "xlsx") {
    const { Workbook } = await import("exceljs");
    const book = new Workbook();
    const used = new Set<string>();
    for (const section of sections) {
      let name = section.title.replace(/[[\]:*?/\\]/g, " ").slice(0, 28).trim() || "Sheet";
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${name.slice(0, 25)} ${n}`;
      used.add(name.toLowerCase());
      const sheet = book.addWorksheet(name);
      const top = [business, `${title}: ${section.title}`, subtitle].filter(Boolean);
      top.forEach((text, index) => { sheet.getCell(index + 1, 1).value = text; if (index < 2) sheet.getCell(index + 1, 1).font = { bold: true, size: index === 1 ? 13 : 11 }; });
      const start = top.length + 2;
      if (!section.rows.length) { sheet.getCell(start, 1).value = empty; continue; }
      const header = sheet.getRow(start);
      section.columns.forEach((column, index) => { header.getCell(index + 1).value = column.label; });
      header.font = { bold: true };
      section.rows.forEach((row, rowIndex) => {
        const line = sheet.getRow(start + 1 + rowIndex);
        section.columns.forEach((column, index) => { line.getCell(index + 1).value = column.value(row) ?? ""; });
      });
      const totals = computeTotalsRow(section.rows, section.columns);
      if (totals) {
        const line = sheet.getRow(start + 1 + section.rows.length);
        totals.forEach((value, index) => { line.getCell(index + 1).value = value !== "" && !Number.isNaN(Number(value)) ? Number(value) : value; });
        line.font = { bold: true };
      }
      section.columns.forEach((column, index) => {
        const widest = Math.max(column.label.length, ...section.rows.slice(0, 200).map(row => cell(column.value(row)).length));
        sheet.getColumn(index + 1).width = Math.min(40, widest + 2);
      });
    }
    const buffer = await book.xlsx.writeBuffer();
    downloadBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${filename}.xlsx`);
  }
  if (format === "pdf") {
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    let y = 36;
    if (business) { doc.setFontSize(10); doc.text(business, 40, y); y += 18; }
    doc.setFontSize(15); doc.text(title, 40, y); y += 16;
    doc.setFontSize(9); doc.text(subtitle, 40, y); y += 13; doc.text(generated(), 40, y); y += 22;
    sections.forEach((section, index) => {
      if (index > 0) { doc.addPage(); y = 40; }
      doc.setFontSize(12); doc.text(section.title, 40, y);
      if (!section.rows.length) { doc.setFontSize(9); doc.text(empty, 40, y + 16); return; }
      const totals = computeTotalsRow(section.rows, section.columns);
      autoTable(doc, { startY: y + 8, head: [section.columns.map(column => column.label)], body: lines(section), foot: totals ? [totals] : undefined,
        styles: { fontSize: 8, cellPadding: 4 }, headStyles: { fillColor: [33, 37, 41] },
        footStyles: { fillColor: [233, 236, 239], textColor: [33, 37, 41], fontStyle: "bold" } });
    });
    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page); doc.setFontSize(8);
      doc.text(`${title}, ${subtitle}. Page ${page} of ${pages}`, 40, doc.internal.pageSize.getHeight() - 20);
    }
    doc.save(`${filename}.pdf`);
  }
  if (format === "doc") {
    const table = (section: ExportSection) => {
      if (!section.rows.length) return `<p>${empty}</p>`;
      const td = (value: string, tag = "td") => `<${tag} style="border:1px solid #999;padding:3pt 5pt">${escapeHtml(value)}</${tag}>`;
      const totals = computeTotalsRow(section.rows, section.columns);
      return `<table><thead><tr>${section.columns.map(column => td(column.label, "th")).join("")}</tr></thead><tbody>${lines(section).map(row => `<tr>${row.map(value => td(value)).join("")}</tr>`).join("")}</tbody>${totals ? `<tfoot><tr style="font-weight:bold">${totals.map(value => td(String(value))).join("")}</tr></tfoot>` : ""}</table>`;
    };
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>@page Section1 { size: 841.9pt 595.3pt; mso-page-orientation: landscape; margin: 36pt; } div.Section1 { page: Section1; }
body { font-family: Calibri, Arial, sans-serif; font-size: 9pt; } table { border-collapse: collapse; width: 100%; margin-bottom: 12pt; } th { background: #e9ecef; } h3 { font-size: 11pt; margin: 14pt 0 4pt; }</style></head>
<body><div class="Section1">${business ? `<p style="margin:0;font-size:11pt;font-weight:bold">${escapeHtml(business)}</p>` : ""}<h2 style="margin:4pt 0;font-size:14pt">${escapeHtml(title)}</h2>
<p style="margin:0">${escapeHtml(subtitle)}</p><p style="color:#555;margin:0 0 8pt">${generated()}</p>
${sections.map(section => `<h3>${escapeHtml(section.title)}</h3>${table(section)}`).join("")}</div></body></html>`;
    downloadBlob(new Blob(["\ufeff", html], { type: "application/msword" }), `${filename}.doc`);
  }
}
