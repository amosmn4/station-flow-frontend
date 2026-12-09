import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { ExportColumn } from "@/lib/exportCsv";
import { Choice, DataTable, Empty, Field, Form, NamedOptions, Panel, RowAction, TableRows, Totals, VarianceCell, errorMessage } from "./StationControls";
import { dateTime, modules, money, pendingShift, read, shiftStatus, submitted, today, transactionLabel, variance, write,
  type Module, type Report, type Shift, type Staff, type Transaction } from "./operations";

const types = [
  { id: "daily", name: "Daily" }, { id: "shift", name: "Shift" }, { id: "staff", name: "Staff" },
  { id: "monthly", name: "Monthly" }, { id: "custom", name: "Custom" },
];

export function monthDates(month: string) {
  const last = new Date(`${month}-01T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return { from: `${month}-01`, to: last.toISOString().slice(0, 10) };
}

function safeCsv(value: string | number | null | undefined) {
  return typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(value) ? `'${value}` : value;
}

export function Export<T>({ name, rows, columns }: { name: string; rows: T[]; columns: ExportColumn<T>[] }) {
  if (!rows.length) return null;
  async function download() {
    try {
      const { exportToCsv } = await import("@/lib/exportCsv");
      exportToCsv(name, rows, columns.map(column => ({ ...column, value: row => safeCsv(column.value(row)) })));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }
  return <Button variant="outline" size="sm" onClick={download}>
    Download CSV
  </Button>;
}

export const shiftColumns: ExportColumn<Shift>[] = [
  { label: "Pump", value: shift => shift.pumpName },
  { label: "Fuel", value: shift => shift.fuelType },
  { label: "Staff", value: shift => shift.staffName },
  { label: "Opened", value: shift => dateTime(shift.openedAt) },
  { label: "Planned end", value: shift => dateTime(shift.plannedEnd) },
  { label: "Ended", value: shift => dateTime(shift.endedAt) },
  { label: "Reconciled", value: shift => dateTime(shift.reconciledAt) },
  { label: "Status", value: shiftStatus },
  { label: "Litres", value: shift => shift.millilitres === null ? null : shift.millilitres / 1000 },
  { label: "Price / L (KES)", value: shift => shift.price / 100 },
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

const transactionColumns: ExportColumn<Transaction>[] = [
  { label: "Date", value: record => dateTime(record.recordedAt) },
  { label: "Module", value: record => record.module },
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

export function TransactionTable({ rows, paged = false, renderAction }: { rows: Transaction[]; paged?: boolean; renderAction?: (row: Transaction) => React.ReactNode }) {
  const Table = paged ? TableRows : DataTable;
  return <Table headings={[...transactionColumns.map(column => column.label), ...(renderAction ? ["Action"] : [])]} rows={rows.map(record => ({
    id: record.id, cells: [...transactionColumns.map(column => column.value(record) ?? "—"), ...(renderAction ? [renderAction(record)] : [])],
  }))} />;
}

function reportUrl(path: string, parameters: Record<string, string>) {
  return `${path}/report?${new URLSearchParams(parameters)}`;
}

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
        id: row.id, cells: [dateTime(row.createdAt), row.criteria.type, row.criteria.module || row.scope,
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

export function Reports({ path, staff = [], module, mode }: {
  path: string; staff?: Staff[]; module?: Module; mode?: "staff" | "finance";
}) {
  const cache = useQueryClient();
  const [type, setType] = useState<string>(mode ?? "daily");
  const [preview, setPreview] = useState(false);
  const options = mode ? [{ id: mode, name: mode === "staff" ? "Staff" : "Finance" }]
    : types.filter(item => !module || (item.id !== "staff" && (module === "Fuel" || item.id !== "shift")));
  const [params, setParams] = useState<Record<string, string> | null>(null);
  const [snapshot, setSnapshot] = useState<Report | null>(null);
  function openReport(saved: SavedReport<Report>) {
    setShiftId(""); setParams(saved.criteria); setSnapshot(saved.snapshot); setPreview(true);
  }
  const [shiftId, setShiftId] = useState("");
  const capturedShift = snapshot?.shifts.find(item => item.id === shiftId && item.closeouts);
  const detail = useQuery({ queryKey: ["operations", path, "shift", shiftId], enabled: !!shiftId && preview && !capturedShift,
    queryFn: () => read<Report>(reportUrl(path, { type: "shift", shiftId })) });
  const shift = capturedShift ?? detail.data?.shifts[0];
  const visibleShiftColumns = shiftColumns.filter(column => [
    "Pump", "Staff", "Status", "Business date", "Net (KES)", "Variance (KES)",
  ].includes(column.label));

  return <div className="flex flex-wrap items-center gap-2">
      <Form trigger="Generate report" label="Generate report" reset={false} onSave={async fields => {
        const dates = type === "daily" ? { from: fields.day, to: fields.day }
          : type === "monthly" ? monthDates(fields.month) : { from: fields.from, to: fields.to };
        setShiftId("");
        const next = { ...dates, type, module: module ?? fields.module ?? "", employeeId: fields.employeeId === "all" ? "" : fields.employeeId ?? "" };
        openReport(await write<SavedReport<Report>>(path + "/report", next));
        await cache.invalidateQueries({ queryKey: ["operations", path, "saved-reports"] });
      }}>
        <Choice label="Report type" options={options} value={type} onChange={value => {
          setType(value); setParams(null); setShiftId("");
        }} />
        {!module && !mode && !["staff", "shift"].includes(type) && <Choice label="Module" name="module"
          options={[{ id: "", name: "All modules" }, ...NamedOptions(modules)]} optional />}
        {type === "daily" && <Field label="Date" name="day" type="date" required defaultValue={today()} />}
        {type === "monthly" && <Field label="Month" name="month" type="month" required defaultValue={today().slice(0, 7)} />}
        {["staff", "shift", "custom", "finance"].includes(type) && <>
          <Field label="From (optional)" name="from" type="date" />
          <Field label="To (optional)" name="to" type="date" />
        </>}
        {type === "staff" && <Choice label="Staff member" name="employeeId" options={[{ id: "all", name: "All staff" }, ...staff]} />}
      </Form>
    <div className="w-full"><ReportHistory path={path}
      scope={module || mode} onOpen={openReport} /></div>
    <Dialog open={preview && !!snapshot && !!params} onOpenChange={setPreview}>
      {snapshot && params && <DialogContent aria-describedby={undefined} className="max-h-[90vh] w-[96vw] max-w-6xl overflow-y-auto">
      <DialogTitle>Report preview{params.module ? ` · ${params.module}` : ""}</DialogTitle>
      <p className="text-sm text-muted-foreground">{params.from || "Earliest record"} to {params.to || "Latest record"} · Kenya time</p>
      {params.type !== "finance" && <StaffSales report={snapshot} />}
      {(!params.module || params.module === "Fuel") && <Panel title="Fuel shifts">
        <div className="mb-3"><Export name={`${params.type}-fuel-shifts-${params.from}`} columns={shiftColumns} rows={snapshot.shifts} /></div>
        <DataTable headings={[...visibleShiftColumns.map(column => column.label), "Details"]} rows={snapshot.shifts.map(row => ({
          id: row.id, cells: [...visibleShiftColumns.map(column => column.label === "Variance (KES)" && row.expected != null ? <VarianceCell value={variance(row)} /> : column.value(row) ?? "—"),
            <RowAction action="view" label="View shift" onClick={() => setShiftId(row.id)} />],
        }))} />
      </Panel>}
      {shiftId && <Panel title={shift ? `Closeout history · ${shift.pumpName} · ${shift.staffName}` : "Closeout history"}>
        {detail.error && <p role="alert" className="text-destructive">{errorMessage(detail.error)}</p>}
        {detail.isFetching && <Empty>Loading shift…</Empty>}
        {shift && <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Opened {dateTime(shift.openedAt)} · Planned end {dateTime(shift.plannedEnd)} · Reconciled {dateTime(shift.reconciledAt)} · {money(shift.price)}/L
          </p>
          <DataTable headings={["Recorded", "Litres", "Expected", "Cash", "M-Pesa", "Card", "Credit", "Discount", "Variance", "Correction reason"]}
            rows={(shift.closeouts ?? []).map(row => ({ id: row.id, cells: [dateTime(row.recordedAt), row.millilitres / 1000,
              money(row.expected), money(row.cash), money(row.mpesa), money(row.card ?? 0), money(row.credit ?? 0), money(row.discount ?? 0), <VarianceCell value={variance(row)} />, row.note ?? "—"] }))}
            empty="No closeout has been entered." />
        </div>}
      </Panel>}
      {params.type === "staff" && <Panel title="Attendance">
        <div className="mb-3"><Export name={`attendance-${params.from}`} rows={snapshot.clocks} columns={[
          { label: "Staff member", value: row => row.staffName },
          { label: "Clocked in", value: row => dateTime(row.clockIn) },
          { label: "Clocked out", value: row => dateTime(row.clockOut) },
        ]} /></div>
        <DataTable headings={["Staff member", "Clocked in", "Clocked out"]} rows={snapshot.clocks.map(row => ({
          id: row.id, cells: [row.staffName, dateTime(row.clockIn), dateTime(row.clockOut)],
        }))} />
      </Panel>}
      {!["shift", "staff"].includes(params.type) && <Panel title="Sales, expenses and stock movements">
        <div className="mb-3"><Export name={`${params.type}-transactions-${params.from}`} rows={snapshot.transactions} columns={transactionColumns} /></div>
        <TransactionTable rows={snapshot.transactions} />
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
