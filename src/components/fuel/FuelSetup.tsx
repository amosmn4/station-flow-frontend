import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Form, ModuleTabs, errorMessage } from "@/components/station/StationControls";
import { Fuel, Pumps, type FuelProps } from "@/components/station/FuelStaff";
import { FuelPrices } from "@/components/station/FuelOverview";
import { RecordActions } from "@/components/station/RecordActions";
import { staffModules, today } from "@/components/station/operations";
import { dayLabel, figure, fuelOrder, fuelWrite, kes, kesLabel, toCents, units, useFuel, useSetup,
  type FuelNozzle, type Setup, type ShiftHours, type StaffMember, type Tank } from "./fuelData";
import { Box, Choices, Figures, FuelDot, Icon, Loading, MoreDetails, Notice, Pill, SumTable, sumOf } from "./FuelUi";
import { usePeriod } from "./Period";
import { ImportPage } from "./ImportPage";
import { useAccess } from "@/components/access/access";

export function FuelSetup(props: FuelProps) {
  const setup = useSetup(props.path);
  const { can } = useAccess();
  const edit = can("setup", "edit");
  if (setup.isLoading) return <Loading what="setup" />;
  if (setup.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(setup.error)}</p>;
  const data = setup.data!;
  return <ModuleTabs scope="setup" tabs={[
    { label: "Shift hours", render: () => <ShiftHoursForm data={data} path={props.path} refresh={props.refresh} edit={edit} /> },
    { label: "Pumps & nozzles", render: () => <fieldset disabled={!edit} className="contents"><Pumps {...props} /></fieldset> },
    { label: "Starting readings", render: () => <StartingReadings data={data} path={props.path} refresh={props.refresh} /> },
    { label: "Tanks", render: () => <Tanks data={data} path={props.path} refresh={props.refresh} /> },
    { label: "Prices", render: () => <fieldset disabled={!edit} className="contents"><FuelPrices {...props} /></fieldset> },
    ...(can("setup", "manage") ? [{ label: "Import history", render: () => <ImportPage path={props.path} refresh={props.refresh} /> }] : []),
    ...(data.legacyOpen > 0 ? [{ label: "Older pump shifts", tone: "amber" as const, render: () => <div className="space-y-4">
      <Notice tone="bad">These shifts were opened pump by pump before the station shift sheet. Close them here, then open a station shift.</Notice>
      <fieldset disabled={!can("shifts", "edit")} className="contents"><Fuel {...props} /></fieldset>
    </div> }] : []),
  ]} />;
}

function ReadingRow({ nozzle, pump, locked: onShift, readOnly, path, refresh }: { nozzle: FuelNozzle; pump: string; locked: boolean; readOnly: boolean; path: string; refresh: () => Promise<unknown> }) {
  const locked = onShift || readOnly;
  const [values, setValues] = useState({ electronic: nozzle.lastMeter ?? "", cash: nozzle.lastCash ?? "", manual: nozzle.lastManual?.toString() ?? "", fuelType: nozzle.fuelType });
  const [busy, setBusy] = useState(false);
  const missing = nozzle.lastMeter == null || nozzle.lastCash == null || nozzle.lastManual == null;
  const changed = values.electronic !== (nozzle.lastMeter ?? "") || values.cash !== (nozzle.lastCash ?? "") || values.manual !== (nozzle.lastManual?.toString() ?? "") || values.fuelType !== nozzle.fuelType;
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) => setValues(current => ({ ...current, [key]: event.target.value }));
  async function save() {
    setBusy(true);
    try {
      await fuelWrite(path, `/nozzles/${nozzle.id}/readings`, values);
      await refresh();
      toast.success(`${pump} ${nozzle.name} readings saved.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return <tr className="border-b last:border-0">
    <td className="px-3 py-2 font-medium">{pump}</td><td className="px-3 py-2">{nozzle.name}</td>
    <td className="px-3 py-1.5"><select aria-label="Fuel" disabled={locked} value={values.fuelType} onChange={set("fuelType")} className="h-9 rounded-md border bg-background px-2 text-sm">
      {fuelOrder.map(type => <option key={type}>{type}</option>)}</select></td>
    <td className="px-3 py-1.5"><Input aria-label={`${pump} ${nozzle.name} electronic`} disabled={locked} inputMode="decimal" className="h-9 w-36 text-right tabular-nums" value={values.electronic} onChange={set("electronic")} /></td>
    <td className="px-3 py-1.5"><Input aria-label={`${pump} ${nozzle.name} cash`} disabled={locked} inputMode="decimal" className="h-9 w-40 text-right tabular-nums" value={values.cash} onChange={set("cash")} /></td>
    <td className="px-3 py-1.5"><Input aria-label={`${pump} ${nozzle.name} manual`} disabled={locked} inputMode="numeric" className="h-9 w-32 text-right tabular-nums" value={values.manual} onChange={set("manual")} /></td>
    <td className="px-3 py-1.5"><div className="flex items-center gap-2">{onShift ? <Pill tone="live">On shift</Pill> : readOnly ? (missing ? <Pill tone="warn">Missing</Pill> : null) : <>
      {missing && <Pill tone="warn">Missing</Pill>}
      <Button size="sm" variant={changed ? "default" : "outline"} disabled={(!changed && !missing) || busy} onClick={save}>{busy ? "Saving…" : "Save"}</Button></>}</div></td>
  </tr>;
}

function StartingReadings({ data, path, refresh }: { data: Setup; path: string; refresh: () => Promise<unknown> }) {
  const edit = useAccess().can("setup", "edit");
  const onShift = new Set(data.shift?.nozzles.map(line => line.pumpId) ?? []);
  const missing = data.pumps.flatMap(pump => pump.nozzles).filter(nozzle => nozzle.lastMeter == null || nozzle.lastCash == null || nozzle.lastManual == null).length;
  return <Box title="Starting readings" icon="speed" flush note="Each closing shift carries these forward. Set them once when a pump is new or its totals were reset.">
    {missing > 0 && <div className="border-b p-4"><Notice>{missing} nozzle{missing > 1 ? "s need" : " needs"} all three readings before a shift can open on {missing > 1 ? "them" : "it"}.</Notice></div>}
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><th className="px-3 py-2">Pump</th><th className="px-3 py-2">Nozzle</th><th className="px-3 py-2">Fuel</th>
        <th className="px-3 py-2">Electronic (L, 2 decimals)</th><th className="px-3 py-2">Cash (KES, 2 decimals)</th><th className="px-3 py-2">Manual (whole litres)</th><th className="px-3 py-2" /></tr></thead>
      <tbody>{data.pumps.flatMap(pump => pump.nozzles.map(nozzle => <ReadingRow key={`${nozzle.id}-${nozzle.lastMeter}-${nozzle.lastCash}-${nozzle.lastManual}`}
        nozzle={nozzle} pump={pump.name} locked={onShift.has(pump.id)} readOnly={!edit} path={path} refresh={refresh} />))}
        {!data.pumps.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Add pumps first.</td></tr>}</tbody>
    </table></div>
  </Box>;
}

function TankForm({ tank, path, refresh, locked }: { tank?: Tank; path: string; refresh: () => Promise<unknown>; locked: boolean }) {
  return <Form label={tank ? "Save tank" : "Add tank"} trigger={tank ? "Edit" : undefined} variant={tank ? "outline" : "default"} disabled={locked}
    success={tank ? "Tank saved." : "Tank added."} onSave={async fields => { await fuelWrite(path, tank ? `/tanks/${tank.id}` : "/tanks", fields); await refresh(); }}>
    <Field label="Tank name" name="name" required maxLength={60} placeholder="Tank 1" defaultValue={tank?.name} />
    {tank ? <p className="self-end pb-2 text-sm"><FuelDot type={tank.fuelType} />{tank.fuelType}</p>
      : <Choices label="Fuel" name="fuelType" options={fuelOrder.map(type => ({ id: type, name: type }))} />}
    <Field label="Capacity (litres)" name="capacity" required inputMode="decimal" defaultValue={tank ? Number(tank.capacity) : ""} />
    <Field label="Stock now (litres, from the last dip)" name="stock" inputMode="decimal" defaultValue={tank ? Number(tank.stock) : ""} />
  </Form>;
}

function hoursBetween(start: string, end: string) {
  const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const minutes = (toMinutes(end) - toMinutes(start) + 1440) % 1440;
  return minutes ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : "";
}

function ShiftHoursForm({ data, path, refresh, edit }: { data: Setup; path: string; refresh: () => Promise<unknown>; edit: boolean }) {
  const [rows, setRows] = useState<ShiftHours[]>(data.settings?.shifts ?? []);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(rows) !== JSON.stringify(data.settings?.shifts ?? []);
  const update = (index: number, next: Partial<ShiftHours>) => setRows(current => current.map((row, at) => at === index ? { ...row, ...next } : row));
  async function save() {
    setBusy(true);
    try {
      await fuelWrite(path, "/settings", { shifts: rows.map(row => ({ ...row, label: row.label.trim() })) });
      await refresh();
      toast.success("Shift hours saved. New shifts will use them.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return <Box title="Shift hours" icon="schedule" flush note="The shifts this station works. Open shift offers these times, so nobody has to type them. A shift that ends after midnight is fine.">
    <fieldset disabled={!edit || busy} className="contents">
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
          <th className="px-4 py-2">Shift name</th><th className="px-4 py-2">Starts</th><th className="px-4 py-2">Ends</th><th className="px-4 py-2">Length</th><th className="px-4 py-2" />
        </tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index} className="border-b last:border-0">
          <td className="px-4 py-2"><Input aria-label={`Shift ${index + 1} name`} className="h-9 max-w-[14rem]" value={row.label} maxLength={40} onChange={event => update(index, { label: event.target.value })} /></td>
          <td className="px-4 py-2"><Input aria-label={`${row.label || "Shift"} starts`} type="time" className="h-9 w-[8.5rem]" value={row.startsAt} onChange={event => update(index, { startsAt: event.target.value })} /></td>
          <td className="px-4 py-2"><Input aria-label={`${row.label || "Shift"} ends`} type="time" className="h-9 w-[8.5rem]" value={row.endsAt} onChange={event => update(index, { endsAt: event.target.value })} /></td>
          <td className="px-4 py-2 tabular-nums text-muted-foreground">{hoursBetween(row.startsAt, row.endsAt)}{row.endsAt <= row.startsAt && row.endsAt !== row.startsAt ? ", ends next day" : ""}</td>
          <td className="px-4 py-2 text-right">{rows.length > 1 && <Button size="sm" variant="ghost" aria-label={`Remove ${row.label || "shift"}`} onClick={() => setRows(current => current.filter((_, at) => at !== index))}><Icon name="delete" size={18} /></Button>}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
        <Button variant="outline" size="sm" disabled={rows.length >= 4} onClick={() => setRows(current => [...current, { label: "", startsAt: current[current.length - 1]?.endsAt ?? "06:00", endsAt: current[0]?.startsAt ?? "18:00" }])}>
          <Icon name="add" size={18} />Add shift</Button>
        {edit && <div className="flex gap-2">
          {changed && <Button variant="ghost" size="sm" onClick={() => setRows(data.settings?.shifts ?? [])}>Undo changes</Button>}
          <Button size="sm" disabled={!changed} onClick={save}><Icon name="check" size={18} />{busy ? "Saving…" : "Save shift hours"}</Button>
        </div>}
      </div>
    </fieldset>
  </Box>;
}

function Tanks({ data, path, refresh }: { data: Setup; path: string; refresh: () => Promise<unknown> }) {
  const locked = !!data.shift;
  const { can } = useAccess();
  async function remove(tank: Tank) {
    if (!window.confirm(`Remove ${tank.name}? Its past dips stay in the shift records.`)) return;
    try { await fuelWrite(path, `/tanks/${tank.id}`, { remove: true }); await refresh(); toast.success(`${tank.name} removed.`); }
    catch (err) { toast.error(errorMessage(err)); }
  }
  return <Box title="Tanks" icon="propane_tank" flush note={locked ? "Tanks can be changed once the open shift is closed." : "Stock is updated by every closing dip and by deliveries."}
    actions={can("setup", "edit") ? <TankForm path={path} refresh={refresh} locked={locked} /> : undefined}>
    <SumTable rows={data.tanks} rowKey={row => row.id} empty="No tanks yet." columns={[
      { label: "Tank", value: row => row.name, show: row => <span className="font-medium">{row.name}</span> },
      { label: "Fuel", value: row => row.fuelType, show: row => <span><FuelDot type={row.fuelType} />{row.fuelType}</span> },
      { label: "Capacity L", numeric: true, value: row => Number(row.capacity), format: figure },
      { label: "Stock L", numeric: true, value: row => Number(row.stock), format: figure },
      { label: "Full", numeric: true, value: row => toCents(row.capacity) ? `${Math.round(toCents(row.stock) / toCents(row.capacity) * 100)}%` : "" },
      { label: "", value: () => "", show: row => <div className="flex justify-end gap-1">{can("setup", "edit") && <TankForm tank={row} path={path} refresh={refresh} locked={locked} />}
        {can("setup", "manage") && <Button size="sm" variant="ghost" disabled={locked} aria-label={`Remove ${row.name}`} onClick={() => remove(row)}><Icon name="delete" size={18} /></Button>}</div> },
    ]} />
  </Box>;
}

type StaffRow = StaffMember & {
  shifts: number; expected: number; charged: number; shortShifts: number; recovered: number; owed: number;
  recent: { day: string; number: number; label: string; expected: number; charged: number }[];
};

function StaffForm({ person, data, path, refresh }: { person?: StaffRow; data: Setup; path: string; refresh: () => Promise<unknown> }) {
  const [module, setModule] = useState(person?.module ?? "Fuel");
  return <Form label={person ? "Save" : "Add staff"} trigger={person ? "Edit" : undefined} variant={person ? "outline" : "default"} reset={false}
    success={person ? "Staff member saved." : "Staff member added."} onSave={async fields => {
      const pumpIds = data.pumps.filter(pump => fields[`pump_${pump.id}`]).map(pump => pump.id);
      await fuelWrite(path, person ? `/staff/${person.id}` : "/staff", { ...fields, pumpIds });
      await refresh();
    }}>
    <Field label="Full name" name="name" required maxLength={120} defaultValue={person?.name} />
    <Field label="Phone" name="phone" type="tel" maxLength={60} placeholder="0712 345 678" defaultValue={person?.phone ?? ""} />
    <Choices label="Works in" name="module" value={module} onChange={setModule} options={staffModules.map(name => ({ id: name, name }))} />
    {module === "Fuel" && <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-medium">Usual pumps (picked for them when a shift opens)</legend>
      <div className="flex flex-wrap gap-2">{data.pumps.map(pump => <label key={pump.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
        <input type="checkbox" name={`pump_${pump.id}`} value="1" defaultChecked={person?.pumpIds.includes(pump.id)} />{pump.name}</label>)}
        {!data.pumps.length && <span className="text-sm text-muted-foreground">No pumps yet.</span>}</div></fieldset>}
    <MoreDetails hint="staff number, national ID" open={!!(person?.staffNo || person?.nationalId)}>
      <Field label="Staff number" name="staffNo" maxLength={40} placeholder="ST-014" defaultValue={person?.staffNo ?? ""} />
      <Field label="National ID number" name="nationalId" inputMode="numeric" maxLength={9} defaultValue={person?.nationalId ?? ""} />
    </MoreDetails>
  </Form>;
}

function RecoveryForm({ person, path, refresh }: { person: StaffRow; path: string; refresh: () => Promise<unknown> }) {
  return <Form label="Record repayment" trigger="Repayment" variant="outline" success="Repayment recorded."
    onSave={async fields => { await fuelWrite(path, `/staff/${person.id}/recoveries`, fields); await refresh(); }}>
    <p className="text-sm sm:col-span-2">{person.name} owes <b>KES {kes(person.owed)}</b>.</p>
    <Field label="Amount (KES)" name="amount" required inputMode="decimal" />
    <Field label="Date" name="day" type="date" max={today()} defaultValue={today()} />
    <div className="sm:col-span-2"><Field label="Note" name="note" maxLength={190} placeholder="Deducted from salary" /></div>
  </Form>;
}

export function StaffPage({ path, refresh }: Pick<FuelProps, "path" | "refresh">) {
  const { from, to, label } = usePeriod();
  const setup = useSetup(path);
  const list = useFuel<{ staff: StaffRow[] }>(path, "/staff", from, to);
  const [open, setOpen] = useState("");
  const { can } = useAccess();
  if (setup.isLoading || list.isLoading) return <Loading what="staff" />;
  if (list.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(list.error)}</p>;
  const data = setup.data!;
  const rows = list.data?.staff ?? [];
  const pumpName = (id: string) => data.pumps.find(pump => pump.id === id)?.name ?? "";
  const person = rows.find(row => row.id === open);
  return <div className="space-y-5">
    <Figures items={[
      { label: "Staff", value: rows.length, note: `${rows.filter(row => row.module === "Fuel").length} in fuel` },
      { label: `Shifts worked, ${label}`, value: sumOf<StaffRow>(row => row.shifts)(rows) },
      { label: `Charged, ${label}`, value: kesLabel(sumOf<StaffRow>(row => row.charged)(rows)), note: `Recovered ${kesLabel(sumOf<StaffRow>(row => row.recovered)(rows))}` },
      { label: "Owed by staff today", value: kesLabel(sumOf<StaffRow>(row => Math.max(row.owed, 0))(rows)), bad: rows.some(row => row.owed > 0) },
    ]} />
    <Box title="Staff" icon="groups" flush note="Click a person to see their recent shifts." actions={can("staff", "edit") ? <StaffForm data={data} path={path} refresh={refresh} /> : undefined}>
      <SumTable rows={rows} rowKey={row => row.id} onRow={row => setOpen(open === row.id ? "" : row.id)} empty="Add your first staff member."
        exportName={`staff-${from}-${to}`} exportTitle={`Staff, ${label}`} columns={[
          { label: "Name", value: row => row.name, show: row => <span className="font-medium">{row.name}</span> },
          { label: "Staff no.", value: row => row.staffNo ?? "" },
          { label: "National ID", value: row => row.nationalId ?? "" },
          { label: "Phone", value: row => row.phone ?? "" },
          { label: "Works in", value: row => row.module },
          { label: "Usual pumps", value: row => row.pumpIds.map(pumpName).join(", ") },
          { label: "Shifts", numeric: true, value: row => row.shifts },
          { label: "Charged KES", numeric: true, value: row => units(row.charged), format: figure, total: l => units(sumOf<StaffRow>(row => row.charged)(l)) },
          { label: "Owes KES", numeric: true, value: row => units(row.owed), total: l => units(sumOf<StaffRow>(row => row.owed)(l)), format: figure,
            show: row => row.owed > 0 ? <span className="font-semibold text-destructive">{kes(row.owed)}</span> : <span className="text-muted-foreground">0.00</span> },
          { label: "", value: () => "", show: row => <div className="flex justify-end gap-1" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
            {can("staff", "edit") && <StaffForm person={row} data={data} path={path} refresh={refresh} />}
            {can("staff", "edit") && row.owed > 0 && <RecoveryForm person={row} path={path} refresh={refresh} />}
            {can("staff", "manage") && <RecordActions path={path} kind="staff" id={row.id} title={row.name} refresh={refresh} />}
          </div> },
        ]} />
    </Box>
    {person && <Box title={`${person.name}, recent shifts`} icon="history" flush>
      <SumTable rows={person.recent} rowKey={row => `${row.number}`} empty="No shifts closed yet." columns={[
        { label: "Shift", value: row => `#${row.number} ${row.label}` }, { label: "Date", value: row => dayLabel(row.day) },
        { label: "Takings KES", numeric: true, value: row => units(row.expected), format: figure },
        { label: "Charged KES", numeric: true, value: row => units(row.charged), show: row => row.charged ? <span className="text-destructive">{kes(row.charged)}</span> : <Pill tone="ok">Balanced</Pill> },
      ]} />
    </Box>}
  </div>;
}
