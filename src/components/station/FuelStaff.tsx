import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Export, shiftColumns } from "./StationReports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RecordActions } from "./RecordActions";
import { InvoiceForm } from "./BusinessLedger";
import { toast } from "sonner";
import { Choice, DataTable, Empty, Field, FilterBar, Form, NamedOptions, Pager, Panel, RowAction, TableRows, Totals, VarianceCell, errorMessage } from "./StationControls";
import { dateTime, fuelTypes, litresText, money, pendingShift, pumpShift, read, shiftPrices, shiftPumpIds, shiftStatus, staffFor, staffModules, today, variance, write, type Clock, type Nozzle, type Pump, type Shift, type ShiftNozzle, type Staff as StaffMember, type Workspace } from "./operations";

export type FuelProps = { workspace: Workspace; path: string; base: string; station?: string; refresh: () => Promise<unknown> };
type Props = FuelProps;

type LineInput = { opening: string; closing: string };
const lineVolume = (input: LineInput) => input.closing === "" ? 0 : Math.max(0, Number(input.closing) - Number(input.opening));
const lineAmount = (line: ShiftNozzle, litres: number) => Math.round(Math.round(litres * 1000) * line.price / 1000);
const lineDiscount = (line: ShiftNozzle, litres: number) => Math.round(Math.round(litres * 1000) * (line.discount ?? 0) / 1000);
const plainNumber = (value: number) => value.toLocaleString("en-KE", { maximumFractionDigits: 3 });
const cellInput = "h-9 w-full min-w-[7rem] tabular-nums";

export function MeterDifference({ opening, closing }: { opening: string; closing: string }) {
  if (opening === "" || closing === "") return <span className="text-muted-foreground">-</span>;
  const difference = Math.round((Number(closing) - Number(opening)) * 1000) / 1000;
  const tone = difference < 0 ? "text-destructive" : difference > 0 ? "text-teal-700 dark:text-teal-300" : "text-muted-foreground";
  return <span className={`font-semibold tabular-nums ${tone}`}>{difference > 0 ? "+" : difference < 0 ? "-" : ""}{plainNumber(Math.abs(difference))} L</span>;
}

function NozzleReadings({ lines, values, onChange }: {
  lines: ShiftNozzle[]; values: Record<string, LineInput>; onChange: (id: string, input: LineInput) => void;
}) {
  const pumps = [...new Set(lines.map(line => line.pumpName))];
  return <div className="sm:col-span-2 space-y-3">
    {pumps.map(pumpName => {
      const group = lines.filter(line => line.pumpName === pumpName);
      return <div key={pumpName} className="overflow-x-auto rounded-md border">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b bg-muted/40 px-3 py-2">
          <span className="font-medium">{pumpName}</span>
          <span className="text-xs text-muted-foreground">{group[0].fuelType} · {money(group[0].price)} per litre{group[0].discount ? `, less ${money(group[0].discount)} discount` : ""}</span>
        </div>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Nozzle</th>
            <th className="px-2 py-2 font-medium">Opening (L)</th>
            <th className="px-2 py-2 font-medium">Closing (L)</th>
            <th className="px-2 py-2 text-right font-medium">Sold</th>
            <th className="px-3 py-2 text-right font-medium">Amount</th>
          </tr></thead>
          <tbody>{group.map(line => {
            const input = values[line.nozzleId];
            const set = (key: keyof LineInput) => (event: ChangeEvent<HTMLInputElement>) => onChange(line.nozzleId, { ...input, [key]: event.target.value });
            const litres = lineVolume(input);
            const label = `${pumpName} ${line.nozzleName}`;
            return <tr key={line.nozzleId} className="border-t">
              <td className="px-3 py-2 font-medium">{line.nozzleName}</td>
              <td className="px-2 py-2">{line.meterOpening != null
                ? <span className="tabular-nums">{plainNumber(Number(line.meterOpening))}</span>
                : <Input className={cellInput} aria-label={`Opening meter for ${label}`} name={`opening:${line.nozzleId}`} type="number" step="0.001" min="0"
                    required value={input.opening} onChange={set("opening")} />}</td>
              <td className="px-2 py-2"><Input className={cellInput} aria-label={`Closing meter for ${label}`} name={`closing:${line.nozzleId}`} type="number" step="0.001"
                min={input.opening || "0"} required value={input.closing} onChange={set("closing")} /></td>
              <td className="px-2 py-2 text-right"><MeterDifference opening={input.opening} closing={input.closing} /></td>
              <td className="px-3 py-2 text-right tabular-nums">{litres > 0 ? money(lineAmount(line, litres)) : "-"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>;
    })}
  </div>;
}

function CloseShift({ shift, path, refresh }: { shift: Shift; path: string; refresh: Props["refresh"] }) {
  const lines = shift.nozzles ?? [];
  const [readings, setReadings] = useState<Record<string, LineInput>>(() => Object.fromEntries(lines.map(line => [line.nozzleId, {
    opening: line.meterOpening ?? "", closing: line.meterClosing ?? "" }])));
  const [opening, setOpening] = useState(shift.meterOpening ?? "");
  const [closing, setClosing] = useState(shift.meterClosing ?? "");
  const [cash, setCash] = useState(String((shift.cash ?? 0) / 100));
  const [mpesa, setMpesa] = useState(String((shift.mpesa ?? 0) / 100));
  const [card, setCard] = useState(String((shift.card ?? 0) / 100));
  const credit = (shift.invoices ?? []).reduce((sum, row) => sum + row.total, 0);
  const invoiceDiscount = (shift.invoices ?? []).reduce((sum, row) => sum + row.discount, 0);
  const savedPriceDiscount = lines.reduce((sum, line) => sum + lineDiscount(line, (line.millilitres ?? 0) / 1000), 0);
  const [discount, setDiscount] = useState(String(Math.max(0, (shift.discount ?? 0) - invoiceDiscount - savedPriceDiscount) / 100));
  const volume = closing === "" ? 0 : Math.max(0, Number(closing) - Number(opening));
  const sold = lines.length ? lines.reduce((sum, line) => sum + lineVolume(readings[line.nozzleId]), 0) : volume;
  const expected = lines.length ? lines.reduce((sum, line) => sum + lineAmount(line, lineVolume(readings[line.nozzleId])), 0)
    : Math.round(Math.round(volume * 1000) * (shift.price ?? 0) / 1000);
  const priceDiscount = lines.reduce((sum, line) => sum + lineDiscount(line, lineVolume(readings[line.nozzleId])), 0);
  const net = expected - priceDiscount - Math.round(Number(discount) * 100) - invoiceDiscount;
  const tendered = [cash, mpesa, card].reduce((total, value) => total + Math.round(Number(value) * 100), credit);
  const pending = pendingShift(shift);

  return <Form trigger={pending ? "Resolve variance" : "Close shift"} label={pending ? "Save correction" : "Close shift"}
    variant={pending ? "destructive" : "default"} onSave={async fields => {
      const shared = Object.fromEntries(Object.entries(fields).filter(([key]) => !key.includes(":")));
      const nozzles = lines.map(line => ({ nozzleId: line.nozzleId,
        ...(line.meterOpening == null ? { opening: fields[`opening:${line.nozzleId}`] } : {}),
        closing: fields[`closing:${line.nozzleId}`] }));
      const closed = await write<Shift>(`${path}/shifts/${shift.id}/close`, lines.length ? { ...shared, nozzles } : fields);
      await refresh();
      if (closed.reconciledAt) toast.success("Shift closed. Pumps are free for the next shift.");
      else toast.warning("Variance saved. The shift stays open until the amounts match.");
    }}>
    <p className="sm:col-span-2 text-sm text-muted-foreground">{shift.staffName} · {shift.pumpName} · Opened {dateTime(shift.openedAt)}{shift.plannedEnd && " · Planned end " + dateTime(shift.plannedEnd)}</p>
    <Field label="Business date" name="day" type="date" defaultValue={shift.saleDay || today()} required />
    <p className="self-end pb-2 text-sm text-muted-foreground">Read the meter on each nozzle and enter it below.</p>
    {lines.length ? <NozzleReadings lines={lines} values={readings}
      onChange={(id, input) => setReadings(current => ({ ...current, [id]: input }))} /> : <>
      <Field label="Opening meter (L)" name="opening" type="number" step="0.001" min="0" required value={opening} onChange={e => setOpening(e.target.value)} />
      <Field label="Closing meter (L)" name="closing" type="number" step="0.001" min={opening || "0"} required value={closing} onChange={e => setClosing(e.target.value)} />
    </>}
    <p className="sm:col-span-2 text-sm"><span className="text-muted-foreground">Total sold</span> <strong className="tabular-nums">{plainNumber(sold)} L</strong>
      <span className="text-muted-foreground"> · Gross</span> <strong className="tabular-nums">{money(expected)}</strong>
      {priceDiscount > 0 && <><span className="text-muted-foreground"> · Price discount</span> <strong className="tabular-nums">{money(priceDiscount)}</strong></>}</p>
    <Field label="Cash received (KES)" name="cash" type="number" step="0.01" min="0" required value={cash} onChange={e => setCash(e.target.value)} />
    <Field label="M-Pesa received (KES)" name="mpesa" type="number" step="0.01" min="0" required value={mpesa} onChange={e => setMpesa(e.target.value)} />
    <Field label="Card received (KES)" name="card" type="number" step="0.01" min="0" required value={card} onChange={e => setCard(e.target.value)} />
    <Field label="Other discounts (KES)" name="discount" type="number" step="0.01" min="0" value={discount} onChange={e => setDiscount(e.target.value)} />
    <div className="sm:col-span-2"><Field label={pending ? "Reason for correction" : "Note (optional)"} name="note" required={pending} maxLength={300} /></div>
    <div className="sm:col-span-2 space-y-2">
      {(credit > 0 || invoiceDiscount > 0) && <p className="text-sm text-muted-foreground">Linked invoices {money(credit)} · Invoice discounts {money(invoiceDiscount)}</p>}
      <Totals values={[["Net expected", net], ["Accounted for", tendered], ["Variance", tendered - net]]} />
    </div>
  </Form>;
}

export function OpenShift({ workspace, path, refresh, station, variant = "default" }: Props & { variant?: "default" | "outline" }) {
  const { pumps, shifts, prices } = workspace;
  const staff = staffFor(workspace.staff, "Fuel");
  const priceOf = Object.fromEntries(prices.map(row => [row.fuelType, row.price]));
  const discountOf = Object.fromEntries(prices.map(row => [row.fuelType, row.discount]));
  const [employeeId, setEmployeeId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [openings, setOpenings] = useState<Record<string, string>>({});
  const blocked = (pump: Pump) => {
    const busy = pumpShift(shifts, pump.id);
    return busy ? `On ${busy.staffName}'s shift` : !pump.nozzles?.length ? "No nozzles yet"
      : !priceOf[pump.fuelType] ? `Set the ${pump.fuelType} price first` : "";
  };
  const free = pumps.filter(pump => !blocked(pump));
  const chosen = pumps.filter(pump => selected.includes(pump.id));
  const moved = chosen.flatMap(pump => (pump.nozzles ?? []).filter(nozzle => nozzle.lastMeter != null && (openings[nozzle.id] ?? "") !== "" &&
    Number(openings[nozzle.id]) !== Number(nozzle.lastMeter)).map(nozzle => `${pump.name} ${nozzle.name}`));
  const pending = shifts.some(pendingShift);
  const toggle = (id: string, on: boolean) => setSelected(on ? [...selected, id] : selected.filter(item => item !== id));

  return <Form label="Open shift" variant={variant} disabled={pending || !staff.length || !free.length} success="Shift opened and staff clocked in."
    onSave={async fields => {
      if (!selected.length) throw new Error("Select at least one pump for this shift.");
      const nozzleIds = new Set(chosen.flatMap(pump => (pump.nozzles ?? []).map(nozzle => nozzle.id)));
      await write(`${path}/shifts`, { employeeId: fields.employeeId, pumpIds: selected, gapNote: fields.gapNote,
        openings: Object.fromEntries(Object.entries(openings).filter(([id, value]) => value !== "" && nozzleIds.has(id))),
        plannedEnd: fields.plannedEnd ? `${fields.plannedEnd}:00+03:00` : undefined });
      setEmployeeId("");
      setSelected([]);
      setOpenings({});
      await refresh();
    }}>
    {station && <p className="sm:col-span-2 text-sm text-muted-foreground">Station: {station}</p>}
    <Choice label="Staff member" name="employeeId" placeholder="Select staff member" options={staff} value={employeeId} onChange={setEmployeeId} />
    <Field label="Planned end (Kenya time, optional)" name="plannedEnd" type="datetime-local" />
    <fieldset className="sm:col-span-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-medium">Pumps for this shift</legend>
        {free.length > 1 && <Button type="button" variant="ghost" size="sm" onClick={() =>
          setSelected(selected.length === free.length ? [] : free.map(pump => pump.id))}>
          {selected.length === free.length ? "Clear selection" : "Select all free pumps"}</Button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {pumps.map(pump => {
          const reason = blocked(pump);
          const checked = selected.includes(pump.id);
          return <label key={pump.id} className={`flex items-start gap-3 rounded-md border p-3 text-sm transition-colors ${reason
            ? "cursor-not-allowed bg-muted/40 text-muted-foreground" : checked ? "cursor-pointer border-primary bg-primary/5" : "cursor-pointer hover:bg-muted/40"}`}>
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-teal-600" disabled={!!reason} checked={checked}
              onChange={event => toggle(pump.id, event.target.checked)} />
            <span className="min-w-0">
              <span className="block font-medium text-foreground">{pump.name}</span>
              <span className="block text-xs">{pump.fuelType} · {pump.nozzles?.length ?? 0} nozzle{pump.nozzles?.length === 1 ? "" : "s"}
                {priceOf[pump.fuelType] ? ` · ${money(priceOf[pump.fuelType] - (discountOf[pump.fuelType] ?? 0))}/L` : ""}</span>
              {reason && <span className="mt-0.5 block text-xs font-medium text-amber-800 dark:text-amber-300">{reason}</span>}
            </span>
          </label>;
        })}
      </div>
    </fieldset>
    {chosen.length > 0 && <fieldset className="sm:col-span-2 space-y-2">
      <legend className="text-sm font-medium">Opening meters</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {chosen.flatMap(pump => (pump.nozzles ?? []).map(nozzle => <Field key={nozzle.id} label={`${pump.name} · ${nozzle.name} (L)`}
          type="number" min="0" step="0.001" placeholder={nozzle.lastMeter == null ? "Not recorded yet" : undefined}
          value={openings[nozzle.id] ?? nozzle.lastMeter ?? ""} onChange={event => setOpenings(current => ({ ...current, [nozzle.id]: event.target.value }))} />))}
      </div>
      <p className="text-xs text-muted-foreground">Filled in from the last closing meter. Change a value only if the pump shows something different. Prices come from Fuel, Prices.</p>
    </fieldset>}
    {moved.length > 0 && <div className="sm:col-span-2"><Field label={`Reason the meter changed on ${moved.join(", ")}`} name="gapNote" required maxLength={300} /></div>}
  </Form>;
}

function ShiftDetails({ shift }: { shift: Shift }) {
  const [open, setOpen] = useState(false);
  return <>
    <RowAction action="view" label={`View shift for ${shift.staffName}`} onClick={() => setOpen(true)} />
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] w-[95vw] max-w-2xl overflow-y-auto">
        <DialogTitle>{shift.staffName} · {shift.pumpName}</DialogTitle>
        <p className="text-sm text-muted-foreground">Opened {dateTime(shift.openedAt)} · Closed {dateTime(shift.reconciledAt ?? shift.endedAt)} · {shiftPrices(shift)} per litre</p>
        <TableRows headings={["Pump", "Nozzle", "Opening (L)", "Closing (L)", "Sold", "Amount"]} empty="No nozzle readings were recorded for this shift."
          rows={(shift.nozzles ?? []).map(line => ({ id: line.id, cells: [line.pumpName, line.nozzleName,
            line.meterOpening == null ? "-" : plainNumber(Number(line.meterOpening)), line.meterClosing == null ? "-" : plainNumber(Number(line.meterClosing)),
            line.millilitres == null ? "-" : `${litresText(line.millilitres)} L`, line.expected == null ? "-" : money(line.expected)] }))} />
        {shift.expected != null && <Totals values={[["Net expected", shift.expected - (shift.discount ?? 0)], ["Cash", shift.cash ?? 0],
          ["M-Pesa", shift.mpesa ?? 0], ["Variance", variance(shift)]]} />}
      </DialogContent>
    </Dialog>
  </>;
}

export function useShiftHistory(path: string, shifts: Shift[], from: string, to: string) {
  const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value));
  const history = useQuery({ queryKey: ["operations", path, "fuel-sales", "history", from, to],
    queryFn: () => read<Shift[]>(`${path}/fuel-sales?${query}`) });
  const merged = new Map([...(history.data ?? []), ...shifts].map(shift => [shift.id, shift]));
  const rank = (shift: Shift) => pendingShift(shift) ? 0 : shift.reconciledAt ? 2 : 1;
  const rows = [...merged.values()].sort((a, b) => rank(a) - rank(b) || b.openedAt.localeCompare(a.openedAt));
  return { history, rows };
}

export function ShiftActions({ shift, workspace, path, refresh }: Pick<Props, "workspace" | "path" | "refresh"> & { shift: Shift }) {
  if (shift.reconciledAt) return <ShiftDetails shift={shift} />;
  return <div id={"shift-" + shift.id} className="flex flex-wrap items-center gap-1">
    <CloseShift key={shift.submittedAt ?? shift.id} shift={shift} path={path} refresh={refresh} />
    <InvoiceForm path={path} workspace={workspace} refresh={refresh} shift={shift} />
    {!pendingShift(shift) && <RecordActions path={path} kind="shift" id={shift.id} title={shift.pumpName + " · " + shift.staffName} refresh={refresh} />}
  </div>;
}

export function Fuel(props: Props) {
  const { workspace, path, base, refresh } = props;
  const { pumps, shifts } = workspace;
  const staff = staffFor(workspace.staff, "Fuel");
  const pending = shifts.filter(pendingShift);
  const [filter, setFilter] = useState<Record<string, string>>({ from: today(), to: today() });
  const { history, rows } = useShiftHistory(path, shifts, filter.from ?? "", filter.to ?? "");
  const ordered = rows.filter(shift => (!filter.pumpId || shiftPumpIds(shift).includes(filter.pumpId)) &&
    (!filter.fuelType || shift.fuelType.includes(filter.fuelType)) && (!filter.employeeId || shift.employeeId === filter.employeeId) &&
    (!filter.status || shiftStatus(shift) === filter.status));
  return <div className="space-y-5">
    {pending.length > 0 && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm" role="status">
      New fuel shifts are blocked until the variance is resolved for {pending.map(shift => <a key={shift.id} className="mr-2 font-medium underline" href={"#shift-" + shift.id}>{shift.staffName} ({shift.pumpName})</a>)}
    </p>}
    <Panel title="Shifts" actions={<>
      <Export name={`fuel-shifts-${filter.from || "all"}-${filter.to || "all"}`} columns={shiftColumns} rows={ordered} title="Fuel shifts" />
      <OpenShift {...props} />
    </>}>
      {(!pumps.length || !staff.length) && <p className="mb-3 text-sm text-muted-foreground">
        <Link className="underline" to={`${base}/fuel?fuel=${encodeURIComponent("Pumps & nozzles")}`}>Add a pump</Link>,
        {" "}<Link className="underline" to={`${base}/staff`}>add a Fuel staff member</Link> and
        {" "}<Link className="underline" to={`${base}/fuel?fuel=Prices`}>set fuel prices</Link> to open a shift.
      </p>}
      <FilterBar values={filter} onChange={setFilter} specs={[
        { key: "from", label: "From" }, { key: "to", label: "To" },
        { key: "pumpId", label: "Pump", all: "All pumps", options: pumps.map(pump => ({ id: pump.id, name: pump.name })) },
        { key: "fuelType", label: "Fuel type", all: "All fuel types", options: NamedOptions(fuelTypes) },
        { key: "employeeId", label: "Staff", all: "All staff", options: staff },
        { key: "status", label: "Status", all: "All statuses", options: NamedOptions(["Open", "Variance pending", "Closed"]) },
      ]} />
      {history.error && <p role="alert" className="mb-3 text-sm text-destructive">{errorMessage(history.error)}</p>}
      <DataTable alwaysPaginate headings={["Opened", "Staff", "Pumps", "Status", "Litres", "Net sales", "Variance", "Action"]}
        empty={history.isLoading ? "Loading shifts…" : "No shifts in this period. Open and pending shifts always show here."} rows={ordered.map(shift => ({
          id: shift.id, cells: [dateTime(shift.openedAt), shift.staffName, `${shift.pumpName} · ${shift.fuelType}`, <StatusPill shift={shift} />,
            shift.millilitres == null ? "-" : litresText(shift.millilitres),
            shift.expected == null ? "-" : money(shift.expected - (shift.discount ?? 0)),
            shift.expected == null ? "-" : <VarianceCell value={variance(shift)} />,
            <ShiftActions shift={shift} workspace={workspace} path={path} refresh={refresh} />],
        }))} />
    </Panel>
  </div>;
}

export function StatusPill({ shift }: { shift: Shift }) {
  const status = shiftStatus(shift);
  const tone = status === "Closed" ? "bg-muted text-muted-foreground" : status === "Open"
    ? "bg-teal-600/10 text-teal-800 dark:text-teal-200" : "bg-red-500/10 text-red-800 dark:text-red-200";
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{status}</span>;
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

  return <Panel title="Fuel sales" actions={<Export name={`fuel-sales-${filters.from || "all"}-${filters.to || "all"}`} columns={shiftColumns} rows={rows} title="Fuel sales" />}>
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

const meterText = (value: string | null) => value == null ? "meter not set" : `${Number(value).toLocaleString("en-KE", { minimumFractionDigits: 1, maximumFractionDigits: 3 })} L`;

function StartingMeters({ count, first, values, onChange }: { count: number; first: number; values: string[]; onChange: (values: string[]) => void }) {
  if (count < 1) return null;
  return <fieldset className="sm:col-span-2 space-y-2">
    <legend className="text-sm font-medium">Current meter on each new nozzle (optional)</legend>
    <div className="grid gap-3 sm:grid-cols-3">
      {Array.from({ length: count }, (_, index) => <Field key={index} label={`Nozzle ${first + index} (L)`} type="number" min="0" step="0.001"
        value={values[index] ?? ""} onChange={event => { const next = [...values]; next[index] = event.target.value; onChange(next); }} />)}
    </div>
    <p className="text-xs text-muted-foreground">The meter becomes the opening reading for the first shift. Leave it blank to enter it when opening the shift.</p>
  </fieldset>;
}

const nozzleCount = (value: string, limit: number) => Math.min(limit, Math.max(0, Math.floor(Number(value) || 0)));

export function AddPump({ path, refresh, variant = "default" }: Pick<Props, "path" | "refresh"> & { variant?: "default" | "outline" }) {
  const [count, setCount] = useState("1");
  const [meters, setMeters] = useState<string[]>([]);
  const total = nozzleCount(count, 12);
  return <Form label="Add pump" variant={variant} success="Pump added." onSave={async fields => {
    await write(`${path}/pumps`, { name: fields.name, fuelType: fields.fuelType, nozzleCount: total, meters: meters.slice(0, total) });
    setCount("1");
    setMeters([]);
    await refresh();
  }}>
    <Field label="Pump name" name="name" required maxLength={120} placeholder="Pump 1" />
    <Choice label="Fuel type" name="fuelType" options={NamedOptions(fuelTypes)} placeholder="Select fuel type" />
    <Field label="Number of nozzles" type="number" min="1" max="12" step="1" required value={count} onChange={event => setCount(event.target.value)} />
    <p className="self-end pb-2 text-sm text-muted-foreground">Every nozzle on a pump dispenses the pump's fuel. Nozzles are named N1, N2 and so on.</p>
    <StartingMeters count={total} first={1} values={meters} onChange={setMeters} />
  </Form>;
}

function EditPump({ pump, path, refresh, locked }: Pick<Props, "path" | "refresh"> & { pump: Pump; locked: boolean }) {
  const existing = pump.nozzles?.length ?? 0;
  const [count, setCount] = useState("0");
  const [meters, setMeters] = useState<string[]>([]);
  const adding = nozzleCount(count, 12 - existing);
  return <Form rowAction="edit" trigger={`Edit ${pump.name}`} label="Save pump" success="Pump updated." onSave={async fields => {
    await write(`${path}/pumps/${pump.id}/settings`, { name: fields.name, fuelType: fields.fuelType ?? pump.fuelType,
      addMeters: Array.from({ length: adding }, (_, index) => meters[index] ?? "") });
    setCount("0");
    setMeters([]);
    await refresh();
  }}>
    <Field label="Pump name" name="name" required maxLength={120} defaultValue={pump.name} />
    {locked ? <>
      <input type="hidden" name="fuelType" value={pump.fuelType} />
      <Field label="Fuel type" value={pump.fuelType} readOnly />
      <p className="sm:col-span-2 text-sm text-amber-800 dark:text-amber-300">This pump is on an open shift. Close the shift to change its fuel type or add nozzles.</p>
    </> : <>
      <Choice label="Fuel type" name="fuelType" options={NamedOptions(fuelTypes)} defaultValue={pump.fuelType} />
      <Field label={`Add nozzles (has ${existing} of 12)`} type="number" min="0" max={12 - existing} step="1" value={count} onChange={event => setCount(event.target.value)} />
      <p className="self-end pb-2 text-sm text-muted-foreground">Changing the fuel type changes every nozzle on this pump.</p>
      <StartingMeters count={adding} first={existing + 1} values={meters} onChange={setMeters} />
    </>}
  </Form>;
}

function NozzleList({ pump, path, refresh, locked }: Pick<Props, "path" | "refresh"> & { pump: Pump; locked: boolean }) {
  if (!pump.nozzles?.length) return <span className="text-sm text-destructive">No nozzles. Edit the pump to add one.</span>;
  return <ul className="flex flex-wrap gap-2">
    {pump.nozzles.map(nozzle => <li key={nozzle.id} className="inline-flex items-center gap-2 rounded-md border bg-muted/30 py-0.5 pl-2 pr-1">
      <span className="font-medium">{nozzle.name}</span>
      <span className="text-xs tabular-nums text-muted-foreground">{meterText(nozzle.lastMeter)}</span>
      {!locked && <>
        <Form rowAction="edit" trigger={`Edit nozzle ${nozzle.name}`} label="Save nozzle" success="Nozzle updated."
          onSave={async fields => { await write(`${path}/maintain/nozzle/${nozzle.id}/edit`, fields); await refresh(); }}>
          <p className="sm:col-span-2 text-sm text-muted-foreground">{pump.name} · {pump.fuelType}</p>
          <NozzleFields nozzle={nozzle} />
        </Form>
        <RecordActions path={path} kind="nozzle" id={nozzle.id} title={`${pump.name} · ${nozzle.name}`} refresh={refresh} />
      </>}
    </li>)}
  </ul>;
}

function NozzleFields({ nozzle }: { nozzle: Nozzle }) {
  return <>
    <Field label="Nozzle name" name="name" required maxLength={40} defaultValue={nozzle.name} />
    <Field label="Current meter (L, optional)" name="meter" type="number" min="0" step="0.001" defaultValue={nozzle.lastMeter ?? ""} />
    <p className="sm:col-span-2 text-sm text-muted-foreground">The meter becomes the opening reading for the next shift on this nozzle.</p>
  </>;
}

export function Pumps({ workspace, path, refresh }: Props) {
  const { pumps, shifts } = workspace;
  return <Panel title="Pumps & nozzles" actions={<AddPump path={path} refresh={refresh} />}>
    <DataTable headings={["Pump", "Fuel", "Nozzles and meters", "Status", "Action"]} rows={pumps.map(pump => {
      const shift = pumpShift(shifts, pump.id);
      return { id: pump.id, cells: [pump.name, pump.fuelType, <NozzleList pump={pump} path={path} refresh={refresh} locked={!!shift} />,
        shift ? pendingShift(shift) ? "Variance pending" : `On shift · ${shift.staffName}` : "Available",
        <div className="flex flex-wrap items-center gap-1">
          <EditPump key={`${pump.id}:${pump.nozzles?.length}`} pump={pump} path={path} refresh={refresh} locked={!!shift} />
          {!shift && <RecordActions path={path} kind="pump" id={pump.id} title={pump.name} refresh={refresh} />}
        </div>] };
    })} empty="No pumps added yet." />
    {pumps.some(pump => pumpShift(shifts, pump.id)) &&
      <p className="mt-3 text-sm text-muted-foreground">Nozzles on a pump with an open shift can be changed once the shift is closed.</p>}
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
  const { staff, clocks, shifts } = workspace;
  const rows = staff.filter(person => !module || (person.module ?? "Fuel") === module);
  return <Panel title="Staff" actions={<Form label="Add staff" success="Staff member added."
    onSave={async fields => { await write(`${path}/staff`, fields); await refresh(); }}><StaffFields /></Form>}>
    <div className="mb-3 w-48"><Choice label="Module" optional value={module} onChange={setModule}
      options={[{ id: "", name: "All modules" }, ...NamedOptions(staffModules)]} /></div>
    <DataTable empty="Add your first staff member." headings={["Name", "Module", "Phone", "Now", "Action"]}
      rows={rows.map(person => {
        const shift = shifts.find(item => item.employeeId === person.id && !item.endedAt);
        const clock = clocks.find(entry => entry.employeeId === person.id);
        return { id: person.id, cells: [person.name, person.module ?? "Fuel", person.phone || "—",
          shift ? `On shift · ${shift.pumpName}` : clock ? `Clocked in ${dateTime(clock.clockIn)}` : "Off duty",
          <div className="flex flex-wrap items-center gap-1">
            <Form rowAction="edit" trigger={`Edit ${person.name}`} label="Save changes" success="Staff member updated."
              onSave={async fields => { await write(`${path}/maintain/staff/${person.id}/edit`, fields); await refresh(); }}>
              <StaffFields person={person} />
            </Form>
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
