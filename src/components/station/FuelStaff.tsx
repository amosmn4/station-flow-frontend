import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Export, shiftColumns } from "./StationReports";
import { Button } from "@/components/ui/button";
import { RecordActions } from "./RecordActions";
import { CsvImport, InvoiceForm } from "./BusinessLedger";
import { toast } from "sonner";
import { Choice, DataTable, Empty, Field, FilterBar, Form, NamedOptions, Pager, Panel, TableRows, Totals, VarianceCell, errorMessage } from "./StationControls";
import { dateTime, fuelTypes, money, pendingShift, read, shiftPrices, shiftStatus, staffFor, staffModules, today, variance, write, type Clock, type Nozzle, type Pump, type Shift, type ShiftNozzle, type Staff as StaffMember, type Workspace } from "./operations";

type Props = { workspace: Workspace; path: string; base: string; station?: string; refresh: () => Promise<unknown> };

type LineInput = { opening: string; closing: string; litres: string };
const lineVolume = (mode: string, input: LineInput) =>
  mode === "meters" ? Math.max(0, Number(input.closing) - Number(input.opening)) : Number(input.litres);
const lineAmount = (line: ShiftNozzle, litres: number) => Math.round(Math.round(litres * 1000) * line.price / 1000);

function NozzleReadings({ lines, mode, values, onChange }: {
  lines: ShiftNozzle[]; mode: string; values: Record<string, LineInput>; onChange: (id: string, input: LineInput) => void;
}) {
  return <div className="sm:col-span-2 space-y-3">
    {lines.map(line => {
      const input = values[line.nozzleId];
      const set = (key: keyof LineInput) => (event: ChangeEvent<HTMLInputElement>) => onChange(line.nozzleId, { ...input, [key]: event.target.value });
      const litres = lineVolume(mode, input);
      return <fieldset key={line.nozzleId} className="grid gap-3 rounded-md border p-3 sm:grid-cols-3">
        <legend className="px-1 text-sm font-medium">{line.nozzleName} · {line.fuelType} · {money(line.price)} per litre</legend>
        <Field label="Opening meter (L)" name={`opening:${line.nozzleId}`} type="number" step="0.001" min="0"
          required={mode === "meters" && line.meterOpening == null} readOnly={line.meterOpening != null}
          value={input.opening} onChange={set("opening")} />
        {mode === "meters"
          ? <Field label="Closing meter (L)" name={`closing:${line.nozzleId}`} type="number" step="0.001" min={input.opening || "0"} required value={input.closing} onChange={set("closing")} />
          : <Field label="Litres from pump system" name={`litres:${line.nozzleId}`} type="number" step="0.001" min="0" required value={input.litres} onChange={set("litres")} />}
        <p className="self-end pb-2 text-sm tabular-nums text-muted-foreground">{litres.toLocaleString("en-KE", { maximumFractionDigits: 3 })} L · {money(lineAmount(line, litres))}</p>
      </fieldset>;
    })}
  </div>;
}

function CloseShift({ shift, path, refresh }: { shift: Shift; path: string; refresh: Props["refresh"] }) {
  const lines = shift.nozzles ?? [];
  const volumeOnly = lines.length ? lines.some(line => line.millilitres != null && line.meterClosing == null)
    : shift.millilitres != null && shift.meterOpening == null;
  const [mode, setMode] = useState(volumeOnly ? "volume" : "meters");
  const [readings, setReadings] = useState<Record<string, LineInput>>(() => Object.fromEntries(lines.map(line => [line.nozzleId, {
    opening: line.meterOpening ?? "", closing: line.meterClosing ?? "", litres: line.millilitres == null ? "" : String(line.millilitres / 1000) }])));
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
  const expected = lines.length ? lines.reduce((sum, line) => sum + lineAmount(line, lineVolume(mode, readings[line.nozzleId])), 0)
    : Math.round(Math.round(volume * 1000) * (shift.price ?? 0) / 1000);
  const net = expected - Math.round(Number(discount) * 100) - invoiceDiscount;
  const tendered = [cash, mpesa, card].reduce((total, value) => total + Math.round(Number(value) * 100), credit);
  const pending = pendingShift(shift);

  return <Form trigger={pending ? "Resolve variance" : "Reconcile shift"} label={pending ? "Save correction" : "Reconcile and close"}
    onSave={async fields => {
      const shared = Object.fromEntries(Object.entries(fields).filter(([key]) => !key.includes(":")));
      const nozzles = lines.map(line => ({ nozzleId: line.nozzleId,
        ...(line.meterOpening == null ? { opening: fields[`opening:${line.nozzleId}`] } : {}),
        ...(mode === "meters" ? { closing: fields[`closing:${line.nozzleId}`] } : { litres: fields[`litres:${line.nozzleId}`] }) }));
      const closed = await write<Shift>(`${path}/shifts/${shift.id}/close`, lines.length ? { ...shared, nozzles } : fields);
      await refresh();
      if (closed.reconciledAt) toast.success("Shift reconciled. Pump released.");
      else toast.warning("Variance saved. The shift remains open until the amounts match.");
    }}>
    <p className="sm:col-span-2 text-sm text-muted-foreground">{shift.pumpName} · {shift.staffName} · Opened {dateTime(shift.openedAt)}{shift.plannedEnd && " · Planned end " + dateTime(shift.plannedEnd)}</p>
    <Choice label="Reading entry" value={mode} onChange={setMode}
      options={[{ id: "meters", name: "Opening and closing meters" }, { id: "volume", name: "Litres from pump system" }]} />
    <Field label="Business date" name="day" type="date" defaultValue={shift.saleDay || today()} required />
    {lines.length ? <NozzleReadings lines={lines} mode={mode} values={readings}
      onChange={(id, input) => setReadings(current => ({ ...current, [id]: input }))} /> : mode === "meters" ? <>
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

function OpeningFields({ pump, openings, onOpening }: {
  pump: Pump; openings: Record<string, string>; onOpening: (id: string, value: string) => void;
}) {
  const nozzles = pump.nozzles ?? [];
  const types = fuelTypes.filter(type => nozzles.some(nozzle => nozzle.fuelType === type));
  const moved = nozzles.filter(nozzle => nozzle.lastMeter != null && openings[nozzle.id] !== undefined &&
    Number(openings[nozzle.id]) !== Number(nozzle.lastMeter));
  return <>
    {types.map(type => <Field key={type} label={`${type} price (KES per litre)`} name={`price:${type}`} type="number" min="0.01" step="0.01" required />)}
    <fieldset className="sm:col-span-2 grid gap-3 rounded-md border p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium">Opening meters</legend>
      {nozzles.map(nozzle => <Field key={nozzle.id} label={`${nozzle.name} · ${nozzle.fuelType} (L)`} name={`opening:${nozzle.id}`}
        type="number" min="0" step="0.001" placeholder={nozzle.lastMeter == null ? "Enter at close if unknown" : undefined}
        value={openings[nozzle.id] ?? nozzle.lastMeter ?? ""} onChange={event => onOpening(nozzle.id, event.target.value)} />)}
      <p className="sm:col-span-2 text-xs text-muted-foreground">Filled in from each nozzle's last closing meter. Change a value only if the meter shows something different.</p>
    </fieldset>
    {moved.length > 0 && <div className="sm:col-span-2"><Field label={`Reason for the meter difference on ${moved.map(nozzle => nozzle.name).join(", ")}`}
      name="gapNote" required maxLength={300} /></div>}
  </>;
}

export function Fuel({ workspace, path, base, station, refresh }: Props) {
  const [employeeId, setEmployeeId] = useState("");
  const [pumpId, setPumpId] = useState("");
  const [openings, setOpenings] = useState<Record<string, string>>({});
  const { pumps, shifts } = workspace;
  const staff = staffFor(workspace.staff, "Fuel");
  const assignment = staff.find(person => person.id === employeeId)?.pumpIds ?? [];
  const occupied = new Set(shifts.filter(shift => !shift.endedAt).map(shift => shift.pumpId));
  const availablePumps = pumps.filter(pump => !occupied.has(pump.id) && !!pump.nozzles?.length && (!assignment.length || assignment.includes(pump.id)));
  const selectedPump = availablePumps.find(pump => pump.id === pumpId);
  const pending = shifts.filter(pendingShift);
  const [filter, setFilter] = useState<Record<string, string>>({});
  const ordered = [...shifts].sort((a, b) => Number(pendingShift(b)) - Number(pendingShift(a))).filter(shift =>
    (!filter.pumpId || shift.pumpId === filter.pumpId) && (!filter.fuelType || shift.fuelType === filter.fuelType) &&
    (!filter.employeeId || shift.employeeId === filter.employeeId) && (!filter.status || shiftStatus(shift) === filter.status));
  const canOpen = pumps.some(pump => !occupied.has(pump.id) && !!pump.nozzles?.length) && !!staff.length && !pending.length;
  return <div className="space-y-5">
    {pending.length > 0 && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm" role="status">
      New fuel shifts are blocked. Resolve the variance for {pending.map(shift => <a key={shift.id} className="mr-2 underline" href={"#shift-" + shift.id}>{shift.pumpName}</a>)}
    </p>}
    <Panel title="Current shifts" actions={<>
      <CsvImport kind="closeouts" path={path} refresh={refresh} />
        <Form label="Open shift" disabled={!canOpen} success="Shift opened and staff clocked in." onSave={async fields => {
          const pick = (prefix: string) => Object.fromEntries(Object.entries(fields)
            .filter(([key, value]) => key.startsWith(prefix) && value !== "").map(([key, value]) => [key.slice(prefix.length), value]));
          await write(`${path}/shifts`, { employeeId: fields.employeeId, pumpId: fields.pumpId, gapNote: fields.gapNote,
            prices: pick("price:"), openings: pick("opening:"),
            plannedEnd: fields.plannedEnd ? `${fields.plannedEnd}:00+03:00` : undefined });
          setEmployeeId("");
          setPumpId("");
          setOpenings({});
          await refresh();
        }}>
          {station && <p className="sm:col-span-2 text-sm text-muted-foreground">Station: {station}</p>}
          <Choice label="Staff member" name="employeeId" placeholder="Select staff member" options={staff}
            value={employeeId} onChange={value => { setEmployeeId(value); setPumpId(""); setOpenings({}); }} />
          <Choice label="Pump" name="pumpId" placeholder="Select pump" value={selectedPump ? pumpId : ""}
            onChange={value => { setPumpId(value); setOpenings({}); }}
            options={availablePumps.map(pump => ({ ...pump, name: `${pump.name} · ${pump.fuelType}` }))} />
          {!!employeeId && !availablePumps.length && <p className="sm:col-span-2 text-sm text-muted-foreground">No eligible pumps are available for this staff member.</p>}
          {selectedPump && <OpeningFields pump={selectedPump} openings={openings}
            onOpening={(id, value) => setOpenings(current => ({ ...current, [id]: value }))} />}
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
  const byFuel = new Map<string, number>();
  for (const shift of closed) for (const [type, millilitres] of shift.nozzles?.length
    ? shift.nozzles.map(line => [line.fuelType, line.millilitres ?? 0] as const) : [[shift.fuelType, shift.millilitres ?? 0] as const]) {
    if (!filters.fuelType || type === filters.fuelType) byFuel.set(type, (byFuel.get(type) ?? 0) + millilitres);
  }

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
        {byFuel.size > 0 && <p className="text-sm tabular-nums">{[...byFuel].map(([type, millilitres]) =>
          `${type} ${(millilitres / 1000).toLocaleString("en-KE", { maximumFractionDigits: 3 })} L`).join(" · ")}</p>}
        <Totals values={[["Gross sales", gross], ["Discounts", discount], ["Net sales", gross - discount], ["Cash", sum(shift => shift.cash)],
          ["M-Pesa", sum(shift => shift.mpesa)], ["Card", sum(shift => shift.card)], ["Credit (invoiced)", sum(shift => shift.credit)], ["Variance", tendered - (gross - discount)]]} />
        <DataTable alwaysPaginate empty="No fuel sales match these filters." headings={["Business date", "Pump", "Fuel", "Staff", "Litres", "Price / L", "Net sales", "Variance", "Status"]}
          rows={rows.map(shift => ({ id: shift.id, cells: [shift.saleDay ?? dateTime(shift.endedAt ?? shift.openedAt), shift.pumpName, shift.fuelType, shift.staffName,
            shift.millilitres == null ? "—" : shift.millilitres / 1000, shiftPrices(shift),
            shift.expected == null ? "—" : money(shift.expected - (shift.discount ?? 0)),
            shift.expected == null ? "—" : <VarianceCell value={variance(shift)} />, shiftStatus(shift)] }))} />
      </>}
    </div>
  </Panel>;
}

type NozzleDraft = { key: number; name: string; fuelType: string; meter: string };
const meterText = (value: string | null) => value == null ? "meter not set" : `meter ${Number(value).toLocaleString("en-KE", { minimumFractionDigits: 3 })} L`;

function NozzleFields({ nozzle }: { nozzle?: Nozzle }) {
  return <>
    <Field label="Nozzle name" name="name" required maxLength={40} placeholder="N1" defaultValue={nozzle?.name} />
    <Choice label="Fuel type" name="fuelType" options={NamedOptions(fuelTypes)} defaultValue={nozzle?.fuelType} />
    <Field label="Current meter (L, optional)" name="meter" type="number" min="0" step="0.001" defaultValue={nozzle?.lastMeter ?? ""} />
    <p className="sm:col-span-2 text-sm text-muted-foreground">The meter becomes the opening reading for the next shift on this nozzle.</p>
  </>;
}

function AddPump({ path, refresh }: Pick<Props, "path" | "refresh">) {
  const fresh = (key: number): NozzleDraft => ({ key, name: `N${key}`, fuelType: "Petrol", meter: "" });
  const [drafts, setDrafts] = useState<NozzleDraft[]>([fresh(1)]);
  const update = (key: number, change: Partial<NozzleDraft>) => setDrafts(drafts.map(draft => draft.key === key ? { ...draft, ...change } : draft));
  return <Form label="Add pump" success="Pump added." onSave={async fields => {
    await write(`${path}/pumps`, { name: fields.name, nozzles: drafts.map(({ name, fuelType, meter }) => ({ name, fuelType, meter })) });
    setDrafts([fresh(1)]);
    await refresh();
  }}>
    <Field label="Pump name" name="name" required maxLength={120} placeholder="Pump A" />
    <div className="sm:col-span-2 space-y-3">
      {drafts.map(draft => <fieldset key={draft.key} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <legend className="px-1 text-sm font-medium">Nozzle</legend>
        <Field label="Name" required maxLength={40} value={draft.name} onChange={event => update(draft.key, { name: event.target.value })} />
        <Choice label="Fuel type" options={NamedOptions(fuelTypes)} value={draft.fuelType} onChange={fuelType => update(draft.key, { fuelType })} />
        <Field label="Current meter (L)" type="number" min="0" step="0.001" value={draft.meter} onChange={event => update(draft.key, { meter: event.target.value })} />
        <Button type="button" variant="ghost" size="sm" className="self-end" disabled={drafts.length === 1}
          onClick={() => setDrafts(drafts.filter(item => item.key !== draft.key))}>Remove</Button>
      </fieldset>)}
      <Button type="button" variant="outline" size="sm" disabled={drafts.length >= 12}
        onClick={() => setDrafts([...drafts, fresh(Math.max(...drafts.map(draft => draft.key)) + 1)])}>Add another nozzle</Button>
    </div>
  </Form>;
}

function NozzleList({ pump, path, refresh, locked }: Pick<Props, "path" | "refresh"> & { pump: Pump; locked: boolean }) {
  if (!pump.nozzles?.length) return <span className="text-sm text-destructive">No nozzles. Add one to open shifts.</span>;
  return <ul className="space-y-1">
    {pump.nozzles.map(nozzle => <li key={nozzle.id} className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{nozzle.name}</span>
      <span>{nozzle.fuelType}</span>
      <span className="text-xs tabular-nums text-muted-foreground">{meterText(nozzle.lastMeter)}</span>
      {!locked && <>
        <Form rowAction="edit" trigger={`Edit nozzle ${nozzle.name}`} label="Save nozzle" success="Nozzle updated."
          onSave={async fields => { await write(`${path}/maintain/nozzle/${nozzle.id}/edit`, fields); await refresh(); }}>
          <p className="sm:col-span-2 text-sm text-muted-foreground">{pump.name}</p>
          <NozzleFields nozzle={nozzle} />
        </Form>
        <RecordActions path={path} kind="nozzle" id={nozzle.id} title={`${pump.name} · ${nozzle.name}`} refresh={refresh} />
      </>}
    </li>)}
  </ul>;
}

export function Pumps({ workspace, path, refresh }: Props) {
  const { pumps, shifts } = workspace;
  return <Panel title="Pumps" actions={<AddPump path={path} refresh={refresh} />}>
    <DataTable headings={["Pump", "Nozzles", "Status", "Action"]} rows={pumps.map(pump => {
      const shift = shifts.find(item => item.pumpId === pump.id);
      return { id: pump.id, cells: [pump.name, <NozzleList pump={pump} path={path} refresh={refresh} locked={!!shift} />,
        shift ? shiftStatus(shift) : "Available",
        <div className="flex flex-wrap items-center gap-1">
          {!shift && <Form variant="outline" trigger="Add nozzle" label="Save nozzle" success="Nozzle added."
            onSave={async fields => { await write(`${path}/pumps/${pump.id}/nozzles`, fields); await refresh(); }}>
            <p className="sm:col-span-2 text-sm text-muted-foreground">{pump.name}</p>
            <NozzleFields />
          </Form>}
          <RecordActions path={path} kind="pump" id={pump.id} title={pump.name} refresh={refresh} fields={{ name: pump.name }} />
        </div>] };
    })} empty="No pumps added." />
    {pumps.some(pump => shifts.some(shift => shift.pumpId === pump.id)) &&
      <p className="mt-3 text-sm text-muted-foreground">Nozzles on a pump with an active shift can be changed after the shift is reconciled.</p>}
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
