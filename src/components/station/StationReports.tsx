import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ChevronDown, Download } from "lucide-react";
import type { ExportColumn, ExportSection } from "@/lib/exportCsv";
import { Choice, DataTable, Empty, Field, Form, NamedOptions, Panel, RowAction, TableRows, Totals, VarianceCell, errorMessage } from "./StationControls";
import { dateTime, modules, money, nozzleReadings, pendingShift, read, shiftPrices, shiftStatus, submitted, today, transactionLabel, variance, write,
  type Module, type Pump, type Report, type Shift, type Staff, type Transaction } from "./operations";

export function monthDates(month: string) {
  const last = new Date(`${month}-01T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return { from: `${month}-01`, to: last.toISOString().slice(0, 10) };
}

function safeCsv(value: string | number | null | undefined) {
  return typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(value) ? `'${value}` : value;
}

export function Export<T>({ name, rows, columns, title, subtitle, load, sections, label = "Download" }: { name: string; rows: T[]; columns: ExportColumn<T>[]; title?: string; subtitle?: string; load?: () => Promise<T[]>; sections?: () => ExportSection[]; label?: string }) {
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  async function download(format: "csv" | "xlsx" | "pdf" | "doc") {
    setOpen(false);
    setBusy(format);
    try {
      const files = await import("@/lib/exportCsv");
      if (sections) {
        const parts = sections();
        if (!parts.some(part => part.rows.length)) throw new Error("There are no records to download for this period.");
        const clean = format === "csv" || format === "xlsx" ? parts.map(part => ({ ...part, columns: part.columns.map(column => ({ ...column, value: (row: unknown) => safeCsv(column.value(row)) })) })) : parts;
        await files.exportPack(format, name, title ?? name, subtitle ?? "", clean);
        return;
      }
      const data = load ? await load() : rows;
      if (!data.length) throw new Error("There are no records to download for these filters.");
      const safe = columns.map(column => ({ ...column, value: (row: T) => safeCsv(column.value(row)) }));
      if (format === "csv") files.exportToCsv(name, data, safe);
      if (format === "xlsx") await files.exportToExcel(name, data, safe, title, subtitle);
      if (format === "pdf") await files.exportToPdf(name, data, columns, title, subtitle);
      if (format === "doc") files.exportToWord(name, data, columns, title, subtitle);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy("");
    }
  }
  return <div ref={box} className="relative inline-block">
    <Button variant="outline" size="sm" disabled={!!busy} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Download className="h-4 w-4" aria-hidden="true" />{busy ? "Preparing…" : label}<ChevronDown className="h-4 w-4" aria-hidden="true" />
    </Button>
    {open && <div role="menu" className="absolute right-0 z-50 mt-1 w-44 rounded-md border bg-popover p-1 text-sm shadow-md">
      {([["pdf", "PDF document"], ["xlsx", "Excel workbook"], ["doc", "Word document"], ["csv", "CSV file"]] as const).map(([format, label]) =>
        <button key={format} type="button" role="menuitem" className="flex w-full items-center rounded px-2 py-1.5 text-left hover:bg-muted focus:bg-muted focus:outline-none"
          onClick={() => download(format)}>{label}</button>)}
    </div>}
  </div>;
}

export const shiftColumns: ExportColumn<Shift>[] = [
  { label: "Pump", value: shift => shift.pumpName },
  { label: "Fuel", value: shift => shift.fuelType },
  { label: "Staff", value: shift => shift.staffName },
  { label: "Opened", value: shift => dateTime(shift.openedAt) },
  { label: "Planned end", value: shift => dateTime(shift.plannedEnd) },
  { label: "Ended", value: shift => dateTime(shift.endedAt) },
  { label: "Closed", value: shift => dateTime(shift.reconciledAt) },
  { label: "Status", value: shiftStatus },
  { label: "Litres", value: shift => shift.millilitres === null ? null : shift.millilitres / 1000 },
  { label: "Price / L (KES)", value: shift => shift.nozzles?.length ? shiftPrices(shift) : (shift.price ?? 0) / 100 },
  { label: "Nozzle readings", value: shift => nozzleReadings(shift) || null },
  { label: "Business date", value: shift => shift.saleDay },
  { label: "Discount (KES)", value: shift => (shift.discount ?? 0) / 100 },
  { label: "Card (KES)", value: shift => (shift.card ?? 0) / 100 },
  { label: "Invoice credit (KES)", value: shift => (shift.credit ?? 0) / 100 },
  { label: "Net (KES)", value: shift => shift.expected == null ? null : (shift.expected - (shift.discount ?? 0)) / 100 },
  { label: "Expected (KES)", value: shift => shift.expected === null ? null : shift.expected / 100 },
  { label: "Cash (KES)", value: shift => shift.cash === null ? null : shift.cash / 100 },
  { label: "M-Pesa (KES)", value: shift => shift.mpesa === null ? null : shift.mpesa / 100 },
  { label: "Submitted (KES)", value: shift => (shift.endedAt || pendingShift(shift)) ? submitted(shift) / 100 : null },
  { label: "Variance (KES)", value: shift => (shift.endedAt || pendingShift(shift)) ? variance(shift) / 100 : null },
];

export const transactionColumns: ExportColumn<Transaction>[] = [
  { label: "Date", value: record => dateTime(record.recordedAt) },
  { label: "Module", value: record => record.module },
  { label: "Source", value: record => record.workRecordId ? record.description.split(" · ")[0] : record.kind === "sale" ? "Direct sale" : "Manual entry" },
  { label: "Type", value: record => transactionLabel[record.kind] },
  { label: "Details", value: record => record.description },
  { label: "Staff", value: record => record.staffName },
  { label: "Discount (KES)", value: record => record.kind === "sale" ? (record.discount ?? 0) / 100 : null },
  { label: "Quantity", value: record => record.quantity },
  { label: "Cash (KES)", value: record => record.kind === "sale" ? record.cash / 100 : null },
  { label: "M-Pesa (KES)", value: record => record.kind === "sale" ? record.mpesa / 100 : null },
  { label: "Card (KES)", value: record => record.card == null ? null : record.card / 100 },
  { label: "Expense (KES)", value: record => record.kind === "expense" ? record.expense / 100 : null },
];

export function TransactionTable({ rows, paged = false, renderAction, columns = transactionColumns }: {
  rows: Transaction[]; paged?: boolean; renderAction?: (row: Transaction) => React.ReactNode; columns?: ExportColumn<Transaction>[];
}) {
  const Table = paged ? TableRows : DataTable;
  return <Table headings={[...columns.map(column => column.label), ...(renderAction ? ["Action"] : [])]} rows={rows.map(record => ({
    id: record.id, cells: [...columns.map(column => column.value(record) ?? "—"), ...(renderAction ? [renderAction(record)] : [])],
  }))} />;
}

const shiftDefaults = ["Pump", "Fuel", "Staff", "Status", "Business date", "Litres", "Net (KES)", "Variance (KES)"];
const transactionDefaults = transactionColumns.map(column => column.label);
const periods = [
  { id: "today", name: "Today" }, { id: "yesterday", name: "Yesterday" }, { id: "week", name: "This week" },
  { id: "month", name: "This month" }, { id: "lastMonth", name: "Last month" }, { id: "custom", name: "Custom range" },
];

function shiftDay(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function periodDates(period: string, from = "", to = "") {
  const now = today();
  if (period === "today") return { from: now, to: now };
  if (period === "yesterday") { const day = shiftDay(now, -1); return { from: day, to: day }; }
  if (period === "week") return { from: shiftDay(now, -((new Date(`${now}T00:00:00Z`).getUTCDay() + 6) % 7)), to: now };
  if (period === "month") return { from: `${now.slice(0, 7)}-01`, to: now };
  if (period === "lastMonth") return monthDates(shiftDay(`${now.slice(0, 7)}-01`, -1).slice(0, 7));
  return { from, to };
}

function pickColumns<T>(all: ExportColumn<T>[], labels: string[]) {
  return all.filter(column => labels.includes(column.label));
}

function ColumnPicker({ legend, options, value, onChange }: { legend: string; options: string[]; value: string[]; onChange: (value: string[]) => void }) {
  return <fieldset className="sm:col-span-2 rounded-md border p-3">
    <legend className="px-1 text-sm font-medium">{legend}</legend>
    <div className="mb-2 flex gap-2 text-xs">
      <button type="button" className="underline" onClick={() => onChange(options)}>Select all</button>
      <button type="button" className="underline" onClick={() => onChange([])}>Clear</button>
    </div>
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {options.map(option => <label key={option} className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={value.includes(option)} onChange={event =>
          onChange(event.target.checked ? options.filter(item => item === option || value.includes(item)) : value.filter(item => item !== option))} />
        {option}
      </label>)}
    </div>
  </fieldset>;
}

function reportUrl(path: string, parameters: Record<string, string>) {
  return `${path}/report?${new URLSearchParams(parameters)}`;
}

const reportNames: Record<string, string> = { custom: "Sales and operations", shift: "Fuel shifts", staff: "Staff performance",
  finance: "Finance", daily: "Daily", monthly: "Monthly" };

export type SavedReport<T> = {
  id: string; scope: string; createdAt: string; criteria: Record<string, string>; snapshot: T;
};

export function ReportHistory<T>({ path, scope, onOpen }: {
  path: string; scope?: string; onOpen: (report: SavedReport<T>) => void;
}) {
  const cache = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reports = useQuery({ queryKey: ["operations", path, "saved-reports", scope],
    queryFn: () => read<Omit<SavedReport<T>, "snapshot">[]>(
      `${path}/saved-reports${scope ? "?scope=" + encodeURIComponent(scope) : ""}`) });
  return <Panel title="Saved reports">
    {reports.isLoading && <Empty>Loading saved reports…</Empty>}
    {(error || reports.error) && <p role="alert" className="text-sm text-destructive">{error || errorMessage(reports.error)}</p>}
    {reports.data && <DataTable alwaysPaginate headings={["Generated", "Type", "Module", "Period", "Action"]}
      empty="No reports have been saved here." rows={reports.data.filter(row => scope || row.scope !== "collections").map(row => ({
        id: row.id, cells: [dateTime(row.createdAt), reportNames[row.criteria.type] ?? row.criteria.type, row.criteria.module || row.scope,
          [row.criteria.from, row.criteria.to].filter(Boolean).join(" – ") || "All dates",
          <div className="flex gap-1"><RowAction action="view" label="View or download report" disabled={busy} onClick={async () => {
            setBusy(true); setError("");
            try { onOpen(await read<SavedReport<T>>(`${path}/saved-reports/${row.id}`)); }
            catch (err) { setError(errorMessage(err)); }
            finally { setBusy(false); }
          }} />
          <Form rowAction="delete" trigger="Delete report" label="Delete saved report" success="Saved report deleted."
            onSave={async () => {
              await api.delete(`/operations/stations${path}/saved-reports/${row.id}`);
              await cache.invalidateQueries({ queryKey: ["operations", path, "saved-reports"] });
            }}>
            <p className="sm:col-span-2 text-sm">Delete the saved report generated on {dateTime(row.createdAt)}? The underlying transactions will still be available.</p>
          </Form></div>],
      }))} />}
  </Panel>;
}

export function Reports({ path, staff = [], pumps = [], module, mode }: {
  path: string; staff?: Staff[]; pumps?: Pump[]; module?: Module; mode?: "staff" | "finance";
}) {
  const cache = useQueryClient();
  const options = mode ? [{ id: mode, name: mode === "staff" ? "Staff performance" : "Finance" }] : [
    { id: "custom", name: "Sales and operations" },
    ...(!module || module === "Fuel" ? [{ id: "shift", name: "Fuel shifts" }] : []),
    ...(!module ? [{ id: "staff", name: "Staff performance" }] : []),
  ];
  const [type, setType] = useState<string>(options[0].id);
  const [period, setPeriod] = useState("today");
  const [moduleChoice, setModuleChoice] = useState<string>(module ?? "");
  const [fuelColumns, setFuelColumns] = useState(shiftDefaults);
  const [saleColumns, setSaleColumns] = useState(transactionDefaults);
  const [preview, setPreview] = useState(false);
  const [params, setParams] = useState<Record<string, string> | null>(null);
  const [snapshot, setSnapshot] = useState<Report | null>(null);
  const [shiftId, setShiftId] = useState("");
  function openReport(saved: SavedReport<Report>) {
    setShiftId(""); setParams(saved.criteria); setSnapshot(saved.snapshot); setPreview(true);
  }
  const capturedShift = snapshot?.shifts.find(item => item.id === shiftId && item.closeouts);
  const detail = useQuery({ queryKey: ["operations", path, "shift", shiftId], enabled: !!shiftId && preview && !capturedShift,
    queryFn: () => read<Report>(reportUrl(path, { type: "shift", shiftId })) });
  const shift = capturedShift ?? detail.data?.shifts[0];
  const fuelRelevant = (!moduleChoice || moduleChoice === "Fuel") && type !== "finance";
  const salesRelevant = moduleChoice !== "Fuel" && type !== "shift";
  const chosen = (() => {
    try { return params?.columns ? JSON.parse(params.columns) as { fuel?: string[]; sales?: string[] } : {}; }
    catch { return {}; }
  })();
  const shownShiftColumns = pickColumns(shiftColumns, chosen.fuel?.length ? chosen.fuel : shiftDefaults);
  const shownSaleColumns = pickColumns(transactionColumns, chosen.sales?.length ? chosen.sales : transactionDefaults);
  const periodName = params?.period ? periods.find(item => item.id === params.period)?.name : "";
  const title = params ? `${params.module || "All modules"} report · ${params.from || "Earliest"} to ${params.to || "Latest"}` : "";

  return <div className="flex flex-wrap items-center gap-2">
      <Form trigger="Build report" label="Generate report" reset={false} onSave={async fields => {
        const dates = periodDates(period, fields.from, fields.to);
        if (dates.from && dates.to && dates.from > dates.to) throw new Error("The start date must be on or before the end date.");
        setShiftId("");
        const next = { ...dates, type, period, module: module ?? moduleChoice, employeeId: fields.employeeId ?? "",
          pumpId: fuelRelevant ? fields.pumpId ?? "" : "", fuelType: fuelRelevant ? fields.fuelType ?? "" : "",
          columns: JSON.stringify({ fuel: fuelColumns, sales: saleColumns }) };
        openReport(await write<SavedReport<Report>>(path + "/report", next));
        await cache.invalidateQueries({ queryKey: ["operations", path, "saved-reports"] });
      }}>
        <Choice label="Report" options={options} value={type} onChange={value => { setType(value); setParams(null); setShiftId(""); }} />
        {!module && !mode && type === "custom" && <Choice label="Module" optional value={moduleChoice} onChange={setModuleChoice}
          options={[{ id: "", name: "All modules" }, ...NamedOptions(modules)]} />}
        <Choice label="Period" options={periods} value={period} onChange={setPeriod} />
        {period === "custom" ? <>
          <Field label="From" name="from" type="date" />
          <Field label="To" name="to" type="date" />
        </> : <p className="self-end pb-2 text-sm text-muted-foreground">{(({ from, to }) => from === to ? from : `${from} to ${to}`)(periodDates(period))}</p>}
        {staff.length > 0 && type !== "finance" && <Choice label="Staff member" name="employeeId" optional options={[{ id: "", name: "All staff" }, ...staff]} />}
        {fuelRelevant && pumps.length > 0 && <Choice label="Pump" name="pumpId" optional options={[{ id: "", name: "All pumps" }, ...pumps.map(pump => ({ id: pump.id, name: `${pump.name} · ${pump.fuelType}` }))]} />}
        {fuelRelevant && <Choice label="Fuel type" name="fuelType" optional options={[{ id: "", name: "All fuel types" }, ...NamedOptions(["Diesel", "Petrol", "Kerosene"])]} />}
        {fuelRelevant && <ColumnPicker legend="Fuel shift columns" options={shiftColumns.map(column => column.label)} value={fuelColumns} onChange={setFuelColumns} />}
        {salesRelevant && <ColumnPicker legend="Sales and stock columns" options={transactionDefaults} value={saleColumns} onChange={setSaleColumns} />}
        {fuelRelevant && <p className="sm:col-span-2 text-xs text-muted-foreground">Filtering by pump or fuel type limits the report to fuel shifts.</p>}
      </Form>
    <div className="w-full"><ReportHistory path={path} scope={module || mode} onOpen={openReport} /></div>
    <Dialog open={preview && !!snapshot && !!params} onOpenChange={setPreview}>
      {snapshot && params && <DialogContent aria-describedby={undefined} className="max-h-[90vh] w-[96vw] max-w-6xl overflow-y-auto">
      <DialogTitle>Report preview{params.module ? ` · ${params.module}` : ""}</DialogTitle>
      <p className="text-sm text-muted-foreground">{periodName ? `${periodName} · ` : ""}{params.from || "Earliest record"} to {params.to || "Latest record"} · Kenya time
        {params.fuelType ? ` · ${params.fuelType}` : ""}{params.employeeId ? ` · ${staff.find(person => person.id === params.employeeId)?.name ?? "Selected staff"}` : ""}</p>
      {params.type !== "finance" && <StaffSales report={snapshot} />}
      {(!params.module || params.module === "Fuel") && <Panel title="Fuel shifts">
        <div className="mb-3"><Export name={`fuel-shifts-${params.from}-${params.to}`} title={`Fuel shifts · ${title}`} columns={shownShiftColumns} rows={snapshot.shifts} /></div>
        <DataTable headings={[...shownShiftColumns.map(column => column.label), "Details"]} rows={snapshot.shifts.map(row => ({
          id: row.id, cells: [...shownShiftColumns.map(column => column.label === "Variance (KES)" && row.expected != null ? <VarianceCell value={variance(row)} /> : column.value(row) ?? "—"),
            <RowAction action="view" label="View shift" onClick={() => setShiftId(row.id)} />],
        }))} />
      </Panel>}
      {shiftId && <Panel title={shift ? `Closeout history · ${shift.pumpName} · ${shift.staffName}` : "Closeout history"}>
        {detail.error && <p role="alert" className="text-destructive">{errorMessage(detail.error)}</p>}
        {detail.isFetching && <Empty>Loading shift…</Empty>}
        {shift && <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Opened {dateTime(shift.openedAt)} · Planned end {dateTime(shift.plannedEnd)} · Closed {dateTime(shift.reconciledAt)} · {shiftPrices(shift)} per litre
          </p>
          {!!shift.nozzles?.length && <TableRows headings={["Nozzle", "Fuel", "Price / L", "Opening (L)", "Closing (L)", "Litres", "Expected", "Meter note"]}
            rows={shift.nozzles.map(line => ({ id: line.id, cells: [line.nozzleName, line.fuelType, money(line.price), line.meterOpening ?? "—",
              line.meterClosing ?? "—", line.millilitres == null ? "—" : line.millilitres / 1000, line.expected == null ? "—" : money(line.expected),
              line.gapNote ? `${line.gapNote} (expected ${line.expectedOpening})` : "—"] }))} />}
          <DataTable headings={["Recorded", "Litres", "Expected", "Cash", "M-Pesa", "Card", "Credit", "Discount", "Variance", "Correction reason"]}
            rows={(shift.closeouts ?? []).map(row => ({ id: row.id, cells: [dateTime(row.recordedAt), row.millilitres / 1000,
              money(row.expected), money(row.cash), money(row.mpesa), money(row.card ?? 0), money(row.credit ?? 0), money(row.discount ?? 0), <VarianceCell value={variance(row)} />, row.note ?? "—"] }))}
            empty="No closeout has been entered." />
        </div>}
      </Panel>}
      {params.type === "staff" && <Panel title="Attendance">
        <div className="mb-3"><Export name={`attendance-${params.from}`} title={`Attendance · ${title}`} rows={snapshot.clocks} columns={[
          { label: "Staff member", value: row => row.staffName },
          { label: "Clocked in", value: row => dateTime(row.clockIn) },
          { label: "Clocked out", value: row => dateTime(row.clockOut) },
        ]} /></div>
        <DataTable headings={["Staff member", "Clocked in", "Clocked out"]} rows={snapshot.clocks.map(row => ({
          id: row.id, cells: [row.staffName, dateTime(row.clockIn), dateTime(row.clockOut)],
        }))} />
      </Panel>}
      {params.type !== "shift" && params.module !== "Fuel" && <Panel title="Sales, expenses and stock movements">
        <div className="mb-3"><Export name={`transactions-${params.from}-${params.to}`} title={`Sales and stock · ${title}`} rows={snapshot.transactions} columns={shownSaleColumns} /></div>
        <TransactionTable rows={snapshot.transactions} columns={shownSaleColumns} />
      </Panel>}
      </DialogContent>}
    </Dialog>
  </div>;
}

function StaffSales({ report }: { report: Report }) {
  const rows = new Map<string, { id: string; day: string; staff: string; gross: number; discount: number }>();
  function add(day: string, staff: string, employeeId: string, gross: number, discount: number) {
    const id = `${day}:${employeeId}`;
    const row = rows.get(id) ?? { id, day, staff, gross: 0, discount: 0 };
    row.gross += gross;
    row.discount += discount;
    rows.set(id, row);
  }
  const kenyaDay = (value: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Nairobi" }).format(new Date(value));
  for (const shift of report.shifts) if (shift.reconciledAt) {
    add(shift.saleDay ?? kenyaDay(shift.endedAt ?? shift.reconciledAt), shift.staffName,
      shift.employeeId ?? shift.staffName, shift.expected ?? 0, shift.discount ?? 0);
  }
  for (const sale of report.transactions) if (sale.kind === "sale") {
    add(kenyaDay(sale.recordedAt), sale.staffName ?? "Unassigned", sale.employeeId ?? "unassigned",
      sale.cash + sale.mpesa + (sale.discount ?? 0), sale.discount ?? 0);
  }
  const totals = [...rows.values()].sort((a, b) => b.day.localeCompare(a.day) || a.staff.localeCompare(b.staff));
  const headings = ["Business date", "Staff", "Gross sales (KES)", "Discounts (KES)", "Net sales (KES)"];
  return <Panel title="Daily sales and discounts per staff">
    <div className="mb-3"><Export name="daily-sales-by-staff" rows={totals} columns={[
      { label: headings[0], value: row => row.day }, { label: headings[1], value: row => row.staff },
      { label: headings[2], value: row => row.gross / 100 }, { label: headings[3], value: row => row.discount / 100 },
      { label: headings[4], value: row => (row.gross - row.discount) / 100 },
    ]} /></div>
    <DataTable headings={headings} rows={totals.map(row => ({
      id: row.id, cells: [row.day, row.staff, money(row.gross), money(row.discount), money(row.gross - row.discount)],
    }))} />
  </Panel>;
}

export function Finance({ path, refresh }: { path: string; refresh: () => Promise<unknown> }) {
  const [dates, setDates] = useState({ from: "", to: "" });
  const finance = useQuery({ queryKey: ["operations", path, "finance", dates],
    queryFn: () => read<Report>(reportUrl(path, { type: "finance", ...dates })) });
  const fuelReceipts: Transaction[] = (finance.data?.shifts ?? []).map(shift => ({
    id: shift.id, module: "Fuel", kind: "sale", description: `${shift.pumpName} · ${shift.staffName}`,
    discount: shift.discount, card: shift.card, staffName: shift.staffName,
    quantity: (shift.millilitres ?? 0) / 1000, cash: shift.cash ?? 0, mpesa: shift.mpesa ?? 0,
    expense: 0, recordedAt: shift.saleDay ? `${shift.saleDay}T00:00:00+03:00` : shift.reconciledAt!,
  }));
  const ledger = [...(finance.data?.transactions ?? []), ...fuelReceipts]
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  const moduleTotals = modules.map(module => {
    const rows = ledger.filter(row => row.module === module);
    const cash = rows.reduce((value, entry) => value + entry.cash, 0);
    const mpesa = rows.reduce((value, entry) => value + entry.mpesa, 0);
    const expense = rows.reduce((value, entry) => value + entry.expense, 0);
    const card = rows.reduce((sum, entry) => sum + (entry.card ?? 0), 0);
    return { module, cash, mpesa, card, expense };
  });
  const cash = moduleTotals.reduce((value, entry) => value + entry.cash, 0);
  const mpesa = moduleTotals.reduce((value, entry) => value + entry.mpesa, 0);
  const card = moduleTotals.reduce((value, entry) => value + entry.card, 0);
  const credit = (finance.data?.shifts ?? []).reduce((sum, row) => sum + (row.credit ?? 0), 0);
  const collections = (finance.data?.collections ?? []).reduce((sum, row) => sum + row.amount, 0);
  const expenses = moduleTotals.reduce((value, entry) => value + entry.expense, 0);
  return <div className="space-y-5">
    <Panel title="Operating summary" actions={<>
      <Form variant="outline" trigger="Filter dates" label="Apply dates" reset={false} onSave={async values => { setDates({ from: values.from, to: values.to }); }}>
        <Field label="From (optional)" name="from" type="date" defaultValue={dates.from} />
        <Field label="To (optional)" name="to" type="date" defaultValue={dates.to} />
      </Form>
      <Form trigger="Record expense" label="Save expense" success="Operating expense saved." onSave={async fields => {
        await write(`${path}/transactions`, { ...fields, kind: "expense" });
        await refresh();
      }}>
        <Choice label="Module" name="module" options={NamedOptions(modules)} />
        <Field label="Expense description" name="description" required maxLength={120} />
        <Field label="Amount (KES)" name="expense" type="number" required step="0.01" min="0.01" />
      </Form>
    </>}>
      {finance.isFetching && <p className="mt-4 text-sm text-muted-foreground">Loading finance summary…</p>}
      {finance.error && <p className="mt-4 text-destructive" role="alert">{errorMessage(finance.error)}</p>}
      {finance.data && <div className="mt-5 space-y-4">
        <Totals values={[["Cash sales", cash], ["M-Pesa sales", mpesa], ["Card sales", card], ["Fuel billed on credit", credit], ["Standalone invoices", finance.data.standaloneBilled ?? 0], ["Client payments received", collections], ["Expenses", expenses], ["Net cash flow", cash + mpesa + card + collections - expenses]]} />
        <DataTable headings={["Module", "Direct receipts", "Expenses", "Net direct receipts"]} rows={moduleTotals.map(row => ({
          id: row.module, cells: [row.module, money(row.cash + row.mpesa + row.card), money(row.expense), money(row.cash + row.mpesa + row.card - row.expense)],
        }))} />
      </div>}
    </Panel>
    {finance.data && <Panel title="Sales and expenses"><TransactionTable rows={ledger} /></Panel>}
  </div>;
}
