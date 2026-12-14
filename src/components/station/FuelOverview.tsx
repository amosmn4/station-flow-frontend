import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ClipboardList, Clock3, Fuel as FuelIcon, Gauge, Tag } from "lucide-react";
import { DataTable, Empty, Field, Form, Panel, errorMessage } from "./StationControls";
import { AddPump, OpenShift, ShiftActions, StatusPill, useShiftHistory, type FuelProps } from "./FuelStaff";
import { dateTime, fuelTypes, litresText, money, pendingShift, pumpShift, read, shiftPumpIds, staffFor, today, variance, write, type FuelPrice, type Workspace } from "./operations";

const fuelDot: Record<string, string> = { Petrol: "bg-amber-500", Diesel: "bg-slate-700 dark:bg-slate-300", Kerosene: "bg-sky-600" };
const priceText = (cents: number) => (cents / 100).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });
const time = new Intl.DateTimeFormat("en-KE", { timeStyle: "short", timeZone: "Africa/Nairobi" });
const fuelTab = (base: string, tab: string) => `${base}/fuel?fuel=${encodeURIComponent(tab)}`;

function FuelDot({ type }: { type: string }) {
  return <span aria-hidden="true" className={`mr-2 inline-block h-2.5 w-2.5 shrink-0 rounded-sm ${fuelDot[type] ?? "bg-muted-foreground"}`} />;
}

function Pill({ tone = "idle", children }: { tone?: "on" | "warn" | "bad" | "idle"; children: ReactNode }) {
  const tones = { on: "bg-teal-600/10 text-teal-800 dark:text-teal-200", warn: "bg-amber-500/15 text-amber-900 dark:text-amber-200",
    bad: "bg-red-500/10 text-red-800 dark:text-red-200", idle: "bg-muted text-muted-foreground" };
  return <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

function Card({ title, icon, action, children }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <section className="rounded-lg border bg-card">
    <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold">{icon}{title}</h2>
      {action}
    </header>
    <div className="px-4 py-1">{children}</div>
  </section>;
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-b py-2.5 text-sm last:border-0">{children}</div>;
}

function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="text-sm font-medium text-teal-700 hover:underline dark:text-teal-300">{children}</Link>;
}

export function PriceForm({ workspace, path, refresh, trigger = "Update prices", variant = "outline" }: Pick<FuelProps, "workspace" | "path" | "refresh"> & {
  trigger?: string; variant?: "outline" | "default";
}) {
  const current = Object.fromEntries(workspace.prices.map(row => [row.fuelType, row]));
  return <Form trigger={trigger} label="Save prices" variant={variant} success="Fuel prices saved." onSave={async fields => {
    const prices = Object.fromEntries(fuelTypes.map(type => [type, fields[type] ?? ""]));
    const discounts = Object.fromEntries(fuelTypes.map(type => [type, fields[`discount:${type}`] ?? ""]));
    const result = await write<{ changed: number }>(`${path}/fuel-prices`, { prices, discounts, note: fields.note || undefined });
    await refresh();
    if (!result.changed) throw new Error("These prices are already in use. Change at least one price.");
  }}>
    {fuelTypes.map(type => <div key={type} className="contents">
      <Field label={`${type} price (KES per litre)`} name={type} type="number" min="0.01" step="0.01"
        defaultValue={current[type] ? String(current[type].price / 100) : ""} placeholder="Not set" />
      <Field label={`${type} discount (KES per litre)`} name={`discount:${type}`} type="number" min="0" step="0.01"
        defaultValue={current[type]?.discount ? String(current[type].discount / 100) : ""} placeholder="0.00" />
    </div>)}
    <div className="sm:col-span-2"><Field label="Note (optional)" name="note" maxLength={190} placeholder="EPRA review, 15th" /></div>
    <p className="sm:col-span-2 text-sm text-muted-foreground">The discount comes off every litre sold, so a shift's expected cash is litres times price less the discount. New shifts pick these up automatically. Shifts already open keep the values they started with.</p>
  </Form>;
}

function PriceRows({ prices }: { prices: FuelPrice[] }) {
  return <>{fuelTypes.map(type => {
    const row = prices.find(item => item.fuelType === type);
    return <Row key={type}>
      <div className="min-w-0"><div className="flex items-center"><FuelDot type={type} />{type}</div>
        <div className="text-xs text-muted-foreground">{row ? `Since ${day.format(new Date(row.effectiveFrom))} · ${row.setByName}` : "No price set yet"}</div></div>
      {row ? <div className="text-right"><div className="text-lg font-semibold tabular-nums">{priceText(row.price - row.discount)} <span className="text-xs font-medium text-muted-foreground">KES/L</span></div>
          {row.discount > 0 && <div className="text-xs tabular-nums text-muted-foreground">{priceText(row.price)} less {priceText(row.discount)}</div>}</div>
        : <Pill tone="warn">Needed for shifts</Pill>}
    </Row>;
  })}</>;
}

function TodayStrip({ workspace, closed }: { workspace: Workspace; closed: FuelProps["workspace"]["shifts"] }) {
  const open = workspace.shifts.filter(shift => !shift.reconciledAt);
  const pending = open.filter(pendingShift);
  const used = new Set(open.flatMap(shiftPumpIds));
  const sold = new Map<string, { millilitres: number; gross: number }>();
  const add = (type: string, millilitres: number, gross: number) => {
    const current = sold.get(type) ?? { millilitres: 0, gross: 0 };
    sold.set(type, { millilitres: current.millilitres + millilitres, gross: current.gross + gross });
  };
  for (const shift of closed) {
    if (shift.nozzles?.length) for (const line of shift.nozzles) add(line.fuelType, line.millilitres ?? 0, line.expected ?? 0);
    else add(shift.fuelType, shift.millilitres ?? 0, shift.expected ?? 0);
  }
  const net = closed.reduce((sum, shift) => sum + (shift.expected ?? 0) - (shift.discount ?? 0), 0);
  const gap = pending.reduce((sum, shift) => sum + variance(shift), 0);
  const cell = "border-b px-4 py-3 sm:border-r sm:[&:nth-child(3n)]:border-r-0";
  return <section aria-label="Today" className="overflow-hidden rounded-lg border bg-card">
    <dl className="grid sm:grid-cols-3">
      {fuelTypes.map(type => {
        const row = sold.get(type);
        return <div key={type} className={cell}>
          <dt className="flex items-center text-xs text-muted-foreground"><FuelDot type={type} />{type} sold today</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{litresText(row?.millilitres ?? 0)} L</dd>
          <dd className="text-xs text-muted-foreground">{row ? `Gross ${money(row.gross)}` : "Nothing closed yet"}</dd>
        </div>;
      })}
      <div className={`${cell} max-sm:border-b sm:border-b-0`}>
        <dt className="text-xs text-muted-foreground">Net sales today</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{money(net)}</dd>
        <dd className="text-xs text-muted-foreground">From {closed.length} closed shift{closed.length === 1 ? "" : "s"}, after discounts</dd>
      </div>
      <div className={`${cell} max-sm:border-b sm:border-b-0`}>
        <dt className="text-xs text-muted-foreground">Shifts open now</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{open.length - pending.length}</dd>
        <dd className="text-xs text-muted-foreground">{used.size} of {workspace.pumps.length} pumps in use</dd>
      </div>
      <div className={`${cell} border-b-0`}>
        <dt className="text-xs text-muted-foreground">Unresolved variance</dt>
        <dd className={`mt-1 text-xl font-semibold tabular-nums ${pending.length ? "text-destructive" : ""}`}>{pending.length ? money(gap) : "None"}</dd>
        <dd className="text-xs text-muted-foreground">{pending.length ? `${pending.length} shift${pending.length === 1 ? "" : "s"} · blocks new shifts` : "New shifts can open"}</dd>
      </div>
    </dl>
  </section>;
}

export function FuelOverview(props: FuelProps) {
  const { workspace, path, base, refresh } = props;
  const { pumps, shifts, prices, clocks } = workspace;
  const staff = staffFor(workspace.staff, "Fuel");
  const { rows } = useShiftHistory(path, shifts, today(), today());
  const closedToday = rows.filter(shift => shift.reconciledAt);
  const reports = useQuery({ queryKey: ["operations", path, "saved-reports", "Fuel"],
    queryFn: () => read<{ id: string; createdAt: string; criteria: Record<string, string> }[]>(`${path}/saved-reports?scope=Fuel`) });
  const readings = closedToday.flatMap(shift => (shift.nozzles ?? []).filter(line => line.meterClosing != null)
    .map(line => ({ line, shift }))).sort((a, b) => (b.shift.reconciledAt ?? "").localeCompare(a.shift.reconciledAt ?? "")).slice(0, 5);
  const icon = "h-4 w-4 text-muted-foreground";

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-end gap-2">
      <PriceForm workspace={workspace} path={path} refresh={refresh} />
      <OpenShift {...props} />
    </div>
    <TodayStrip workspace={workspace} closed={closedToday} />
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Fuel prices" icon={<Tag className={icon} aria-hidden="true" />}
        action={<PriceForm workspace={workspace} path={path} refresh={refresh} trigger="Change" />}>
        <PriceRows prices={prices} />
        <p className="py-2.5 text-xs text-muted-foreground">New shifts use these prices automatically.</p>
      </Card>
      <Card title="Pumps" icon={<FuelIcon className={icon} aria-hidden="true" />} action={<AddPump path={path} refresh={refresh} variant="outline" />}>
        {!pumps.length && <div className="py-3"><Empty>No pumps yet. Add the first pump to start recording shifts.</Empty></div>}
        {pumps.map(pump => {
          const shift = pumpShift(shifts, pump.id);
          return <Row key={pump.id}>
            <div className="min-w-0">
              <div className="flex items-center"><FuelDot type={pump.fuelType} /><span className="font-medium">{pump.name}</span>
                <span className="ml-1 text-muted-foreground">· {pump.fuelType}</span></div>
              <div className="mt-1 flex flex-wrap gap-1">{(pump.nozzles ?? []).map(nozzle => <span key={nozzle.id}
                className="rounded bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                {nozzle.name} {nozzle.lastMeter == null ? "no meter" : Number(nozzle.lastMeter).toLocaleString("en-KE", { minimumFractionDigits: 1 })}</span>)}</div>
            </div>
            {shift ? pendingShift(shift) ? <Pill tone="warn">Variance pending</Pill> : <Pill tone="on">On shift · {shift.staffName.split(" ")[0]}</Pill>
              : <Pill>Available</Pill>}
          </Row>;
        })}
      </Card>
      <Card title="Fuel staff" icon={<BadgeCheck className={icon} aria-hidden="true" />} action={<TextLink to={`${base}/staff`}>Manage</TextLink>}>
        {!staff.length && <div className="py-3"><Empty>Add Fuel staff under Staff to open shifts.</Empty></div>}
        {staff.map(person => {
          const shift = shifts.find(item => item.employeeId === person.id && !item.reconciledAt);
          const clocked = clocks.some(entry => entry.employeeId === person.id);
          const names = shift ? pumps.filter(pump => shiftPumpIds(shift).includes(pump.id)).map(pump => pump.name) : [];
          return <Row key={person.id}>
            <div className="min-w-0"><div className="font-medium">{person.name}</div>
              {names.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{names.map(name =>
                <span key={name} className="rounded border px-1.5 text-[11px] text-muted-foreground">{name}</span>)}</div>}</div>
            {shift ? pendingShift(shift) ? <Pill tone="bad">Variance {money(variance(shift))}</Pill> : <Pill tone="on">On shift</Pill>
              : clocked ? <Pill>Clocked in</Pill> : <Pill>Off duty</Pill>}
          </Row>;
        })}
      </Card>
    </div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title="Shifts today" actions={<TextLink to={fuelTab(base, "Shifts")}>All shifts</TextLink>}>
        <DataTable headings={["Staff", "Pumps", "Opened", "Status", "Litres", "Variance", "Action"]} empty="No shifts today. Open a shift to get started."
          rows={rows.map(shift => ({ id: shift.id, cells: [shift.staffName, shift.pumpName, time.format(new Date(shift.openedAt)), <StatusPill shift={shift} />,
            shift.millilitres == null ? "-" : litresText(shift.millilitres), shift.expected == null ? "-" : money(variance(shift)),
            <ShiftActions shift={shift} workspace={workspace} path={path} refresh={refresh} />] }))} />
      </Panel>
      <div className="grid content-start gap-4">
        <Card title="Recent reports" icon={<ClipboardList className={icon} aria-hidden="true" />} action={<TextLink to={fuelTab(base, "Reports")}>Reports</TextLink>}>
          {reports.error && <p role="alert" className="py-2 text-sm text-destructive">{errorMessage(reports.error)}</p>}
          {reports.data && !reports.data.length && <div className="py-3"><Empty>No saved fuel reports yet.</Empty></div>}
          {reports.data?.slice(0, 3).map(report => <Row key={report.id}>
            <div><div>{report.criteria.type === "shift" ? "Shift report" : report.criteria.type === "daily" ? "Daily fuel report" : "Fuel report"}</div>
              <div className="text-xs text-muted-foreground">{[report.criteria.from, report.criteria.to].filter(Boolean).join(" to ") || "All dates"} · {dateTime(report.createdAt)}</div></div>
            <TextLink to={fuelTab(base, "Reports")}>Open</TextLink>
          </Row>)}
        </Card>
        <Card title="Latest meter readings" icon={<Gauge className={icon} aria-hidden="true" />} action={<TextLink to={fuelTab(base, "Meter readings")}>Meter readings</TextLink>}>
          {!readings.length && <div className="py-3"><Empty>Closing meters appear here once a shift is closed today.</Empty></div>}
          {readings.map(({ line, shift }) => <Row key={line.id}>
            <div><div>{line.pumpName} · {line.nozzleName}</div>
              <div className="text-xs text-muted-foreground">Closed by {shift.staffName} at {time.format(new Date(shift.reconciledAt ?? shift.openedAt))}</div></div>
            <strong className="tabular-nums">{Number(line.meterClosing).toLocaleString("en-KE", { minimumFractionDigits: 1 })} L</strong>
          </Row>)}
        </Card>
      </div>
    </div>
  </div>;
}

export function FuelPrices({ workspace, path, refresh }: FuelProps) {
  const history = useQuery({ queryKey: ["operations", path, "fuel-prices"],
    queryFn: () => read<{ current: FuelPrice[]; history: FuelPrice[] }>(`${path}/fuel-prices`) });
  return <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
    <Card title="Current prices" icon={<Tag className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      action={<PriceForm workspace={workspace} path={path} refresh={refresh} variant="default" />}>
      <PriceRows prices={workspace.prices} />
      <p className="py-2.5 text-xs text-muted-foreground">Set prices once. Every new shift uses the price in force when it opens, so there is nothing to enter each day.</p>
    </Card>
    <Panel title="Price history">
      {history.isLoading && <Empty>Loading price history…</Empty>}
      {history.error && <p role="alert" className="text-sm text-destructive">{errorMessage(history.error)}</p>}
      {history.data && <DataTable headings={["Effective from", "Fuel", "Price per litre", "Discount per litre", "Set by", "Note"]} empty="No prices have been set yet."
        rows={history.data.history.map(row => ({ id: row.id, cells: [dateTime(row.effectiveFrom), row.fuelType, money(row.price), row.discount ? money(row.discount) : "-", row.setByName, row.note || "-"] }))} />}
    </Panel>
    <p className="flex items-center gap-2 text-xs text-muted-foreground lg:col-span-2"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
      Times are Kenya time. Price changes are recorded in the audit log.</p>
  </div>;
}
