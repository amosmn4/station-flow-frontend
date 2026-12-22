import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/components/station/StationControls";
import { dayLabel, decimalText, evaluateSheet, expenseCategories, fuelOrder, fuelShort, fuelWrite, kes, litres, sheetFrom, timeLabel, useSetup, wholeNumber,
  type Evaluation, type OpenShift, type Setup, type Sheet } from "./fuelData";
import { FuelDot, Icon, Loading, Notice, Pill } from "./FuelUi";
import { OpenShiftPage, type FuelPageProps } from "./OpenShiftPage";

const cellInput = "h-full min-h-[40px] w-full border-0 bg-transparent px-2.5 pb-1.5 pt-0.5 text-right text-[15px] font-medium tabular-nums text-foreground placeholder:text-muted-foreground/40 focus:bg-blue-500/10 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-primary";
const textInput = cellInput.replace("text-right", "text-left").replace("text-[15px]", "text-sm");
const th = "whitespace-nowrap border-b border-r bg-muted/40 px-2.5 py-2 text-left align-bottom text-xs font-semibold text-muted-foreground last:border-r-0";
const td = "border-b border-r px-2.5 py-2 last:border-r-0";
const out = `${td} bg-muted/30 text-right font-semibold tabular-nums`;
const inCell = "border-b border-r bg-background p-0 last:border-r-0";

function Cell({ grid, row, col, bad, ...props }: InputHTMLAttributes<HTMLInputElement> & { grid: string; row: number; col: number; bad?: boolean }) {
  return <input data-grid={grid} data-row={row} data-col={col} autoComplete="off" aria-invalid={bad || undefined} {...props}
    className={`${props.className ?? cellInput} ${bad ? "bg-destructive/10 outline outline-2 -outline-offset-2 outline-destructive" : ""}`} />;
}

function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  const grid = target.dataset.grid;
  if (!grid) return;
  const row = Number(target.dataset.row), col = Number(target.dataset.col);
  const find = (r: number, c: number) => document.querySelector<HTMLInputElement>(`[data-grid="${grid}"][data-row="${r}"][data-col="${c}"]`);
  const next = event.key === "Enter" ? find(row, col + 1) ?? find(row + 1, 0) : event.key === "ArrowDown" ? find(row + 1, col) : event.key === "ArrowUp" ? find(row - 1, col) : null;
  if (next) { event.preventDefault(); next.focus(); next.select(); }
}

const decimalOnly = (value: string) => value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
const digitsOnly = (value: string) => value.replace(/\D/g, "");

function Section({ id, number, title, note, children }: { id: string; number: number; title: string; note: string; children: ReactNode }) {
  return <section id={id} className="scroll-mt-16 space-y-3">
    <div><h2 className="flex items-center gap-2.5 text-lg font-semibold"><span className="grid h-6 w-6 place-items-center rounded-full bg-foreground text-xs text-background">{number}</span>{title}</h2>
      <p className="ml-[34px] mt-0.5 max-w-3xl text-sm text-muted-foreground">{note}</p></div>
    {children}
  </section>;
}

function Money({ value, waiting }: { value: number; waiting?: boolean }) {
  if (waiting || !Number.isFinite(value)) return <span className="font-normal text-muted-foreground">Waiting</span>;
  return <>{kes(value)}</>;
}

function Difference({ value }: { value: number }) {
  if (!Number.isFinite(value)) return <span className="text-muted-foreground">Waiting</span>;
  if (value === 0) return <Pill tone="ok">0.00</Pill>;
  return <span className={value < 0 ? "font-semibold text-destructive" : "font-semibold text-blue-700 dark:text-blue-300"}>{value < 0 ? "Short " : "Over "}{kes(Math.abs(value))}</span>;
}

export function ShiftPage(props: FuelPageProps) {
  const setup = useSetup(props.path);
  if (setup.isLoading) return <Loading what="the shift" />;
  return setup.data?.shift ? <CloseShiftPage {...props} /> : <OpenShiftPage {...props} />;
}

export function CloseShiftPage({ path, base, refresh }: FuelPageProps) {
  const setup = useSetup(path);
  if (setup.isLoading) return <Loading what="the open shift" />;
  if (setup.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(setup.error)}</p>;
  const data = setup.data!;
  if (!data.shift) return <Notice>No shift is open.{data.last ? ` Shift #${data.last.number} closed balanced.` : ""}
    <div className="mt-3"><Button asChild size="sm"><Link to={`${base}/open-shift`}><Icon name="play_circle" size={18} />Open a shift</Link></Button></div></Notice>;
  return <ClosingSheet key={data.shift.id} data={data} shift={data.shift} path={path} base={base} refresh={refresh} />;
}

function ClosingSheet({ data, shift, path, base, refresh }: { data: Setup; shift: OpenShift } & FuelPageProps) {
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<Sheet>(() => sheetFrom(shift.draft));
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = useRef(true);
  const result = useMemo(() => evaluateSheet(shift, data.tanks, data.clients, sheet), [shift, data.tanks, data.clients, sheet]);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaved("saving");
    const timer = setTimeout(() => {
      fuelWrite(path, `/shifts/${shift.id}/draft`, { sheet }).then(() => setSaved("saved"), () => setSaved("failed"));
    }, 900);
    return () => clearTimeout(timer);
  }, [sheet, path, shift.id]);

  const set = (change: (draft: Sheet) => void) => setSheet(current => { const next: Sheet = structuredClone(current); change(next); return next; });
  const reading = (nozzleId: string, key: "e" | "c" | "m", value: string) => set(draft => { draft.readings[nozzleId] = { e: "", c: "", m: "", ...draft.readings[nozzleId], [key]: value }; });
  const dip = (tankId: string, key: "cm" | "stock", value: string) => set(draft => { draft.dips[tankId] = { cm: "", stock: "", ...draft.dips[tankId], [key]: value }; });
  const pay = (employeeId: string, key: keyof Sheet["settlements"][string], value: string) =>
    set(draft => { draft.settlements[employeeId] = { cash: "", mpesa: "", bank: "", discount: "", charged: "", ...draft.settlements[employeeId], [key]: value }; });

  async function close() {
    setBusy(true);
    setError("");
    try {
      await fuelWrite(path, `/shifts/${shift.id}/close`, { sheet });
      await refresh();
      toast.success(`Shift #${shift.number} closed and balanced. You can open the next shift.`);
      navigate(`${base}/fuel`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const ready = result.issues.length === 0;
  const done = [
    !result.missing && result.rows.every(row => !row.error.e && !row.error.c && !row.error.m),
    result.tankRows.every(row => row.ok),
    Object.values(result.fuel).every(row => row.ready),
    result.settlements.every(row => row.variance === 0) && result.invoiceRows.every(row => row.ok) && result.adjustmentRows.every(row => row.ok),
    ready,
  ];
  const jumps = ["Pump readings", "Tank dips", "Stock check", "Money", "Close"];
  const firstOpen = done.slice(0, 4).findIndex(item => !item);
  function goTo(index: number, focus = false) {
    const section = document.getElementById(`close-${index + 1}`);
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!focus || !section) return;
    window.setTimeout(() => {
      const target = section.querySelector<HTMLInputElement>("input[aria-invalid='true']")
        ?? [...section.querySelectorAll<HTMLInputElement>("input[data-grid]")].find(input => !input.value && !input.disabled);
      target?.focus();
    }, 450);
  }

  return <div className="space-y-6" onKeyDown={moveFocus}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">Shift #{shift.number}, {shift.label.toLowerCase()} · {dayLabel(shift.day)}, {timeLabel(shift.startsAt)} to {timeLabel(shift.endsAt)} ·{" "}
        {shift.crew.map(member => member.name).join(", ")}</p>
      <span className="text-xs text-muted-foreground" aria-live="polite">{saved === "saving" ? "Saving draft…" : saved === "saved" ? "Draft saved" : saved === "failed" ? "Draft not saved. Check your connection." : "Changes save as you type"}</span>
    </div>

    <nav className="sticky top-14 z-10 -mx-1 flex gap-2 overflow-x-auto bg-background px-1 py-2 xl:hidden" aria-label="Closing sections">
      {jumps.map((label, index) => <a key={label} href={`#close-${index + 1}`} onClick={event => { event.preventDefault(); goTo(index); }}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm font-medium hover:border-muted-foreground">
        <Icon name={done[index] ? "check_circle" : "radio_button_unchecked"} size={17} className={done[index] ? "text-primary" : "text-muted-foreground"} />{label}</a>)}
    </nav>

    <div className="xl:grid xl:grid-cols-[11.5rem_minmax(0,1fr)] xl:gap-6">
    <aside className="hidden xl:block"><nav className="sticky top-[4.5rem] space-y-0.5" aria-label="Closing sections">
      {jumps.map((label, index) => <a key={label} href={`#close-${index + 1}`} onClick={event => { event.preventDefault(); goTo(index); }}
        className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium hover:bg-muted">
        <Icon name={done[index] ? "check_circle" : index === firstOpen ? "error" : "radio_button_unchecked"} size={18}
          className={done[index] ? "text-primary" : index === firstOpen ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"} />{label}</a>)}
      <p className="px-2.5 pt-3 text-xs text-muted-foreground">{done.slice(0, 4).filter(Boolean).length} of 4 parts done</p>
    </nav></aside>
    <div className="min-w-0 space-y-6">

    <Section id="close-1" number={1} title="Pump readings" note="Read the three totals on each nozzle and type the closing figure. The small grey figure in each box is the opening reading.">
      <ReadingsGrid shift={shift} result={result} sheet={sheet} onChange={reading} />
    </Section>

    <Section id="close-2" number={2} title="Tank dips" note="Dip each tank, read the litres off the tank calibration chart and enter both. Deliveries recorded in Purchases during this shift show under Received.">
      {data.tanks.length ? <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full border-separate border-spacing-0 text-sm">
        <thead><tr><th className={th}>Tank</th><th className={th}>Fuel</th><th className={`${th} text-right`}>Opening stock<span className="block font-normal">litres</span></th>
          <th className={`${th} text-right`}>Received<span className="block font-normal">litres</span></th><th className={`${th} text-right`}>Dip<span className="block font-normal">cm</span></th>
          <th className={`${th} text-right`}>Actual stock<span className="block font-normal">litres, from chart</span></th><th className={`${th} text-right`}>Left the tank<span className="block font-normal">litres</span></th></tr></thead>
        <tbody>{result.tankRows.map((row, index) => <tr key={row.tank.id}>
          <th className={`${td} bg-muted/30 text-left`}><span className="block">{row.tank.name}</span><span className="text-xs font-normal text-muted-foreground">{decimalText(row.tank.capacity, 0)} L</span></th>
          <td className={`${td} whitespace-nowrap`}><FuelDot type={row.tank.fuelType} />{row.tank.fuelType}</td>
          <td className={out}>{litres(row.opening)}</td><td className={out}>{litres(row.received)}</td>
          <td className={`${inCell} min-w-[90px]`}><Cell grid="tanks" row={index} col={0} inputMode="decimal" placeholder="0.0" aria-label={`${row.tank.name} dip in centimetres`}
            value={sheet.dips[row.tank.id]?.cm ?? ""} onChange={event => dip(row.tank.id, "cm", decimalOnly(event.target.value))} /></td>
          <td className={`${inCell} min-w-[140px]`}><Cell grid="tanks" row={index} col={1} inputMode="decimal" placeholder="0.00" bad={row.over} aria-label={`${row.tank.name} actual stock in litres`}
            value={sheet.dips[row.tank.id]?.stock ?? ""} onChange={event => dip(row.tank.id, "stock", decimalOnly(event.target.value))} /></td>
          <td className={out}>{row.ok ? litres(row.sold) : ""}</td>
        </tr>)}</tbody>
      </table></div> : <Notice>No tanks are set up, so there is no stock check. Add tanks under <Link className="font-semibold underline" to={`${base}/fuel-setup`}>Pumps, tanks &amp; prices</Link>.</Notice>}
    </Section>

    <Section id="close-3" number={3} title="Stock check" note="Worked out for you. What left the tanks is compared with what the pumps sold, less fuel put back in the tank.">
      <StockCheck result={result} shift={shift} />
    </Section>

    <Section id="close-4" number={4} title="Money" note="Fleet invoices and fuel that was not sold first, then what each attendant hands in. Every attendant must come to 0.00.">
      <div className="space-y-3">
        <div className="rounded-xl border bg-card"><h3 className="px-4 pb-1 pt-3 text-sm font-semibold">Sales by fuel type <span className="font-normal text-muted-foreground">from the cash readings</span></h3>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="px-4 py-2">Fuel</th><th className="px-4 py-2 text-right">Litres sold</th><th className="px-4 py-2 text-right">KES per litre<span className="block font-normal">cash ÷ litres</span></th><th className="px-4 py-2 text-right">Amount KES</th><th className="px-4 py-2">Status</th></tr></thead>
            <tbody>{fuelOrder.filter(type => shift.nozzles.some(line => line.fuelType === type)).map(type => {
              const row = result.fuel[type];
              return <tr key={type} className="border-b last:border-0"><td className="px-4 py-2"><FuelDot type={type} />{type}</td>
                <td className="px-4 py-2 text-right tabular-nums">{litres(row.litres)}</td><td className="px-4 py-2 text-right tabular-nums">{Number.isFinite(result.rate(type)) ? kes(Math.round(result.rate(type) * 100)) : ""}</td>
                <td className="px-4 py-2 text-right font-semibold tabular-nums">{kes(row.amount)}</td><td className="px-4 py-2">{row.done ? <Pill tone="ok">Complete</Pill> : <Pill>Readings missing</Pill>}</td></tr>;
            })}</tbody>
            <tfoot><tr className="border-t bg-muted/40 font-semibold"><td className="px-4 py-2">Total</td><td className="px-4 py-2 text-right tabular-nums">{litres(result.totals.litres)}</td><td />
              <td className="px-4 py-2 text-right tabular-nums">{kes(result.totals.amount)}</td><td /></tr></tfoot></table></div></div>

        <LinesTable title="Fleet invoices" note="fuel given on credit to fleet clients" addLabel="Add invoice" empty="No fleet invoices this shift."
          onAdd={() => set(draft => { draft.invoices.push({ employeeId: shift.crew[0]?.employeeId ?? "", vehicle: "", fuelType: shift.nozzles[0]?.fuelType ?? "Diesel", litres: "" }); })}
          headings={["Attendant", "Vehicle reg", "Client", "Fuel", "Litres", "Value KES", ""]}>
          {sheet.invoices.map((line, index) => <tr key={index}>
            <td className={inCell}><select aria-label="Attendant" className={textInput} value={line.employeeId} onChange={event => set(draft => { draft.invoices[index].employeeId = event.target.value; })}>
              {shift.crew.map(member => <option key={member.employeeId} value={member.employeeId}>{member.name}</option>)}</select></td>
            <td className={`${inCell} min-w-[130px]`}><Cell grid="invoices" row={index} col={0} className={textInput} list="fleet-vehicles" placeholder="KDA 123A" aria-label="Vehicle registration"
              value={line.vehicle} onChange={event => set(draft => { draft.invoices[index].vehicle = event.target.value.toUpperCase(); })} /></td>
            <td className={td}>{result.invoiceRows[index]?.client?.name ?? (line.vehicle ? <span className="text-destructive">Not a fleet vehicle</span> : <span className="text-muted-foreground">Type the reg</span>)}</td>
            <td className={inCell}><select aria-label="Fuel" className={textInput} value={line.fuelType} onChange={event => set(draft => { draft.invoices[index].fuelType = event.target.value; })}>
              {fuelOrder.map(type => <option key={type} value={type}>{type}</option>)}</select></td>
            <td className={`${inCell} min-w-[100px]`}><Cell grid="invoices" row={index} col={1} inputMode="decimal" placeholder="0.00" aria-label="Litres"
              value={line.litres} onChange={event => set(draft => { draft.invoices[index].litres = decimalOnly(event.target.value); })} /></td>
            <td className={out}>{kes(result.invoiceRows[index]?.value ?? 0)}</td>
            <td className={td}><Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove invoice" onClick={() => set(draft => { draft.invoices.splice(index, 1); })}><Icon name="delete" size={18} /></Button></td>
          </tr>)}
        </LinesTable>
        <datalist id="fleet-vehicles">{data.clients.flatMap(client => (client.vehicles ?? "").split(",").map(reg => reg.trim()).filter(Boolean)
          .map(reg => <option key={`${client.id}-${reg}`} value={reg}>{client.name}</option>))}</datalist>

        <LinesTable title="Unsold fuel and expenses" note="fuel returned to the tank or used by the station, and cash paid out for station expenses" addLabel="Add line" empty="Nothing returned, used or spent."
          onAdd={() => set(draft => { draft.adjustments.push({ employeeId: shift.crew[0]?.employeeId ?? "", fuelType: shift.nozzles[0]?.fuelType ?? "Petrol", kind: "internal", litres: "", note: "", category: "", amount: "" }); })}
          headings={["Attendant", "Type", "Fuel or spent on", "Litres or KES", "Details", "Value KES", ""]}>
          {sheet.adjustments.map((line, index) => {
            const expense = line.kind === "expense";
            return <tr key={index}>
              <td className={inCell}><select aria-label="Attendant" className={textInput} value={line.employeeId} onChange={event => set(draft => { draft.adjustments[index].employeeId = event.target.value; })}>
                {shift.crew.map(member => <option key={member.employeeId} value={member.employeeId}>{member.name}</option>)}</select></td>
              <td className={inCell}><select aria-label="Type" className={textInput} value={line.kind} onChange={event => set(draft => { draft.adjustments[index].kind = event.target.value as Sheet["adjustments"][number]["kind"]; })}>
                <option value="return">Fuel returned to tank</option><option value="internal">Fuel used by the station</option><option value="expense">Cash paid out (expense)</option></select></td>
              <td className={inCell}>{expense
                ? <select aria-label="Spent on" className={textInput} value={line.category ?? ""} onChange={event => set(draft => { draft.adjustments[index].category = event.target.value; })}>
                  <option value="">Choose…</option>{expenseCategories.map(name => <option key={name} value={name}>{name}</option>)}</select>
                : <select aria-label="Fuel" className={textInput} value={line.fuelType} onChange={event => set(draft => { draft.adjustments[index].fuelType = event.target.value; })}>
                  {fuelOrder.map(type => <option key={type} value={type}>{type}</option>)}</select>}</td>
              <td className={`${inCell} min-w-[110px]`}><Cell grid="adjustments" row={index} col={0} inputMode="decimal" placeholder={expense ? "KES 0.00" : "0.00 L"} aria-label={expense ? "Amount in KES" : "Litres"}
                value={expense ? line.amount ?? "" : line.litres} onChange={event => set(draft => { const value = decimalOnly(event.target.value); if (expense) draft.adjustments[index].amount = value; else draft.adjustments[index].litres = value; })} /></td>
              <td className={`${inCell} min-w-[180px]`}><Cell grid="adjustments" row={index} col={1} className={textInput} placeholder={expense ? "What was bought, receipt no." : "Reason"} aria-label="Details" maxLength={190}
                value={line.note} onChange={event => set(draft => { draft.adjustments[index].note = event.target.value; })} /></td>
              <td className={out}>{kes(result.adjustmentRows[index]?.value ?? 0)}</td>
              <td className={td}><Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove line" onClick={() => set(draft => { draft.adjustments.splice(index, 1); })}><Icon name="delete" size={18} /></Button></td>
            </tr>;
          })}
        </LinesTable>

        <div className="rounded-xl border bg-card">
          <h3 className="px-4 pb-1 pt-3 text-sm font-semibold">Settlement per attendant <span className="font-normal text-muted-foreground">if cash is short and the attendant will repay it, put the amount under Charged to staff</span></h3>
          <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-0 text-sm">
            <thead><tr>{["Attendant", "Expected", "Cash", "M-Pesa", "Bank / card", "Discounts", "Returns", "Internal use", "Expenses", "Invoices", "Charged to staff", "Accounted", "Difference"].map((heading, index) =>
              <th key={heading} className={`${th} ${index ? "text-right" : ""}`}>{heading}{index === 1 && <span className="block font-normal">cash readings</span>}</th>)}</tr></thead>
            <tbody>{result.settlements.map((row, index) => {
              const entry = sheet.settlements[row.employeeId] ?? { cash: "", mpesa: "", bank: "", discount: "", charged: "" };
              const box = (key: keyof typeof entry, col: number, label: string) => <td className={`${inCell} min-w-[110px]`}><Cell grid="pay" row={index} col={col} inputMode="decimal" placeholder="0.00"
                aria-label={`${row.name} ${label}`} value={entry[key]} onChange={event => pay(row.employeeId, key, decimalOnly(event.target.value))} /></td>;
              return <tr key={row.employeeId}>
                <th className={`${td} bg-muted/30 text-left`}><span className="block whitespace-nowrap">{row.name}</span><span className="text-xs font-normal text-muted-foreground">{row.pumpNames.join(", ")}</span></th>
                <td className={out}><Money value={row.expected} waiting={!row.done} /></td>
                {box("cash", 0, "cash")}{box("mpesa", 1, "M-Pesa")}{box("bank", 2, "bank or card")}{box("discount", 3, "discounts")}
                <td className={out}>{kes(row.returns)}</td><td className={out}>{kes(row.internalUse)}</td><td className={out}>{kes(row.expenses)}</td><td className={out}>{kes(row.invoices)}</td>
                {box("charged", 4, "charged to staff")}
                <td className={out}>{kes(row.accounted)}</td>
                <td className={`${td} whitespace-nowrap text-right tabular-nums`}><Difference value={row.variance} /></td>
              </tr>;
            })}</tbody>
          </table></div>
        </div>
      </div>
    </Section>

    <Section id="close-5" number={5} title="Close" note="The shift closes only when everything above is filled in and every attendant balances to 0.00.">
      <div className="rounded-xl border bg-card p-4">{ready
        ? <div className="flex items-center gap-3"><Icon name="verified" size={28} className="text-primary" /><div><b>Everything balances.</b>
          <p className="text-sm text-muted-foreground">Closing records the readings and tank stock as the opening for the next shift.</p></div></div>
        : <ul className="divide-y">{result.issues.map(issue => <li key={issue} className="flex items-center gap-3 py-2 text-sm"><Icon name="error" className="text-destructive" />{issue}</li>)}</ul>}
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      </div>
    </Section>

    </div>
    </div>

    <div className="sticky bottom-0 z-10 -mx-4 -mb-4 md:-mb-6 flex flex-wrap items-center justify-between gap-3 border-t bg-card px-4 py-3 shadow-[0_-6px_20px_rgb(0_0_0/0.06)] md:-mx-6 md:px-6">
      <div className="flex items-center gap-2.5">
        <Icon name={ready ? "check_circle" : "error"} className={ready ? "text-primary" : "text-destructive"} />
        <div><b className="text-sm">{ready ? "Balanced. Ready to close." : result.issues[0]}</b>
          <span className="block text-xs text-muted-foreground">{ready ? `${litres(result.totals.litres)} litres, KES ${kes(result.totals.amount)}` : result.issues.length > 1 ? `and ${result.issues.length - 1} more, listed under Close` : ""}</span></div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-label="Attendant balances">
        {result.settlements.map(row => <span key={row.employeeId} className="whitespace-nowrap">{row.name.split(" ")[0]}{" "}
          <b className={`tabular-nums ${!Number.isFinite(row.variance) ? "text-muted-foreground" : row.variance === 0 ? "text-primary" : "text-destructive"}`}>
            {!Number.isFinite(row.variance) ? "waiting" : row.variance === 0 ? "0.00" : `${row.variance < 0 ? "short" : "over"} ${kes(Math.abs(row.variance))}`}</b></span>)}
      </div>
      <div className="flex gap-2">
        {!ready && firstOpen >= 0 && <Button variant="outline" onClick={() => goTo(firstOpen, true)}><Icon name="arrow_downward" size={18} />Next problem</Button>}
        <Button disabled={!ready || busy} onClick={() => setConfirm(true)}><Icon name="lock" size={18} />Close shift #{shift.number}</Button>
      </div>
    </div>

    <Dialog open={confirm} onOpenChange={value => { if (!busy) setConfirm(value); }}>
      <DialogContent aria-describedby={undefined} className="max-w-md">
        <DialogTitle>Close shift #{shift.number}?</DialogTitle>
        <p className="text-sm text-muted-foreground">The closing readings and tank stock become the opening for the next shift.</p>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Litres sold</dt><dd className="text-right font-semibold tabular-nums">{litres(result.totals.litres)}</dd>
          <dt className="text-muted-foreground">Sales</dt><dd className="text-right font-semibold tabular-nums">KES {kes(result.totals.amount)}</dd>
          <dt className="text-muted-foreground">Expenses paid out</dt><dd className="text-right font-semibold tabular-nums">KES {kes(result.settlements.reduce((total, row) => total + row.expenses, 0))}</dd>
          <dt className="text-muted-foreground">Fleet invoices</dt><dd className="text-right font-semibold tabular-nums">KES {kes(result.settlements.reduce((total, row) => total + row.invoices, 0))}</dd>
          <dt className="text-muted-foreground">Charged to staff</dt><dd className="text-right font-semibold tabular-nums">KES {kes(result.settlements.reduce((total, row) => total + (row.charged || 0), 0))}</dd>
        </dl>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setConfirm(false)}>Go back</Button>
          <Button disabled={busy} onClick={close}><Icon name="lock" size={18} />{busy ? "Closing…" : "Close shift"}</Button></div>
      </DialogContent>
    </Dialog>
  </div>;
}

function ReadingsGrid({ shift, result, sheet, onChange }: { shift: OpenShift; result: Evaluation; sheet: Sheet; onChange: (nozzleId: string, key: "e" | "c" | "m", value: string) => void }) {
  const pumps = [...new Set(shift.nozzles.map(line => line.pumpId))];
  let index = -1;
  return <div className="overflow-hidden rounded-xl border bg-card">
    <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-0 text-sm">
      <thead><tr><th className={th}>Pump</th><th className={th}>Nozzle</th><th className={th}>Fuel</th>
        <th className={`${th} text-right`}>Electronic<span className="block font-normal">litres, 2 decimals</span></th>
        <th className={`${th} text-right`}>Cash<span className="block font-normal">KES, 2 decimals</span></th>
        <th className={`${th} text-right`}>Manual<span className="block font-normal">litres, whole number</span></th>
        <th className={`${th} text-right`}>Litres sold</th><th className={`${th} text-right`}>Amount KES</th><th className={th}>Check</th></tr></thead>
      <tbody>{pumps.map(pumpId => {
        const lines = result.rows.filter(row => row.line.pumpId === pumpId);
        return lines.map((row, at) => {
          index += 1;
          const entry = sheet.readings[row.line.nozzleId] ?? { e: "", c: "", m: "" };
          const edge = at === 0 ? "border-t-2" : "";
          const box = (key: "e" | "c" | "m", col: number, opening: string, label: string) => <td className={`${inCell} ${edge} min-w-[150px]`}>
            <div className="px-2.5 pt-1 text-right text-[11px] leading-none text-muted-foreground">{opening}</div>
            <Cell grid="readings" row={index} col={col} inputMode={key === "m" ? "numeric" : "decimal"} placeholder={key === "m" ? "0" : "0.00"} bad={row.error[key]}
              aria-label={`${row.line.pumpName} ${row.line.nozzleName} ${label} closing`} value={entry[key]}
              onChange={event => onChange(row.line.nozzleId, key, key === "m" ? digitsOnly(event.target.value) : decimalOnly(event.target.value))} />
          </td>;
          return <tr key={row.line.nozzleId}>
            {at === 0 && <th rowSpan={lines.length} className={`${td} border-t-2 bg-muted/30 text-left align-top first:border-t-0`}>
              <span className="block">{row.line.pumpName}</span><span className="text-xs font-normal text-muted-foreground">{row.line.staffName}</span></th>}
            <td className={`${td} ${edge}`}>{row.line.nozzleName}</td>
            <td className={`${td} ${edge} whitespace-nowrap`}><FuelDot type={row.line.fuelType} />{fuelShort[row.line.fuelType] ?? row.line.fuelType}</td>
            {box("e", 0, decimalText(row.line.openElectronic), "electronic")}
            {box("c", 1, decimalText(row.line.openCash), "cash")}
            {box("m", 2, wholeNumber(row.line.openManual), "manual")}
            <td className={`${out} ${edge}`}>{Number.isFinite(row.sold) ? litres(row.sold) : ""}</td>
            <td className={`${out} ${edge}`}>{Number.isFinite(row.takings) ? kes(row.takings) : ""}</td>
            <td className={`${td} ${edge} whitespace-nowrap text-xs`}>{row.check === "ok" ? <span className="inline-flex items-center gap-1"><Icon name="check_circle" size={17} className="text-primary" />OK</span>
              : row.check === "manual" ? <span className="inline-flex items-center gap-1"><Icon name="warning" size={17} className="text-amber-600" />Manual differs by {wholeNumber((row.manualSold - row.sold) / 100)} L</span>
              : row.check === "cash" ? <span className="inline-flex items-center gap-1"><Icon name="warning" size={17} className="text-amber-600" />Cash differs from litres × price</span>
              : row.error.e || row.error.c || row.error.m ? <span className="inline-flex items-center gap-1 text-destructive"><Icon name="error" size={17} />Below opening</span> : ""}</td>
          </tr>;
        });
      })}</tbody>
    </table></div>
    <div className="flex flex-wrap gap-4 border-t px-4 py-2.5 text-xs text-muted-foreground">
      <span><kbd className="rounded border border-b-2 bg-card px-1.5 font-semibold">Enter</kbd> next box</span>
      <span><kbd className="rounded border border-b-2 bg-card px-1.5 font-semibold">↑</kbd> <kbd className="rounded border border-b-2 bg-card px-1.5 font-semibold">↓</kbd> move between nozzles</span>
      <span className="inline-flex items-center gap-1"><Icon name="info" size={16} />Check compares the manual litres with the electronic, and each nozzle's cash per litre with the other nozzles of the same fuel</span>
    </div>
  </div>;
}

function StockCheck({ result, shift }: { result: Evaluation; shift: OpenShift }) {
  const types = fuelOrder.filter(type => result.fuel[type]);
  return <div className="rounded-xl border bg-card"><div className="overflow-x-auto"><table className="w-full text-sm">
    <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
      <th className="px-4 py-2">Fuel</th><th className="px-4 py-2 text-right">Left the tanks</th><th className="px-4 py-2 text-right">Pumps sold</th>
      <th className="px-4 py-2 text-right">Put back in tank</th><th className="px-4 py-2 text-right">Pumps net</th><th className="px-4 py-2 text-right">Difference L</th>
      <th className="px-4 py-2 text-right">Value KES</th><th className="px-4 py-2">Result</th></tr></thead>
    <tbody>{types.map(type => {
      const row = result.fuel[type];
      const share = row.net ? Math.abs(row.variance) / row.net * 100 : 0;
      return <tr key={type} className="border-b last:border-0">
        <td className="px-4 py-2"><FuelDot type={type} />{type}</td>
        <td className="px-4 py-2 text-right tabular-nums">{!row.hasTank ? "No tank" : row.tankDone ? litres(row.tankSold) : <span className="text-muted-foreground">Waiting</span>}</td>
        <td className="px-4 py-2 text-right tabular-nums">{row.done ? litres(row.litres) : <span className="text-muted-foreground">Waiting</span>}</td>
        <td className="px-4 py-2 text-right tabular-nums">{litres(row.returns)}</td>
        <td className="px-4 py-2 text-right tabular-nums">{row.done ? litres(row.net) : ""}</td>
        <td className={`px-4 py-2 text-right tabular-nums ${row.variance > 0 ? "text-destructive" : ""}`}>{Number.isFinite(row.variance) ? litres(row.variance) : ""}</td>
        <td className="px-4 py-2 text-right tabular-nums">{Number.isFinite(row.variance) && Number.isFinite(result.rate(type)) ? kes(Math.round(row.variance * result.rate(type))) : ""}</td>
        <td className="px-4 py-2">{!row.hasTank ? <Pill>No tank set up</Pill> : !Number.isFinite(row.variance) ? <span className="text-muted-foreground">Waiting for figures</span>
          : row.variance === 0 ? <Pill tone="ok">Exact</Pill> : <Pill tone={share > 0.5 ? "bad" : "warn"}>{row.variance > 0 ? "Loss" : "Gain"} {litres(Math.abs(row.variance))} L, {share.toFixed(2)}%</Pill>}</td>
      </tr>;
    })}</tbody>
  </table></div>
    <p className="flex items-start gap-1.5 border-t px-4 py-2.5 text-xs text-muted-foreground"><Icon name="info" size={16} />A loss up to 0.5% of sales is normal evaporation and handling. Above that, check the dips and readings again. The stock difference is recorded with the shift but does not stop it closing.</p>
  </div>;
}

function LinesTable({ title, note, headings, children, onAdd, addLabel, empty }: {
  title: string; note: string; headings: string[]; children: ReactNode[]; onAdd: () => void; addLabel: string; empty: string;
}) {
  return <div className="rounded-xl border bg-card">
    <h3 className="px-4 pb-1 pt-3 text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">{note}</span></h3>
    <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-0 text-sm">
      <thead><tr>{headings.map((heading, index) => <th key={index} className={`${th} ${["Litres", "Value KES"].includes(heading) ? "text-right" : ""}`}>{heading}</th>)}</tr></thead>
      <tbody>{children.length ? children : <tr><td colSpan={headings.length} className="px-4 py-6 text-center text-muted-foreground">{empty}</td></tr>}</tbody>
    </table></div>
    <div className="px-4 py-3"><Button variant="outline" size="sm" onClick={onAdd}><Icon name="add" size={18} />{addLabel}</Button></div>
  </div>;
}
