import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { ExportColumn } from "@/lib/exportCsv";
import { Choice, DataTable, Empty, Field, Form, NamedOptions, Panel, TableRows, Totals, errorMessage } from "./StationControls";
import { dateTime, modules, money, read, shiftStatus, submitted, today, transactionLabel, variance, write,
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

function Export<T>({ name, rows, columns }: { name: string; rows: T[]; columns: ExportColumn<T>[] }) {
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

const shiftColumns: ExportColumn<Shift>[] = [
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
  { label: "Expected (KES)", value: shift => shift.expected === null ? null : shift.expected / 100 },
  { label: "Cash (KES)", value: shift => shift.cash === null ? null : shift.cash / 100 },
  { label: "M-Pesa (KES)", value: shift => shift.mpesa === null ? null : shift.mpesa / 100 },
  { label: "Submitted (KES)", value: shift => shift.endedAt ? submitted(shift) / 100 : null },
  { label: "Variance (KES)", value: shift => shift.endedAt ? variance(shift) / 100 : null },
];

const transactionColumns: ExportColumn<Transaction>[] = [
  { label: "Date", value: record => dateTime(record.recordedAt) },
  { label: "Module", value: record => record.module },
  { label: "Type", value: record => transactionLabel[record.kind] },
  { label: "Details", value: record => record.description },
  { label: "Quantity", value: record => record.quantity },
  { label: "Cash (KES)", value: record => record.kind === "sale" ? record.cash / 100 : null },
  { label: "M-Pesa (KES)", value: record => record.kind === "sale" ? record.mpesa / 100 : null },
  { label: "Expense (KES)", value: record => record.kind === "expense" ? record.expense / 100 : null },
];

export function TransactionTable({ rows, paged = false }: { rows: Transaction[]; paged?: boolean }) {
  const Table = paged ? TableRows : DataTable;
  return <Table headings={transactionColumns.map(column => column.label)} rows={rows.map(record => ({
    id: record.id, cells: transactionColumns.map(column => column.value(record) ?? "—"),
  }))} />;
}

function reportUrl(path: string, parameters: Record<string, string>) {
  return `${path}/report?${new URLSearchParams(parameters)}`;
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
  const [shiftId, setShiftId] = useState("");
  const report = useQuery({ queryKey: ["operations", path, "report", params], enabled: !!params,
    queryFn: () => read<Report>(reportUrl(path, params!)) });
  const detail = useQuery({ queryKey: ["operations", path, "shift", shiftId], enabled: !!shiftId,
    queryFn: () => read<Report>(reportUrl(path, { type: "shift", shiftId })) });
  const shift = detail.data?.shifts[0];
  const visibleShiftColumns = shiftColumns.filter(column => [
    "Pump", "Fuel", "Staff", "Ended", "Status", "Litres", "Expected (KES)", "Submitted (KES)", "Variance (KES)",
  ].includes(column.label));

  return <div className="space-y-5">
    <Panel title="Choose a report">
      <Form trigger="Configure report" label="Generate report" reset={false} onSave={async fields => {
        const dates = type === "daily" ? { from: fields.day, to: fields.day }
          : type === "monthly" ? monthDates(fields.month) : { from: fields.from, to: fields.to };
        setShiftId("");
        const next = { ...dates, type, module: module ?? fields.module ?? "", employeeId: fields.employeeId === "all" ? "" : fields.employeeId ?? "" };
        await cache.fetchQuery({ queryKey: ["operations", path, "report", next], staleTime: 0,
          queryFn: () => read<Report>(reportUrl(path, next)) });
        setParams(next);
        setPreview(true);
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
    </Panel>
    {report.isFetching && <Empty>Loading report…</Empty>}
    {report.error && <p className="text-destructive" role="alert">{errorMessage(report.error)}</p>}
    {report.data && params && <Button variant="outline" onClick={() => setPreview(true)}>Preview report</Button>}
    <Dialog open={preview && !!report.data && !!params} onOpenChange={setPreview}>
      {report.data && params && <DialogContent aria-describedby={undefined} className="max-h-[90vh] w-[96vw] max-w-6xl overflow-y-auto">
      <DialogTitle>Report preview{params.module ? ` · ${params.module}` : ""}</DialogTitle>
      <p className="text-sm text-muted-foreground">{params.from || "Earliest record"} to {params.to || "Latest record"} · Kenya time</p>
      {(!params.module || params.module === "Fuel") && <Panel title="Fuel shifts">
        <div className="mb-3"><Export name={`${type}-fuel-shifts-${params.from}`} columns={shiftColumns} rows={report.data.shifts} /></div>
        <DataTable headings={[...visibleShiftColumns.map(column => column.label), "Details"]} rows={report.data.shifts.map(row => ({
          id: row.id, cells: [...visibleShiftColumns.map(column => column.value(row) ?? "—"),
            <Button variant="outline" size="sm" onClick={() => setShiftId(row.id)}>View shift</Button>],
        }))} />
      </Panel>}
      {shiftId && <Panel title={shift ? `Closeout history · ${shift.pumpName} · ${shift.staffName}` : "Closeout history"}>
        {detail.error && <p role="alert" className="text-destructive">{errorMessage(detail.error)}</p>}
        {detail.isFetching && <Empty>Loading shift…</Empty>}
        {shift && <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Opened {dateTime(shift.openedAt)} · Planned end {dateTime(shift.plannedEnd)} · Reconciled {dateTime(shift.reconciledAt)} · {money(shift.price)}/L
          </p>
          <DataTable headings={["Recorded", "Litres", "Expected", "Cash", "M-Pesa", "Variance", "Correction reason"]}
            rows={(shift.closeouts ?? []).map(row => ({ id: row.id, cells: [dateTime(row.recordedAt), row.millilitres / 1000,
              money(row.expected), money(row.cash), money(row.mpesa), money(variance(row)), row.note ?? "—"] }))}
            empty="No closeout has been entered." />
        </div>}
      </Panel>}
      {params.type === "staff" && <Panel title="Attendance">
        <div className="mb-3"><Export name={`attendance-${params.from}`} rows={report.data.clocks} columns={[
          { label: "Staff member", value: row => row.staffName },
          { label: "Clocked in", value: row => dateTime(row.clockIn) },
          { label: "Clocked out", value: row => dateTime(row.clockOut) },
        ]} /></div>
        <DataTable headings={["Staff member", "Clocked in", "Clocked out"]} rows={report.data.clocks.map(row => ({
          id: row.id, cells: [row.staffName, dateTime(row.clockIn), dateTime(row.clockOut)],
        }))} />
      </Panel>}
      {!["shift", "staff"].includes(params.type) && <Panel title="Sales, expenses and stock movements">
        <div className="mb-3"><Export name={`${type}-transactions-${params.from}`} rows={report.data.transactions} columns={transactionColumns} /></div>
        <TransactionTable rows={report.data.transactions} />
      </Panel>}
      </DialogContent>}
    </Dialog>
  </div>;
}

export function Finance({ path, refresh }: { path: string; refresh: () => Promise<unknown> }) {
  const [dates, setDates] = useState({ from: "", to: "" });
  const finance = useQuery({ queryKey: ["operations", path, "finance", dates],
    queryFn: () => read<Report>(reportUrl(path, { type: "finance", ...dates })) });
  const fuelReceipts: Transaction[] = (finance.data?.shifts ?? []).map(shift => ({
    id: shift.id, module: "Fuel", kind: "sale", description: `${shift.pumpName} · ${shift.staffName}`,
    quantity: (shift.millilitres ?? 0) / 1000, cash: shift.cash ?? 0, mpesa: shift.mpesa ?? 0,
    expense: 0, recordedAt: shift.reconciledAt!,
  }));
  const ledger = [...(finance.data?.transactions ?? []), ...fuelReceipts]
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  const moduleTotals = modules.map(module => {
    const rows = ledger.filter(row => row.module === module);
    const cash = rows.reduce((value, entry) => value + entry.cash, 0);
    const mpesa = rows.reduce((value, entry) => value + entry.mpesa, 0);
    const expense = rows.reduce((value, entry) => value + entry.expense, 0);
    return { module, cash, mpesa, expense };
  });
  const cash = moduleTotals.reduce((value, entry) => value + entry.cash, 0);
  const mpesa = moduleTotals.reduce((value, entry) => value + entry.mpesa, 0);
  const expenses = moduleTotals.reduce((value, entry) => value + entry.expense, 0);
  return <div className="space-y-5">
    <Panel title="Operating summary">
      <Form label="Apply dates" reset={false} onSave={async values => { setDates({ from: values.from, to: values.to }); }}>
        <Field label="From (optional)" name="from" type="date" defaultValue={dates.from} />
        <Field label="To (optional)" name="to" type="date" defaultValue={dates.to} />
      </Form>
      {finance.isFetching && <p className="mt-4 text-sm text-muted-foreground">Loading finance summary…</p>}
      {finance.error && <p className="mt-4 text-destructive" role="alert">{errorMessage(finance.error)}</p>}
      {finance.data && <div className="mt-5 space-y-4">
        <Totals values={[["Cash sales", cash], ["M-Pesa sales", mpesa], ["Expenses", expenses], ["Net receipts", cash + mpesa - expenses]]} />
        <DataTable headings={["Module", "Sales", "Expenses", "Net receipts"]} rows={moduleTotals.map(row => ({
          id: row.module, cells: [row.module, money(row.cash + row.mpesa), money(row.expense), money(row.cash + row.mpesa - row.expense)],
        }))} />
      </div>}
    </Panel>
    <Panel title="Record an operating expense">
      <Form trigger="Record expense" label="Save expense" success="Operating expense saved." onSave={async fields => {
        await write(`${path}/transactions`, { ...fields, kind: "expense" });
        await refresh();
      }}>
        <Choice label="Module" name="module" options={NamedOptions(modules)} />
        <Field label="Expense description" name="description" required maxLength={120} />
        <Field label="Amount (KES)" name="expense" type="number" required step="0.01" min="0.01" />
      </Form>
    </Panel>
    {finance.data && <Panel title="Sales and expenses"><TransactionTable rows={ledger} /></Panel>}
  </div>;
}
