import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Export, shiftColumns } from "./StationReports";
import { Button } from "@/components/ui/button";
import { RecordActions } from "./RecordActions";
import { CsvImport, InvoiceForm } from "./BusinessLedger";
import { toast } from "sonner";
import { Choice, DataTable, Empty, Field, FilterBar, Form, NamedOptions, Pager, Panel, TableRows, Totals, VarianceCell, errorMessage } from "./StationControls";
import { dateTime, money, pendingShift, read, shiftStatus, staffFor, staffModules, today, variance, write, type Clock, type Shift, type Staff as StaffMember, type Workspace } from "./operations";

type Props = { workspace: Workspace; path: string; base: string; station?: string; refresh: () => Promise<unknown> };

function CloseShift({ shift, path, refresh }: { shift: Shift; path: string; refresh: Props["refresh"] }) {
  const [mode, setMode] = useState(shift.millilitres != null && shift.meterOpening == null ? "volume" : "meters");
  const [opening, setOpening] = useState(shift.meterOpening ?? "");
  const [closing, setClosing] = useState(shift.meterClosing ?? "");
  const [litres, setLitres] = useState(shift.millilitres == null ? "" : String(shift.millilitres / 1000));
  const [cash, setCash] = useState(String((shift.cash ?? 0) / 100));
  const [mpesa, setMpesa] = useState(String((shift.mpesa ?? 0) / 100));
  const [card, setCard] = useState(String((shift.card ?? 0) / 100));
  const credit = (shift.invoices ?? []).reduce((sum, row) => sum + row.total, 0);
  const invoiceDiscount = (shift.invoices ?? []).reduce((sum, row) => sum + row.discount, 0);
  const [discount, setDiscount] = useState(String(Math.max(0, (shift.discount ?? 0) - invoiceDiscount) / 100));
  const volume = mode === "meters" ? Math.max(0, Number(closing) - Number(opening)) : Number(litres);
  const expected = Math.round(Math.round(volume * 1000) * shift.price / 1000);
  const net = expected - Math.round(Number(discount) * 100) - invoiceDiscount;
  const tendered = [cash, mpesa, card].reduce((total, value) => total + Math.round(Number(value) * 100), credit);
  const pending = pendingShift(shift);

  return <Form trigger={pending ? "Resolve variance" : "Reconcile shift"} label={pending ? "Save correction" : "Reconcile and close"}
    onSave={async fields => {
      const closed = await write<Shift>(`${path}/shifts/${shift.id}/close`, fields);
      await refresh();
      if (closed.reconciledAt) toast.success("Shift reconciled. Pump released.");
      else toast.warning("Variance saved. The shift remains open until the amounts match.");
    }}>
    <p className="sm:col-span-2 text-sm text-muted-foreground">{shift.pumpName} · {shift.staffName} · Opened {dateTime(shift.openedAt)}{shift.plannedEnd && " · Planned end " + dateTime(shift.plannedEnd)}</p>
    <Choice label="Reading entry" value={mode} onChange={setMode}
      options={[{ id: "meters", name: "Opening and closing meters" }, { id: "volume", name: "Litres from pump system" }]} />
    <Field label="Business date" name="day" type="date" defaultValue={shift.saleDay || today()} required />
    {mode === "meters" ? <>
      <Field label="Opening meter (L)" name="opening" type="number" step="0.001" min="0" required value={opening} onChange={e => setOpening(e.target.value)} />
      <Field label="Closing meter (L)" name="closing" type="number" step="0.001" min={opening || "0"} required value={closing} onChange={e => setClosing(e.target.value)} />
    </> : <Field label="Litres from pump system" name="litres" type="number" step="0.001" min="0" required value={litres} onChange={e => setLitres(e.target.value)} />}
    <Field label="Cash received (KES)" name="cash" type="number" step="0.01" min="0" required value={cash} onChange={e => setCash(e.target.value)} />
    <Field label="M-Pesa received (KES)" name="mpesa" type="number" step="0.01" min="0" required value={mpesa} onChange={e => setMpesa(e.target.value)} />
    <Field label="Card received (KES)" name="card" type="number" step="0.01" min="0" required value={card} onChange={e => setCard(e.target.value)} />
    <Field label="Other discounts (KES)" name="discount" type="number" step="0.01" min="0" value={discount} onChange={e => setDiscount(e.target.value)} />
    <Field label={pending ? "Reason for correction" : "Note (optional)"} name="note" required={pending} maxLength={300} />
    <div className="sm:col-span-2 space-y-2">
      <p className="text-sm text-muted-foreground">Gross {money(expected)} · Linked invoices {money(credit)} · Invoice discounts {money(invoiceDiscount)}</p>
      <Totals values={[["Net expected", net], ["Accounted for", tendered], ["Variance", tendered - net]]} />
    </div>
  </Form>;
}

export function Fuel({ workspace, path, base, station, refresh }: Props) {
  const [employeeId, setEmployeeId] = useState("");
  const { pumps, shifts } = workspace;
  const staff = staffFor(workspace.staff, "Fuel");
  const assignment = staff.find(person => person.id === employeeId)?.pumpIds ?? [];
  const occupied = new Set(shifts.filter(shift => !shift.endedAt).map(shift => shift.pumpId));
  const availablePumps = pumps.filter(pump => !occupied.has(pump.id) && (!assignment.length || assignment.includes(pump.id)));
  const pending = shifts.filter(pendingShift);
  const [filter, setFilter] = useState<Record<string, string>>({});
  const ordered = [...shifts].sort((a, b) => Number(pendingShift(b)) - Number(pendingShift(a))).filter(shift =>
    (!filter.pumpId || shift.pumpId === filter.pumpId) && (!filter.fuelType || shift.fuelType === filter.fuelType) &&
    (!filter.employeeId || shift.employeeId === filter.employeeId) && (!filter.status || shiftStatus(shift) === filter.status));
  const canOpen = pumps.some(pump => !occupied.has(pump.id)) && !!staff.length && !pending.length;
  return <div className="space-y-5">
    {pending.length > 0 && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm" role="status">
      New fuel shifts are blocked. Resolve the variance for {pending.map(shift => <a key={shift.id} className="mr-2 underline" href={"#shift-" + shift.id}>{shift.pumpName}</a>)}
    </p>}
    <Panel title="Current shifts" actions={<>
      <CsvImport kind="closeouts" path={path} refresh={refresh} />
        <Form label="Open shift" disabled={!canOpen} success="Shift opened and staff clocked in." onSave={async fields => {
          await write(`${path}/shifts`, { ...fields,
            plannedEnd: fields.plannedEnd ? `${fields.plannedEnd}:00+03:00` : undefined });
          setEmployeeId("");
          await refresh();
        }}>
          {station && <p className="sm:col-span-2 text-sm text-muted-foreground">Station: {station}</p>}
          <Choice label="Staff member" name="employeeId" placeholder="Select staff member" options={staff}
            value={employeeId} onChange={setEmployeeId} />
          <Choice key={employeeId} label="Pump" name="pumpId" placeholder="Select pump"
            options={availablePumps.map(pump => ({ ...pump, name: `${pump.name} · ${pump.fuelType}` }))} />
          {!!employeeId && !availablePumps.length && <p className="sm:col-span-2 text-sm text-muted-foreground">No eligible pumps are available for this staff member.</p>}
          <Field label="Fuel price (KES per litre)" name="price" type="number" min="0.01" step="0.01" required />
          <Field label="Planned end (Kenya time, optional)" name="plannedEnd" type="datetime-local" />
        </Form>
    </>}>
      {(!pumps.length || !staff.length) && <p className="mb-3 text-sm text-muted-foreground">
        <Link className="underline" to={`${base}/fuel?fuel=Pumps`}>Add a pump</Link> and
        {" "}<Link className="underline" to={`${base}/staff`}>add a Fuel staff member</Link> to open a shift.
      </p>}
      {pumps.length > 0 && pumps.every(pump => occupied.has(pump.id)) && <p className="mb-3 text-sm text-muted-foreground">All pumps have an active shift.</p>}
      {shifts.length > 0 && <FilterBar values={filter} onChange={setFilter} specs={[
        { key: "pumpId", label: "Pump", all: "All pumps", options: pumps.map(pump => ({ id: pump.id, name: pump.name })) },
        { key: "fuelType", label: "Fuel type", all: "All fuel types", options: NamedOptions(["Diesel", "Petrol", "Kerosene"]) },
        { key: "employeeId", label: "Staff", all: "All staff", options: staff },
        { key: "status", label: "Status", all: "All statuses", options: NamedOptions(["Open", "Variance pending"]) },
      ]} />}
      <DataTable headings={["Pump", "Staff", "Status", "Variance", "Action"]}
        empty={shifts.length ? "No shifts match these filters." : "No open shifts or pending variances."} rows={ordered.map(shift => ({
          id: shift.id, cells: [shift.pumpName + " · " + shift.fuelType, shift.staffName, shiftStatus(shift), pendingShift(shift) ? <VarianceCell value={variance(shift)} /> : "—",
            <div id={"shift-" + shift.id} className="flex flex-wrap gap-1">
              <CloseShift key={shift.submittedAt ?? shift.id} shift={shift} path={path} refresh={refresh} />
              <InvoiceForm path={path} workspace={workspace} refresh={refresh} shift={shift} />
              {!pendingShift(shift) && <RecordActions path={path} kind="shift" id={shift.id} title={shift.pumpName + " · " + shift.staffName} refresh={refresh} />}
              <Button size="sm" variant="ghost" onClick={async () => {
                try { await navigator.clipboard.writeText(shift.id); toast.success("Shift ID copied."); }
                catch { toast.info(`Shift ID: ${shift.id}`); }
              }}>Copy ID</Button>
            </div>],
        }))} />
    </Panel>
  </div>;
}

export function FuelSales({ workspace, path }: Props) {
  const [filters, setFilters] = useState({ from: today(), to: today(), pumpId: "", fuelType: "" });
  const [shiftId, setShiftId] = useState("");
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const sales = useQuery({ queryKey: ["operations", path, "fuel-sales", filters],
    queryFn: () => read<Shift[]>(`${path}/fuel-sales?${query}`) });
  const all = sales.data ?? [];
  const rows = shiftId ? all.filter(shift => shift.id === shiftId) : all;
  const closed = rows.filter(shift => shift.expected != null);
  const sum = (pick: (shift: Shift) => number | null | undefined) => closed.reduce((total, shift) => total + (pick(shift) ?? 0), 0);
  const gross = sum(shift => shift.expected);
  const discount = sum(shift => shift.discount);
  const litres = sum(shift => shift.millilitres) / 1000;
  const tendered = sum(shift => shift.cash) + sum(shift => shift.mpesa) + sum(shift => shift.card) + sum(shift => shift.credit);
  const update = (key: keyof typeof filters) => (value: string) => { setFilters({ ...filters, [key]: value }); setShiftId(""); };

  return <Panel title="Fuel sales" actions={<Export name={`fuel-sales-${filters.from || "all"}-${filters.to || "all"}`} columns={shiftColumns} rows={rows} />}>
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40"><Field label="From" type="date" value={filters.from} max={filters.to || undefined} onChange={event => update("from")(event.target.value)} /></div>
        <div className="w-40"><Field label="To" type="date" value={filters.to} min={filters.from || undefined} onChange={event => update("to")(event.target.value)} /></div>
        <div className="w-auto min-w-[9rem] max-w-[14rem]"><Choice label="Pump" optional value={filters.pumpId} onChange={update("pumpId")}
          options={[{ id: "", name: "All pumps" }, ...workspace.pumps.map(pump => ({ id: pump.id, name: `${pump.name} · ${pump.fuelType}` }))]} /></div>
        <div className="w-auto min-w-[9rem]"><Choice label="Fuel type" optional value={filters.fuelType} onChange={update("fuelType")}
          options={[{ id: "", name: "All fuel types" }, ...NamedOptions(["Diesel", "Petrol", "Kerosene"])]} /></div>
        <div className="w-auto min-w-[9rem] max-w-[20rem]"><Choice label="Shift" optional value={shiftId} onChange={setShiftId}
          options={[{ id: "", name: "All shifts" }, ...all.map(shift => ({ id: shift.id, name: `${shift.pumpName} · ${shift.staffName} · ${dateTime(shift.openedAt)}` }))]} /></div>
      </div>
      {sales.isFetching && <Empty>Loading fuel sales…</Empty>}
      {sales.error && <p role="alert" className="text-sm text-destructive">{errorMessage(sales.error)}</p>}
      {sales.data && <>
        <p className="text-sm text-muted-foreground">{rows.length} shift{rows.length === 1 ? "" : "s"} · {litres.toLocaleString("en-KE", { maximumFractionDigits: 3 })} litres sold · open shifts are listed but not totalled</p>
        <Totals values={[["Gross sales", gross], ["Discounts", discount], ["Net sales", gross - discount], ["Cash", sum(shift => shift.cash)],
          ["M-Pesa", sum(shift => shift.mpesa)], ["Card", sum(shift => shift.card)], ["Credit (invoiced)", sum(shift => shift.credit)], ["Variance", tendered - (gross - discount)]]} />
        <DataTable alwaysPaginate empty="No fuel sales match these filters." headings={["Business date", "Pump", "Fuel", "Staff", "Litres", "Price / L", "Net sales", "Variance", "Status"]}
          rows={rows.map(shift => ({ id: shift.id, cells: [shift.saleDay ?? dateTime(shift.endedAt ?? shift.openedAt), shift.pumpName, shift.fuelType, shift.staffName,
            shift.millilitres == null ? "—" : shift.millilitres / 1000, money(shift.price),
            shift.expected == null ? "—" : money(shift.expected - (shift.discount ?? 0)),
            shift.expected == null ? "—" : <VarianceCell value={variance(shift)} />, shiftStatus(shift)] }))} />
      </>}
    </div>
  </Panel>;
}

export function Pumps({ workspace, path, refresh }: Props) {
  const { pumps, shifts } = workspace;
  return <Panel title="Pumps" actions={<Form label="Add pump" success="Pump added." onSave={async fields => { await write(`${path}/pumps`, fields); await refresh(); }}>
          <Field label="Pump name" name="name" required maxLength={120} placeholder="Pump A" />
          <Choice label="Fuel type" name="fuelType" options={NamedOptions(["Diesel", "Petrol", "Kerosene"])} />
        </Form>}>
    <DataTable headings={["Pump", "Fuel type", "Status", "Action"]} rows={pumps.map(pump => {
      const shift = shifts.find(item => item.pumpId === pump.id);
      return { id: pump.id, cells: [pump.name, pump.fuelType, shift ? shiftStatus(shift) : "Available", <RecordActions path={path} kind="pump" id={pump.id} title={pump.name} refresh={refresh} fields={{ name: pump.name, fuelType: pump.fuelType }} />] };
    })} empty="No pumps added." />
  </Panel>;
}

function hoursBetween(start: string, end?: string | null) {
  const hours = ((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime()) / 3600000;
  return `${Math.floor(hours)}h ${String(Math.round((hours % 1) * 60)).padStart(2, "0")}m`;
}

function StaffFields({ person }: { person?: StaffMember }) {
  return <>
    <Field label="Full name" name="name" required maxLength={120} defaultValue={person?.name} />
    <Choice label="Works in" name="module" options={NamedOptions(staffModules)} defaultValue={person?.module ?? "Fuel"} />
    <Field label="Phone (optional)" name="phone" type="tel" maxLength={60} defaultValue={person?.phone ?? ""} />
    <p className="sm:col-span-2 text-sm text-muted-foreground">Staff appear only in the module they work in. Only Fuel staff can open pump shifts.</p>
  </>;
}

export function Staff({ workspace, path, refresh }: Props) {
  const [module, setModule] = useState("");
  const { staff, clocks, shifts, pumps } = workspace;
  const rows = staff.filter(person => !module || (person.module ?? "Fuel") === module);
  return <Panel title="Staff" actions={<Form label="Add staff" success="Staff member added."
    onSave={async fields => { await write(`${path}/staff`, fields); await refresh(); }}><StaffFields /></Form>}>
    <div className="mb-3 w-48"><Choice label="Module" optional value={module} onChange={setModule}
      options={[{ id: "", name: "All modules" }, ...NamedOptions(staffModules)]} /></div>
    <DataTable empty="Add your first staff member." headings={["Name", "Module", "Phone", "Assigned pumps", "Now", "Action"]}
      rows={rows.map(person => {
        const fuel = (person.module ?? "Fuel") === "Fuel";
        const shift = shifts.find(item => item.employeeId === person.id && !item.endedAt);
        const clock = clocks.find(entry => entry.employeeId === person.id);
        return { id: person.id, cells: [person.name, person.module ?? "Fuel", person.phone || "—",
          fuel ? pumps.filter(pump => person.pumpIds?.includes(pump.id)).map(pump => pump.name).join(", ") || "Any pump" : "—",
          shift ? `On shift · ${shift.pumpName}` : clock ? `Clocked in ${dateTime(clock.clockIn)}` : "Off duty",
          <div className="flex flex-wrap items-center gap-1">
            <Form rowAction="edit" trigger={`Edit ${person.name}`} label="Save changes" success="Staff member updated."
              onSave={async fields => { await write(`${path}/maintain/staff/${person.id}/edit`, fields); await refresh(); }}>
              <StaffFields person={person} />
            </Form>
            {fuel && <PumpAssignment key={`${person.id}:${person.pumpIds?.join(",")}`} person={person} pumps={pumps} path={path} refresh={refresh} />}
            <RecordActions path={path} kind="staff" id={person.id} title={person.name} refresh={refresh} />
          </div>] };
      })} />
  </Panel>;
}

export function Attendance({ workspace, path, base, refresh }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [filters, setFilters] = useState({ from: today(), to: today(), employeeId: "", module: "" });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState("20");
  const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), page: String(page), size });
  const history = useQuery({ queryKey: ["operations", path, "clocks", query.toString()],
    queryFn: () => read<{ rows: Clock[]; total: number }>(`${path}/clocks?${query}`) });
  const onDuty = new Set(workspace.clocks.map(entry => entry.employeeId));
  const offDuty = workspace.staff.filter(person => !onDuty.has(person.id));
  const moduleOf = (id: string) => workspace.staff.find(person => person.id === id)?.module ?? "Fuel";
  const update = (key: keyof typeof filters) => (value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };
  async function clockOut(employeeId: string) {
    setBusy(employeeId);
    try {
      await write(`${path}/clock`, { employeeId, action: "out" });
      await Promise.all([refresh(), history.refetch()]);
      toast.success("Staff member clocked out.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }
  return <div className="space-y-5">
    <Panel title={`On duty now (${workspace.clocks.length})`} actions={<Form label="Clock in" disabled={!offDuty.length} success="Staff member clocked in."
      onSave={async fields => { await write(`${path}/clock`, { employeeId: fields.employeeId, action: "in" }); await Promise.all([refresh(), history.refetch()]); }}>
      <Choice label="Staff member" name="employeeId" placeholder="Select staff member"
        options={offDuty.map(person => ({ id: person.id, name: `${person.name} · ${person.module ?? "Fuel"}` }))} />
      <p className="sm:col-span-2 text-sm text-muted-foreground">Fuel staff are clocked in automatically when a pump shift opens and clocked out when it is reconciled.</p>
    </Form>}>
      <DataTable empty="Nobody is clocked in." headings={["Staff member", "Module", "Clocked in", "Time on duty", "Fuel shift", "Action"]}
        rows={workspace.clocks.map(entry => {
          const shift = workspace.shifts.find(item => item.id === entry.fuelShiftId);
          return { id: entry.id, cells: [entry.staffName, moduleOf(entry.employeeId), dateTime(entry.clockIn), hoursBetween(entry.clockIn),
            shift ? `${shift.pumpName} · ${shift.fuelType}` : "—",
            entry.fuelShiftId ? <Button asChild variant="outline" size="sm"><Link to={`${base}/fuel`}>Go to fuel shift</Link></Button>
              : <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => clockOut(entry.employeeId)}>Clock out</Button>] };
        })} />
    </Panel>
    <Panel title="Clock-in history">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-40"><Field label="From" type="date" value={filters.from} max={filters.to || undefined} onChange={event => update("from")(event.target.value)} /></div>
        <div className="w-40"><Field label="To" type="date" value={filters.to} min={filters.from || undefined} onChange={event => update("to")(event.target.value)} /></div>
        <div className="w-auto min-w-[9rem]"><Choice label="Module" optional value={filters.module} onChange={update("module")}
          options={[{ id: "", name: "All modules" }, ...NamedOptions(staffModules)]} /></div>
        <div className="w-auto min-w-[9rem] max-w-[14rem]"><Choice label="Staff member" optional value={filters.employeeId} onChange={update("employeeId")}
          options={[{ id: "", name: "All staff" }, ...workspace.staff.filter(person => !filters.module || (person.module ?? "Fuel") === filters.module)]} /></div>
      </div>
      {history.isFetching && <Empty>Loading attendance…</Empty>}
      {history.error && <p role="alert" className="text-sm text-destructive">{errorMessage(history.error)}</p>}
      {history.data && <div className="space-y-3">
        <TableRows empty="No clock-ins in this period." headings={["Staff member", "Module", "Clocked in", "Clocked out", "Hours", "Fuel shift"]}
          rows={history.data.rows.map(entry => ({ id: entry.id, cells: [entry.staffName, entry.employee?.module ?? "—", dateTime(entry.clockIn),
            entry.clockOut ? dateTime(entry.clockOut) : "On duty", hoursBetween(entry.clockIn, entry.clockOut),
            entry.shift ? `${entry.shift.pumpName} · ${entry.shift.fuelType}` : "—"] }))} />
        <Pager total={history.data.total} page={page} size={Number(size)} onPage={setPage} onSize={value => { setSize(value); setPage(1); }} />
      </div>}
    </Panel>
  </div>;
}

function PumpAssignment({ person, pumps, path, refresh }: {
  person: StaffMember; pumps: Workspace["pumps"]; path: string; refresh: Props["refresh"];
}) {
  const [selected, setSelected] = useState(person.pumpIds ?? []);
  return <Form trigger="Assign pumps" label="Save assignment" disabled={!pumps.length}
    success="Pump assignments saved." onSave={async () => {
      await write(`${path}/staff/${person.id}/pumps`, { pumpIds: selected });
      await refresh();
    }}>
    <fieldset className="sm:col-span-2 space-y-2">
      <legend className="mb-2 font-medium">Pumps for {person.name}</legend>
      {pumps.map(pump => <label key={pump.id} className="flex items-center gap-2">
        <input type="checkbox" checked={selected.includes(pump.id)} onChange={event => {
          setSelected(event.target.checked ? [...selected, pump.id] : selected.filter(id => id !== pump.id));
        }} />
        {pump.name} · {pump.fuelType}
      </label>)}
      <p className="text-sm text-muted-foreground">Clear all selections to allow this staff member to use any station pump.</p>
    </fieldset>
  </Form>;
}
