import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Export, shiftColumns } from "./StationReports";
import { Button } from "@/components/ui/button";
import { RecordActions } from "./RecordActions";
import { CsvImport, InvoiceForm } from "./BusinessLedger";
import { toast } from "sonner";
import { Choice, DataTable, Empty, Field, Form, NamedOptions, Panel, Totals, VarianceCell, errorMessage } from "./StationControls";
import { dateTime, money, pendingShift, read, shiftStatus, today, variance, write, type Shift, type Staff as StaffMember, type Workspace } from "./operations";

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
  const { pumps, staff, shifts } = workspace;
  const assignment = staff.find(person => person.id === employeeId)?.pumpIds ?? [];
  const occupied = new Set(shifts.filter(shift => !shift.endedAt).map(shift => shift.pumpId));
  const availablePumps = pumps.filter(pump => !occupied.has(pump.id) && (!assignment.length || assignment.includes(pump.id)));
  const pending = shifts.filter(pendingShift);
  const ordered = [...shifts].sort((a, b) => Number(pendingShift(b)) - Number(pendingShift(a)));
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
        {" "}<Link className="underline" to={`${base}/staff`}>add a staff member</Link> to open a shift.
      </p>}
      {pumps.length > 0 && pumps.every(pump => occupied.has(pump.id)) && <p className="mb-3 text-sm text-muted-foreground">All pumps have an active shift.</p>}
      <DataTable headings={["Pump", "Staff", "Status", "Variance", "Action"]}
        empty="No open shifts or pending variances." rows={ordered.map(shift => ({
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
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="From" type="date" value={filters.from} max={filters.to || undefined} onChange={event => update("from")(event.target.value)} />
        <Field label="To" type="date" value={filters.to} min={filters.from || undefined} onChange={event => update("to")(event.target.value)} />
        <Choice label="Pump" optional value={filters.pumpId} onChange={update("pumpId")}
          options={[{ id: "", name: "All pumps" }, ...workspace.pumps.map(pump => ({ id: pump.id, name: `${pump.name} · ${pump.fuelType}` }))]} />
        <Choice label="Fuel type" optional value={filters.fuelType} onChange={update("fuelType")}
          options={[{ id: "", name: "All fuel types" }, ...NamedOptions(["Diesel", "Petrol", "Kerosene"])]} />
        <Choice label="Shift" optional value={shiftId} onChange={setShiftId}
          options={[{ id: "", name: "All shifts" }, ...all.map(shift => ({ id: shift.id, name: `${shift.pumpName} · ${shift.staffName} · ${dateTime(shift.openedAt)}` }))]} />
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

export function Staff({ workspace, path, base, refresh }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  async function clock(employeeId: string, action: "in" | "out") {
    setBusy(employeeId);
    try {
      await write(`${path}/clock`, { employeeId, action });
      await refresh();
      toast.success(action === "in" ? "Staff member clocked in." : "Staff member clocked out.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }
  return <div className="space-y-5">
    <Panel title="Attendance" actions={
      <Form label="Add staff" success="Staff member added." onSave={async fields => { await write(`${path}/staff`, fields); await refresh(); }}>
        <Field label="Full name" name="name" required maxLength={120} />
      </Form>
    }>
      <DataTable headings={["Staff member", "Assigned pumps", "Status", "Clocked in", "Action", "Pump assignment", "Manage"]} rows={workspace.staff.map(person => {
        const active = workspace.clocks.find(entry => entry.employeeId === person.id);
        return { id: person.id, cells: [person.name, workspace.pumps.filter(pump => person.pumpIds?.includes(pump.id)).map(pump => pump.name).join(", ") || "Any pump", active ? "Clocked in" : "Clocked out", dateTime(active?.clockIn),
          active?.fuelShiftId ? <Button asChild variant="outline" size="sm"><Link to={`${base}/fuel`}>Go to fuel shift</Link></Button>
            : <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => clock(person.id, active ? "out" : "in")}>
                {active ? "Clock out" : "Clock in"}
              </Button>,
          <PumpAssignment key={`${person.id}:${person.pumpIds?.join(",")}`} person={person} pumps={workspace.pumps} path={path} refresh={refresh} />, <RecordActions path={path} kind="staff" id={person.id} title={person.name} refresh={refresh} fields={{ name: person.name }} />] };
      })} empty="Add a staff member to record attendance." />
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
