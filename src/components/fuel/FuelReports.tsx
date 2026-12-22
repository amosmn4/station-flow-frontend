import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccess } from "@/components/access/access";
import { useSearchParams } from "react-router-dom";
import { Label } from "@/components/ui/label";
import { errorMessage, selectClass } from "@/components/station/StationControls";
import { dayLabel, fuelOrder, fuelWrite, kes, kesLabel, litres, monthLabel, useFuel, type ShiftSummary, type Settlement } from "./fuelData";
import { Box, Figures, FuelDot, Icon, Loading, Pill, SumTable, columnsOf, periodLine, sumOf, toExport, type Column, type Measures } from "./FuelUi";
import { Export } from "@/components/station/StationReports";
import type { ExportColumn, ExportSection } from "@/lib/exportCsv";
import { usePeriod } from "./Period";
import type { FuelPageProps } from "./OpenShiftPage";

type Month = {
  month: string; shifts: number; litres: number; amount: number; variance: number; charged: number; cash: number; mpesa: number; bank: number;
  invoiced: number; collected: number; purchased: number; purchasedLitres: number; fuel: Record<string, { litres: number; amount: number; variance: number }>;
};
type Report = {
  shifts: ShiftSummary[]; months: Month[]; recoveries: { employeeId: string; amount: number }[];
  fleet: { id: string; reference: string; day: string; client: string; vehicle: string; fuelType: string; litres: number; total: number; gross: number }[];
  purchases: { id: string; day: string; reference: string; supplier: string; tank: string; fuelType: string; received: number; value: number; transportCost: number; paidAt: string | null }[];
};
type Balance = {
  asAt: string; fuelStock: { fuelType: string; litres: number; costPerLitre: number; value: number }[]; debtors: number; staffOwed: number;
  collections: { cash: number; mpesa: number; bank: number }; supplierPayable: number; transportPayable: number; paidToSuppliers: number; fixedAssets: number;
};


function group<T, K extends string>(rows: T[], key: (row: T) => K) {
  const map = new Map<K, T[]>();
  for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
  return [...map.entries()];
}

export function FuelReports({ path }: FuelPageProps) {
  const { from, to, label } = usePeriod();
  const report = useFuel<Report>(path, "/reports", from, to);
  if (report.isLoading) return <Loading what="reports" />;
  if (report.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(report.error)}</p>;
  const data = report.data!;
  const shifts = data.shifts;
  const file = (name: string) => `${name}-${from}-${to}`;
  const title = (name: string) => `${name}, ${label}`;
  const period = periodLine(from, to);
  function table<T>(spec: Table<T>) {
    const name = spec.exportName ?? file(spec.file ?? spec.label);
    const render = () => <Box title={spec.exportName ? spec.heading : title(spec.heading)} icon={spec.icon} note={spec.boxNote} flush>
      {spec.before}
      <SumTable rows={spec.rows} rowKey={spec.key} empty={spec.empty} exportName={name} exportTitle={spec.exportName ? spec.name : title(spec.name)} exportPeriod={spec.period ?? period} columns={spec.columns} />
    </Box>;
    const section = (): ExportSection => ({ title: spec.name, rows: spec.rows, columns: toExport(columnsOf(spec.columns)) as ExportColumn<unknown>[] });
    return { label: spec.label, note: spec.note, render, section };
  }

  const days = group(shifts, row => row.day).map(([day, list]) => ({ day, shifts: list.length, ...Object.fromEntries((["litres", "amount", "cash", "mpesa", "bank", "invoices", "discount", "expenses", "charged"] as const)
    .map(key => [key, sumOf<ShiftSummary>(row => row[key])(list)])) as Record<"litres" | "amount" | "cash" | "mpesa" | "bank" | "invoices" | "discount" | "expenses" | "charged", number> }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const fuels = fuelOrder.map(type => {
    const list = shifts.map(row => row.fuel[type]).filter(Boolean);
    return { type, litres: sumOf<NonNullable<typeof list[number]>>(row => row.litres)(list), amount: sumOf<NonNullable<typeof list[number]>>(row => row.amount)(list),
      returns: sumOf<NonNullable<typeof list[number]>>(row => row.returns)(list), tankSold: sumOf<NonNullable<typeof list[number]>>(row => row.tankSold)(list),
      variance: sumOf<NonNullable<typeof list[number]>>(row => row.variance)(list) };
  }).filter(row => row.litres || row.tankSold);
  const people = group(shifts.flatMap(row => row.staff), row => row.employeeId).map(([employeeId, list]) => {
    const pick = (key: keyof Settlement) => sumOf<Settlement>(row => Number(row[key]) || 0)(list);
    const recovered = sumOf<{ amount: number }>(row => row.amount)(data.recoveries.filter(row => row.employeeId === employeeId));
    return { employeeId, name: list[0].staffName, shifts: list.length, short: list.filter(row => row.charged > 0).length, expected: pick("expected"), cash: pick("cash"),
      mpesa: pick("mpesa"), bank: pick("bank"), discount: pick("discount"), invoices: pick("invoices"), returns: pick("returns"), internalUse: pick("internalUse"), expenses: pick("expenses"), charged: pick("charged"), recovered };
  }).sort((a, b) => b.charged - a.charged);
  type Person = typeof people[number];
  const stock = shifts.flatMap(shift => Object.entries(shift.fuel).filter(([, row]) => row.hasTank).map(([type, row]) => ({ id: `${shift.id}-${type}`, shift, type, ...row })));
  type StockRow = typeof stock[number];

  const reports = [
    table({ label: "Sales by day", note: "Litres, sales and money each day", heading: "Sales by day", icon: "calendar_month", name: "Daily fuel sales", file: "daily-sales", rows: days, key: row => row.day, columns: c => [
      { label: "Date", value: row => dayLabel(row.day) }, { label: "Shifts", numeric: true, value: row => row.shifts, total: l => sumOf<typeof days[number]>(row => row.shifts)(l) },
      c.sum("Litres", row => row.litres), c.sum("Sales KES", row => row.amount), c.sum("Cash", row => row.cash), c.sum("M-Pesa", row => row.mpesa),
      c.sum("Bank", row => row.bank), c.sum("Invoices", row => row.invoices), c.sum("Discounts", row => row.discount, true), c.sum("Expenses", row => row.expenses, true), c.sum("Charged", row => row.charged),
    ] }),
    table({ label: "By fuel", note: "Each fuel and its stock difference", heading: "Sales by fuel type", icon: "local_gas_station", name: "Sales by fuel type", file: "fuel-type-sales", rows: fuels, key: row => row.type, columns: c => [
      { label: "Fuel", value: row => row.type, show: row => <span><FuelDot type={row.type} />{row.type}</span> },
      c.sum("Litres sold", row => row.litres), c.sum("Sales KES", row => row.amount), c.sum("Returned L", row => row.returns),
      c.sum("Left tanks L", row => row.tankSold), c.sum("Stock difference L", row => row.variance),
    ] }),
    table({ label: "Per attendant", note: "What each attendant handed in", heading: "Settlement per attendant", icon: "badge", name: "Settlement per attendant", file: "attendant-settlement", rows: people, key: row => row.employeeId, columns: c => [
      { label: "Attendant", value: row => row.name }, { label: "Shifts", numeric: true, value: row => row.shifts, total: l => sumOf<Person>(row => row.shifts)(l) },
      c.sum("Expected", row => row.expected), c.sum("Cash", row => row.cash), c.sum("M-Pesa", row => row.mpesa), c.sum("Bank", row => row.bank),
      c.sum("Discounts", row => row.discount, true), c.sum("Returns", row => row.returns, true), c.sum("Internal", row => row.internalUse, true), c.sum("Expenses", row => row.expenses, true), c.sum("Invoices", row => row.invoices), c.sum("Charged", row => row.charged),
    ] }),
    table({ label: "Deficit per staff", note: "Shortages charged and paid back", heading: "Shortages charged to staff", icon: "person_alert", name: "Deficit per staff", file: "staff-deficit",
      boxNote: "Money each attendant was short by and had charged to them, and what they paid back in the period.", empty: "No shortages in this period.",
      rows: people.filter(row => row.charged || row.recovered), key: row => row.employeeId, columns: c => [
        { label: "Attendant", value: row => row.name },
        { label: "Shifts worked", numeric: true, value: row => row.shifts },
        { label: "Shifts short", numeric: true, value: row => row.short, total: l => sumOf<Person>(row => row.short)(l) },
        c.sum("Charged KES", row => row.charged), c.sum("Recovered KES", row => row.recovered), c.sum("Net KES", row => row.charged - row.recovered),
        { label: "Of takings", numeric: true, value: row => row.expected ? (row.charged / row.expected * 100).toFixed(2) + "%" : "" },
      ] }),
    table({ label: "Stock variance", note: "Tank against pump, per shift", heading: "Tank against pump", icon: "water_drop", name: "Stock variance", file: "stock-variance",
      boxNote: "Positive is a loss: more left the tanks than the pumps sold. Up to 0.5% is normal.", empty: "No tank dips in this period.", rows: stock, key: row => row.id, columns: c => [
        { label: "Shift", value: row => `#${row.shift.number} ${dayLabel(row.shift.day)}` }, { label: "Fuel", value: row => row.type },
        c.sum("Left tanks L", row => row.tankSold), c.sum("Pumps sold L", row => row.litres), c.sum("Returned L", row => row.returns), c.sum("Difference L", row => row.variance),
        { label: "Result", value: row => row.litres ? (row.variance / (row.litres - row.returns || 1) * 100).toFixed(2) + "%" : "",
          show: (row: StockRow) => { const share = row.litres - row.returns ? Math.abs(row.variance) / (row.litres - row.returns) * 100 : 0;
            return row.variance === 0 ? <Pill tone="ok">Exact</Pill> : <Pill tone={share > 0.5 ? "bad" : "warn"}>{row.variance > 0 ? "Loss" : "Gain"} {share.toFixed(2)}%</Pill>; } },
      ] }),
    table({ label: "Fleet sales", note: "Fuel sold on invoice", heading: "Fuel sold on invoice", icon: "local_shipping", name: "Fleet sales", file: "fleet-sales", empty: "No fleet invoices in this period.", rows: data.fleet, key: row => row.id, columns: c => [
      { label: "Date", value: row => dayLabel(row.day) }, { label: "Invoice", value: row => row.reference }, { label: "Client", value: row => row.client },
      { label: "Vehicle", value: row => row.vehicle }, { label: "Fuel", value: row => row.fuelType }, c.sum("Litres", row => row.litres),
      c.sum("Gross KES", row => row.gross), c.sum("Total KES", row => row.total),
    ] }),
    table({ label: "Purchases", note: "Deliveries from suppliers", heading: "Fuel purchases", icon: "inventory", name: "Fuel purchases", file: "purchases", empty: "No deliveries in this period.", rows: data.purchases, key: row => row.id, columns: c => [
      { label: "Date", value: row => dayLabel(row.day) }, { label: "Reference", value: row => row.reference }, { label: "Supplier", value: row => row.supplier },
      { label: "Tank", value: row => row.tank }, c.sum("Received L", row => row.received), c.sum("Cost KES", row => row.value), c.sum("Transport KES", row => row.transportCost),
      { label: "Paid", value: row => row.paidAt ? "Paid" : "Unpaid" },
    ] }),
    table({ label: "12 months", note: "Monthly totals for the year", heading: `Monthly summary, 12 months to ${monthLabel(to.slice(0, 7))}`, icon: "bar_chart", name: "Fuel monthly summary, last 12 months",
      exportName: `fuel-monthly-${to.slice(0, 7)}`, period: `Period: 12 months to ${monthLabel(to.slice(0, 7))}`, before: <MonthBars months={data.months} />,
      rows: [...data.months].reverse(), key: row => row.month, columns: c => [
        { label: "Month", value: row => monthLabel(row.month) }, { label: "Shifts", numeric: true, value: row => row.shifts, total: l => sumOf<Month>(row => row.shifts)(l) },
        c.sum("Litres", row => row.litres), c.sum("Sales KES", row => row.amount), c.sum("Cash", row => row.cash), c.sum("M-Pesa", row => row.mpesa), c.sum("Bank", row => row.bank),
        c.sum("Invoiced", row => row.invoiced), c.sum("Collected", row => row.collected, true), c.sum("Purchases", row => row.purchased), c.sum("Charged", row => row.charged, true),
        c.sum("Stock diff L", row => row.variance, true),
      ] }),
  ];
  const everything = () => reports.filter(report => report.label !== "12 months").map(report => report.section());

  return <div className="space-y-5">
    <Figures items={[
      { label: "Sales", value: kesLabel(sumOf<ShiftSummary>(row => row.amount)(shifts)), note: [`${shifts.filter(row => !row.imported).length} shifts`, shifts.some(row => row.imported) ? `${shifts.filter(row => row.imported).length} imported days` : ""].filter(Boolean).join(", ") },
      { label: "Litres sold", value: litres(sumOf<ShiftSummary>(row => row.litres)(shifts)) },
      { label: "Fleet on credit", value: kesLabel(sumOf<Report["fleet"][number]>(row => row.total)(data.fleet)) },
      { label: "Charged to staff", value: kesLabel(sumOf<Person>(row => row.charged)(people)), bad: people.some(row => row.charged > 0) },
    ]} />
    <ReportList tabs={reports} download={<div className="rounded-lg border p-3">
      <p className="text-sm font-medium">All reports</p>
      <p className="mb-2 text-xs text-muted-foreground">Every report for {label} in one file.</p>
      <Export name={file("fuel-reports")} title="Fuel reports" subtitle={periodLine(from, to)} rows={[]} columns={[]} sections={everything} label="Download all" />
    </div>} />
  </div>;
}

type Table<T> = { label: string; note: string; heading: string; icon: string; name: string; rows: T[]; key: (row: T) => string; columns: (measure: Measures<T>) => Column<T>[];
  file?: string; exportName?: string; period?: string; boxNote?: string; empty?: string; before?: ReactNode };

function ReportList({ tabs, download }: { tabs: { label: string; note: string; render: () => ReactNode }[]; download: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const active = Math.max(0, tabs.findIndex(tab => tab.label === params.get("report")));
  const choose = (index: number) => { const next = new URLSearchParams(params); next.set("report", tabs[index].label); setParams(next, { replace: true }); };
  return <div className="grid gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
    <nav aria-label="Reports" className="hidden lg:block"><ul className="sticky top-[4.5rem] space-y-0.5">
      {tabs.map((tab, index) => <li key={tab.label}><button type="button" aria-current={index === active ? "page" : undefined} onClick={() => choose(index)}
        className={`w-full rounded-md px-3 py-2 text-left ${index === active ? "bg-muted text-foreground" : "hover:bg-muted"}`}>
        <span className={`block text-sm ${index === active ? "font-semibold text-primary" : "font-medium"}`}>{tab.label}</span>
        <span className="block text-xs text-muted-foreground">{tab.note}</span></button></li>)}
      <li className="pt-3">{download}</li>
    </ul></nav>
    <div className="space-y-3 lg:hidden"><Label htmlFor="report-pick" className="sr-only">Report</Label>
      <select id="report-pick" className={selectClass} value={active} onChange={event => choose(Number(event.target.value))}>
        {tabs.map((tab, index) => <option key={tab.label} value={index}>{tab.label}</option>)}</select>{download}</div>
    <div className="min-w-0">{tabs[active].render()}</div>
  </div>;
}

function MonthBars({ months }: { months: Month[] }) {
  const top = Math.max(1, ...months.map(row => row.amount));
  return <div className="border-b px-4 pb-3 pt-4">
    <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Sales by month">
      {months.map(row => <div key={row.month} className="group relative flex h-full flex-1 flex-col justify-end">
        <div className="rounded-t-sm bg-primary/80 group-hover:bg-primary" style={{ height: `${row.amount / top * 100}%`, minHeight: row.amount ? 2 : 0 }} />
        <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded border bg-popover px-1.5 py-0.5 text-xs shadow group-hover:block">KES {kes(row.amount)}</span>
      </div>)}
    </div>
    <div className="mt-1 flex gap-1.5">{months.map(row => <span key={row.month} className="flex-1 text-center text-[11px] text-muted-foreground">{monthLabel(row.month).slice(0, 3)}</span>)}</div>
  </div>;
}

export function BalanceSheet({ path, refresh }: FuelPageProps) {
  const { asAt, label } = usePeriod();
  const { can } = useAccess();
  const [editing, setEditing] = useState(false);
  const [fixed, setFixed] = useState("");
  const balance = useFuel<Balance>(path, "/balance", asAt, asAt);
  if (balance.isLoading) return <Loading what="the balance sheet" />;
  if (balance.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(balance.error)}</p>;
  const data = { ...balance.data!, fixedAssets: balance.data!.fixedAssets ?? 0 };
  const stockValue = sumOf<Balance["fuelStock"][number]>(row => row.value)(data.fuelStock);
  const cash = data.collections.cash + data.collections.mpesa + data.collections.bank;
  const current = stockValue + data.debtors + Math.max(data.staffOwed, 0) + cash;
  const assets = current + data.fixedAssets;
  const liabilities = data.supplierPayable + data.transportPayable;
  async function saveFixed() {
    try {
      await fuelWrite(path, "/settings", { fixedAssets: fixed });
      await refresh();
      setEditing(false);
      toast.success("Fixed assets value saved.");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  const Line = ({ name, value, note, total, grand }: { name: ReactNode; value: number; note?: string; total?: boolean; grand?: boolean }) =>
    <div className={`flex items-baseline justify-between gap-4 px-4 py-2 ${total ? "border-t font-semibold" : ""} ${grand ? "border-t-2 border-foreground/70 bg-muted/40 py-3 text-base font-bold" : ""}`}>
      <span>{name}{note && <span className="block text-xs font-normal text-muted-foreground">{note}</span>}</span><span className="tabular-nums">{kes(value)}</span></div>;
  const Heading = ({ children, first }: { children: ReactNode; first?: boolean }) =>
    <div className={`flex justify-between bg-muted/40 px-4 py-1.5 text-xs font-semibold text-muted-foreground ${first ? "" : "mt-3 border-t"}`}><span>{children}</span>{first && <span>KES</span>}</div>;
  const statement: { line: string; amount: number | "" }[] = [
    { line: "Current assets", amount: "" },
    ...data.fuelStock.map(row => ({ line: `Fuel stock, ${row.fuelType} (${litres(row.litres)} L at ${kes(row.costPerLitre)})`, amount: row.value })),
    { line: "Fleet clients owe", amount: data.debtors }, { line: "Staff shortages to recover", amount: Math.max(data.staffOwed, 0) },
    { line: "Cash collected this month", amount: data.collections.cash }, { line: "M-Pesa collected this month", amount: data.collections.mpesa },
    { line: "Bank and card collected this month", amount: data.collections.bank }, { line: "Total current assets", amount: current },
    { line: "Pumps, tanks and forecourt", amount: data.fixedAssets }, { line: "Total assets", amount: assets },
    { line: "Liabilities", amount: "" }, { line: "Fuel suppliers, unpaid deliveries", amount: data.supplierPayable },
    { line: "Transporters, unpaid", amount: data.transportPayable }, { line: "Total liabilities", amount: liabilities },
    { line: "Owner's equity, assets less liabilities", amount: assets - liabilities }, { line: "Liabilities and equity", amount: assets },
  ];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">As at {dayLabel(data.asAt)}, the end of {label}. Built from shifts, deliveries and payments recorded here.</p>
      <Export name={`balance-sheet-${data.asAt}`} title="Balance sheet" subtitle={`As at ${dayLabel(data.asAt)}, end of ${label}`} rows={statement}
        columns={[{ label: "Item", value: row => row.line }, { label: "KES", value: row => row.amount === "" ? "" : row.amount / 100 }]} />
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <Box title="What the station has" icon="account_balance" flush>
        <div className="pb-1 text-sm">
          <Heading first>Current assets</Heading>
          {data.fuelStock.map(row => <Line key={row.fuelType} name={`Fuel stock, ${row.fuelType}`} value={row.value} note={`${litres(row.litres)} L at KES ${kes(row.costPerLitre)} last cost`} />)}
          <Line name="Fleet clients owe" value={data.debtors} />
          <Line name="Staff shortages to recover" value={Math.max(data.staffOwed, 0)} />
          <Line name="Cash" value={data.collections.cash} note="Collected this month" />
          <Line name="M-Pesa" value={data.collections.mpesa} note="Collected this month" />
          <Line name="Bank and card" value={data.collections.bank} note="Collected this month" />
          <Line name="Total current assets" value={current} total />
          <Heading>Fixed assets</Heading>
          {editing ? <div className="flex flex-wrap items-center gap-2 px-4 py-2">
            <span className="flex-1">Pumps, tanks and forecourt</span>
            <Input aria-label="Fixed assets value, KES" inputMode="decimal" className="h-9 w-40 text-right" value={fixed} autoFocus
              onChange={event => setFixed(event.target.value.replace(/[^\d.]/g, ""))} onKeyDown={event => event.key === "Enter" && saveFixed()} />
            <Button size="sm" onClick={saveFixed}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div> : <Line value={data.fixedAssets} name={<span className="inline-flex items-center gap-2">Pumps, tanks and forecourt
            {can("setup", "edit") && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setFixed((data.fixedAssets / 100).toFixed(2)); setEditing(true); }}>
              <Icon name="edit" size={16} />{data.fixedAssets ? "Change" : "Enter value"}</Button>}</span>} />}
          <Line name="Total assets" value={assets} grand />
        </div>
      </Box>
      <Box title="What the station owes" icon="request_quote" flush>
        <div className="pb-1 text-sm">
          <Heading first>Liabilities</Heading>
          <Line name="Fuel suppliers, unpaid deliveries" value={data.supplierPayable} />
          <Line name="Transporters, unpaid" value={data.transportPayable} />
          <Line name="Total liabilities" value={liabilities} total />
          <Heading>Owner&apos;s equity</Heading>
          <Line name="Assets less liabilities" value={assets - liabilities} />
          <Line name="Liabilities and equity" value={assets} grand />
        </div>
        <p className="border-t px-4 py-3 text-xs text-muted-foreground">Paid to suppliers this month: KES {kes(data.paidToSuppliers)}</p>
      </Box>
    </div>
    <p className="text-xs text-muted-foreground">Fuel stock is valued at the last purchase cost per litre. Cash, M-Pesa and bank show what was collected this month.</p>
  </div>;
}
