import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage, selectClass } from "@/components/station/StationControls";
import { today } from "@/components/station/operations";
import { dayLabel, decimalText, fuelOrder, fuelShort, fuelWrite, timeLabel, useSetup, wholeNumber, type Setup } from "./fuelData";
import { Box, FuelDot, Icon, Loading, Notice } from "./FuelUi";

export type FuelPageProps = { path: string; base: string; refresh: () => Promise<unknown>; station?: string };
type CrewRow = { employeeId: string; pumpIds: string[] };
const defaultShifts = [{ label: "Day", startsAt: "06:00", endsAt: "18:00" }, { label: "Night", startsAt: "18:00", endsAt: "06:00" }];

export function OpenShiftPage({ path, base, refresh }: FuelPageProps) {
  const setup = useSetup(path);
  if (setup.isLoading) return <Loading what="pumps and staff" />;
  if (setup.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(setup.error)}</p>;
  const data = setup.data!;
  if (data.shift) return <Notice tone="bad"><b>Shift #{data.shift.number} is still open.</b> It started {dayLabel(data.shift.day)} at {timeLabel(data.shift.startsAt)} with{" "}
    {data.shift.crew.map(member => member.name).join(", ")}. Close it and balance every attendant to 0.00 before opening the next shift.
    <div className="mt-3"><Button asChild size="sm"><Link to={`${base}/close-shift`}><Icon name="fact_check" size={18} />Go to close shift</Link></Button></div>
  </Notice>;
  if (data.legacyOpen) return <Notice tone="bad">Older pump shifts are still open from before this update. Close them under{" "}
    <Link className="font-semibold underline" to={`${base}/fuel-setup`}>Pumps, tanks &amp; prices</Link>, Older pump shifts, then come back here.</Notice>;
  return <OpenForm data={data} path={path} base={base} refresh={refresh} />;
}

function OpenForm({ data, path, base, refresh }: { data: Setup } & FuelPageProps) {
  const navigate = useNavigate();
  const plan = data.settings?.shifts?.length ? data.settings.shifts : defaultShifts;
  const presets: Record<string, [string, string]> = Object.fromEntries(plan.map(item => [item.label, [item.startsAt, item.endsAt]]));
  const after = data.last ? plan.findIndex(item => item.label === data.last!.label) : -1;
  const next = after >= 0 && after < plan.length - 1 ? plan[after + 1] : plan[0];
  const [day, setDay] = useState(after >= 0 && after < plan.length - 1 && data.last ? data.last.day : today());
  const [label, setLabel] = useState(next.label);
  const [times, setTimes] = useState<[string, string]>([next.startsAt, next.endsAt]);
  const [crew, setCrew] = useState<CrewRow[]>([{ employeeId: "", pumpIds: [] }]);
  const currentPrice = (type: string) => data.prices.find(price => price.fuelType === type)?.price;
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(fuelOrder.map(type => [type, currentPrice(type) ? (currentPrice(type)! / 100).toFixed(2) : ""])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pricesWanted, setPricesOpen] = useState(false);
  const fuelStaff = data.staff.filter(person => person.module === "Fuel");
  const owner = new Map<string, number>();
  crew.forEach((row, index) => row.pumpIds.forEach(id => owner.set(id, index)));
  const chosen = data.pumps.filter(pump => owner.has(pump.id));
  const types = fuelOrder.filter(type => chosen.some(pump => pump.nozzles.some(nozzle => nozzle.fuelType === type)));
  const unready = chosen.flatMap(pump => pump.nozzles.filter(nozzle => nozzle.lastMeter == null || nozzle.lastCash == null || nozzle.lastManual == null).map(nozzle => `${pump.name} ${nozzle.name}`));
  const shownTypes = types.length ? types : fuelOrder.filter(type => currentPrice(type));
  const pricesOpen = pricesWanted || shownTypes.some(type => !(Number(prices[type]) > 0));
  const staffName = (id: string) => data.staff.find(person => person.id === id)?.name ?? "";

  function update(index: number, next: Partial<CrewRow>) {
    setCrew(rows => rows.map((row, at) => at === index ? { ...row, ...next } : row));
    setError("");
  }
  function pickPerson(index: number, employeeId: string) {
    const taken = new Set(crew.flatMap((row, at) => at === index ? [] : row.pumpIds));
    const usual = data.staff.find(person => person.id === employeeId)?.pumpIds ?? [];
    update(index, { employeeId, pumpIds: usual.filter(id => !taken.has(id)) });
  }
  function togglePump(index: number, pumpId: string) {
    const row = crew[index];
    update(index, { pumpIds: row.pumpIds.includes(pumpId) ? row.pumpIds.filter(id => id !== pumpId) : [...row.pumpIds, pumpId] });
  }
  async function open() {
    const rows = crew.filter(row => row.employeeId || row.pumpIds.length);
    const problem = !rows.length ? "Choose at least one attendant and their pumps."
      : rows.some(row => !row.employeeId) ? "Some pumps have no attendant. Choose one or untick the pumps."
      : rows.some(row => !row.pumpIds.length) ? `${staffName(rows.find(row => !row.pumpIds.length)!.employeeId)} has no pump.`
      : unready.length ? `Set the starting readings for ${unready.join(", ")} under Pumps, tanks & prices.`
      : types.some(type => !(Number(prices[type]) > 0)) ? "Every fuel on these pumps needs a price per litre." : "";
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      const shift = await fuelWrite<{ number: number }>(path, "/shifts", { day, label, startsAt: times[0], endsAt: times[1], crew: rows,
        prices: Object.fromEntries(types.map(type => [type, prices[type]])) });
      await refresh();
      toast.success(`Shift #${shift.number} is open.`);
      navigate(`${base}/fuel`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!data.pumps.length || !fuelStaff.length) return <Notice>Add {!data.pumps.length ? "pumps" : ""}{!data.pumps.length && !fuelStaff.length ? " and " : ""}{!fuelStaff.length ? "fuel staff" : ""} first.{" "}
    <Link className="font-semibold underline" to={`${base}/${data.pumps.length ? "staff" : "fuel-setup"}`}>Go there now</Link>.</Notice>;

  return <div className="space-y-4">
    <Box title="Shift time" icon="schedule">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2"><Label htmlFor="shift-day">Date</Label><Input id="shift-day" type="date" value={day} max={today()} onChange={event => setDay(event.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="shift-label">Shift</Label>
          <select id="shift-label" className={selectClass} value={label} onChange={event => { setLabel(event.target.value); if (presets[event.target.value]) setTimes(presets[event.target.value]); }}>
            {plan.map(item => <option key={item.label} value={item.label}>{item.label}, {item.startsAt} to {item.endsAt}</option>)}
            {!presets.Custom && <option value="Custom">Custom times</option>}
          </select></div>
        <div className="space-y-2"><Label htmlFor="shift-start">Starts</Label><Input id="shift-start" type="time" value={times[0]} onChange={event => setTimes([event.target.value, times[1]])} /></div>
        <div className="space-y-2"><Label htmlFor="shift-end">Ends</Label><Input id="shift-end" type="time" value={times[1]} onChange={event => setTimes([times[0], event.target.value])} /></div>
      </div>
    </Box>

    <Box title="Attendants and pumps" icon="group" note="Choose an attendant, then tick every pump they will run. A pump can only be with one attendant." flush>
      {crew.map((row, index) => {
        const first = staffName(row.employeeId).split(" ")[0];
        const missing = !!row.employeeId && !row.pumpIds.length;
        return <div key={index} className={`grid gap-4 border-b px-4 py-4 border-l-4 last:border-b-0 md:grid-cols-[minmax(12rem,15rem)_1fr_auto] ${missing ? "border-l-amber-500" : "border-l-transparent"}`}>
          <div className="space-y-1.5"><Label htmlFor={`crew-${index}`} className="text-xs font-semibold">1. Attendant</Label>
            <select id={`crew-${index}`} className={selectClass} value={row.employeeId} onChange={event => pickPerson(index, event.target.value)}>
              <option value="">Choose attendant</option>
              {fuelStaff.filter(person => person.id === row.employeeId || !crew.some(other => other.employeeId === person.id))
                .map(person => <option key={person.id} value={person.id}>{person.name}{person.staffNo ? ` (${person.staffNo})` : ""}</option>)}
            </select></div>
          <div className="space-y-1.5">
            <p id={`pumps-${index}`} className={`text-xs font-semibold ${row.employeeId ? "" : "text-muted-foreground"}`}>
              2. {row.employeeId ? `Tick the pumps ${first} will run` : "Pumps (choose the attendant first)"}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`pumps-${index}`}>
              {data.pumps.map(pump => {
                const mine = row.pumpIds.includes(pump.id);
                const other = owner.has(pump.id) && owner.get(pump.id) !== index;
                return <button key={pump.id} type="button" disabled={other || !row.employeeId} role="checkbox" aria-checked={mine} onClick={() => togglePump(index, pump.id)}
                  className={`flex min-h-[48px] min-w-[8.5rem] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${mine ? "border-primary bg-muted ring-1 ring-primary text-foreground" : "bg-card hover:border-muted-foreground"}`}>
                  <Icon name={mine ? "check_box" : "check_box_outline_blank"} size={22} className={mine ? "text-primary" : "text-muted-foreground"} />
                  <span>{pump.name}<span className="block text-[11px] font-medium text-muted-foreground">
                    {other ? `With ${staffName(crew[owner.get(pump.id)!].employeeId).split(" ")[0]}` : pump.nozzles.map(nozzle => fuelShort[nozzle.fuelType] ?? nozzle.fuelType).join(", ") || "No nozzles"}</span></span>
                </button>;
              })}
            </div>
            {missing && <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"><Icon name="arrow_upward" size={16} />Tick at least one pump for {first}.</p>}
            {row.pumpIds.length > 0 && <p className="text-xs text-muted-foreground">{first} has {row.pumpIds.length} pump{row.pumpIds.length === 1 ? "" : "s"}: {data.pumps.filter(pump => row.pumpIds.includes(pump.id)).map(pump => pump.name).join(", ")}.</p>}
          </div>
          {crew.length > 1 ? <Button variant="ghost" size="icon" aria-label="Remove attendant" onClick={() => setCrew(rows => rows.filter((_, at) => at !== index))}><Icon name="delete" /></Button> : <span />}
        </div>;
      })}
      <div className="border-t px-4 py-3"><Button variant="outline" size="sm" disabled={crew.length >= fuelStaff.length}
        onClick={() => setCrew(rows => [...rows, { employeeId: "", pumpIds: [] }])}><Icon name="person_add" size={18} />Add attendant</Button></div>
    </Box>

    <Box title="Opening readings" icon="speed" flush note={data.last ? `Carried over from shift #${data.last.number} closing. They cannot be changed here.` : "From the readings set under Pumps, tanks & prices."}>
      {chosen.length ? <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
          <th className="px-3 py-2">Pump</th><th className="px-3 py-2">Nozzle</th><th className="px-3 py-2">Fuel</th>
          <th className="px-3 py-2 text-right">Electronic<span className="block font-normal">litres, 2 decimals</span></th>
          <th className="px-3 py-2 text-right">Cash<span className="block font-normal">KES, 2 decimals</span></th>
          <th className="px-3 py-2 text-right">Manual<span className="block font-normal">litres, whole number</span></th>
        </tr></thead>
        <tbody>{chosen.flatMap(pump => pump.nozzles.map((nozzle, index) => <tr key={nozzle.id} className={index === 0 ? "border-t-2" : "border-t"}>
          {index === 0 && <th rowSpan={pump.nozzles.length} className="bg-muted/30 px-3 py-2 text-left align-top"><span className="block">{pump.name}</span>
            <span className="text-xs font-normal text-muted-foreground">{staffName(crew[owner.get(pump.id)!].employeeId)}</span></th>}
          <td className="px-3 py-2">{nozzle.name}</td><td className="px-3 py-2"><FuelDot type={nozzle.fuelType} />{fuelShort[nozzle.fuelType] ?? nozzle.fuelType}</td>
          {nozzle.lastMeter == null || nozzle.lastCash == null || nozzle.lastManual == null
            ? <td colSpan={3} className="px-3 py-2 text-right text-destructive">Starting readings not set</td>
            : <><td className="px-3 py-2 text-right tabular-nums">{decimalText(nozzle.lastMeter)}</td><td className="px-3 py-2 text-right tabular-nums">{decimalText(nozzle.lastCash)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{wholeNumber(nozzle.lastManual)}</td></>}
        </tr>))}</tbody>
      </table></div> : <p className="p-4 text-sm text-muted-foreground">Pick pumps above and their opening readings show here.</p>}
    </Box>
    <section className="rounded-xl border bg-card px-4 py-3">
      {pricesOpen ? <div className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-[15px] font-semibold"><Icon name="sell" className="text-primary" />Price per litre</h2>
          <span className="text-sm text-muted-foreground">Kept for the record. Sales are worked out from the pump readings.</span></div>
        <div className="grid gap-3 sm:grid-cols-3">{shownTypes.map(type => <div key={type} className="space-y-1">
          <Label htmlFor={`price-${type}`}><FuelDot type={type} />{type}, KES</Label>
          <Input id={`price-${type}`} inputMode="decimal" value={prices[type] ?? ""} onChange={event => { setPricesOpen(true); setPrices({ ...prices, [type]: event.target.value.replace(/[^\d.]/g, "") }); }} />
        </div>)}</div>
      </div> : <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <span className="flex items-center gap-2 font-semibold"><Icon name="sell" className="text-primary" />Prices per litre</span>
        {shownTypes.map(type => <span key={type} className="tabular-nums"><FuelDot type={type} />{type} <b>KES {prices[type]}</b></span>)}
        {!shownTypes.length && <span className="text-muted-foreground">Pick pumps and their fuel prices show here.</span>}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setPricesOpen(true)}><Icon name="edit" size={18} />Change prices</Button>
      </div>}
    </section>

    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
      <p className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`} role={error ? "alert" : undefined}>
        {error || `${chosen.length} pump${chosen.length === 1 ? "" : "s"} and ${crew.filter(row => row.employeeId).length} attendant${crew.filter(row => row.employeeId).length === 1 ? "" : "s"} selected.`}</p>
      <Button onClick={open} disabled={busy}><Icon name="play_circle" size={18} />{busy ? "Opening…" : "Open shift"}</Button>
    </div>
  </div>;
}
