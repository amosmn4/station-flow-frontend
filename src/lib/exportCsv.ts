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

