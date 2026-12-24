import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage, selectClass } from "@/components/station/StationControls";
import { dayLabel, fuelRead, fuelWrite } from "./fuelData";
import { Box, Icon, Notice, Pill } from "./FuelUi";
import { build, columnNames, fuelColumns, guess, headerRow, readFile, targets, type Kind, type Sheet } from "./importSheets";

type Batch = { id: string; kind: Kind; fileName: string; rows: number; createdAt: string; undoneAt: string | null; by: string };
type Problem = { index: number; sheet: string; line: number; message: string };
type Check = { ok: number; problems: Problem[]; cutoff: string | null };

const kindInfo: { kind: Kind; label: string; note: string; icon: string }[] = [
  { kind: "sales", label: "Daily sales", note: "Litres and money per day. Fills every report.", icon: "local_gas_station" },
  { kind: "readings", label: "Pump readings", note: "Your daily nozzle sheet. Sales come from the meters.", icon: "speed" },
  { kind: "deliveries", label: "Deliveries", note: "Fuel received from suppliers.", icon: "local_shipping" },
  { kind: "clients", label: "Fleet clients", note: "With what each owed at the start.", icon: "groups" },
  { kind: "fleet", label: "Fleet sales", note: "Fuel taken on credit. Import clients first.", icon: "receipt_long" },
  { kind: "payments", label: "Client payments", note: "Paid against the oldest invoices first.", icon: "payments" },
];
const totalsOf: Record<Kind, string[]> = {
  sales: ["litres", "amount", "cash", "mpesa", "bank", "credit", "expenses"], readings: ["litres", "amount"], deliveries: ["litres", "value", "transportCost"],
  clients: ["opening", "creditLimit"], fleet: ["litres", "amount"], payments: ["amount"],
};
const numberOf = (value: unknown) => { const parsed = Number(String(value ?? "").replace(/[,\s]/g, "")); return Number.isFinite(parsed) ? parsed : 0; };
const figure = (value: number) => value.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shown = (value: unknown) => typeof value === "number" ? String(Math.round(value * 100) / 100) : String(value ?? "");
const worked: Record<string, string> = { litres: "Litres sold", amount: "Cash taken", day: "Date" };
const kindName = (kind: Kind) => kindInfo.find(item => item.kind === kind)?.label ?? kind;
const remembered = (kind: Kind) => { try { return JSON.parse(localStorage.getItem(`import.map.${kind}`) ?? "null") as Record<string, string> | null; } catch { return null; } };

export function ImportPage({ path, refresh }: { path: string; refresh: () => Promise<unknown> }) {
  const [kind, setKind] = useState<Kind>("readings");
  const [other, setOther] = useState(false);
  const step = (number: number) => other ? number : number - 1;
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [header, setHeader] = useState(0);
  const [year, setYear] = useState(new Date().getFullYear());
  const [layout, setLayout] = useState<"columns" | "rows">("columns");
  const [map, setMap] = useState<Record<string, string>>({});
  const [openingDay, setOpeningDay] = useState(`${new Date().getFullYear()}-01-01`);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [filter, setFilter] = useState<"all" | "ready" | "problems" | "warnings">("all");
  useEffect(() => { setConfirmed(false); setFilter("all"); }, [check]);
  const history = useQuery({ queryKey: ["operations", path, "fuel", "imports"], queryFn: () => fuelRead<{ cutoff: string | null; batches: Batch[] }>(path, "/imports") });

  const columns = useMemo(() => columnNames(sheets.filter(item => chosen.includes(item.name)), header, kind), [sheets, chosen, header, kind]);
  const names = columns.map(column => column.name);
  const plan = { kind, layout, map, header, year, sheets: chosen };
  const built = useMemo(() => sheets.length ? build(sheets, plan) : { rows: [], skipped: 0 }, [sheets, kind, layout, map, header, year, chosen]);
  const fields = targets[kind].filter(target => !(kind === "sales" && layout === "columns" && ["fuelType", "litres", "amount", "price"].includes(target.key)));
  const missing = fields.filter(target => target.required && !map[target.key]).map(target => target.label);
  const fuelMissing = kind === "sales" && layout === "columns" && !fuelColumns.some(fuel => map[`litres:${fuel}`] || map[`amount:${fuel}`]);
  const fieldList = [...(kind === "sales" && layout === "columns" ? fuelColumns.flatMap(fuel => [{ key: `litres:${fuel}`, label: `${fuel} litres`, required: false }, { key: `amount:${fuel}`, label: `${fuel} amount`, required: false }]) : []),
    ...fields.map(field => ({ key: field.key, label: field.label, required: !!field.required }))];
  const fieldOf = (name: string) => Object.entries(map).find(([, value]) => value === name)?.[0] ?? "";
  const absent = fieldList.filter(field => !map[field.key] || !names.includes(map[field.key])).sort((a, b) => Number(b.required) - Number(a.required));

  function remap(nextKind: Kind, nextLayout: typeof layout, list: string[]) {
    const saved = remembered(nextKind);
    const usable = saved && Object.values(saved).every(name => list.includes(name)) ? saved : null;
    setMap(usable ?? guess(nextKind, list, nextLayout));
    setCheck(null);
  }
  function chooseKind(next: Kind) {
    setKind(next);
    remap(next, layout, columnNames(sheets.filter(item => chosen.includes(item.name)), header, next).map(column => column.name));
  }
  async function load(file: File) {
    setBusy("read");
    try {
      const read = await readFile(file);
      if (!read.length) throw new Error("This file has no sheets with data.");
      const top = headerRow(read[0], kind);
      setSheets(read);
      setFileName(file.name);
      setChosen(read.map(sheet => sheet.name));
      setHeader(top);
      const list = columnNames(read, top, kind).map(column => column.name);
      const hasFuelColumn = list.some(name => /^(fuel|product|grade)$/i.test(name.trim()));
      setLayout(hasFuelColumn ? "rows" : "columns");
      remap(kind, hasFuelColumn ? "rows" : "columns", list);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  function setField(key: string, value: string) {
    setMap(current => { const next = Object.fromEntries(Object.entries(current).filter(([field, name]) => field !== key && (!value || name !== value))); if (value) next[key] = value; return next; });
    setCheck(null);
  }
  function setColumn(name: string, key: string) {
    setMap(current => { const next = Object.fromEntries(Object.entries(current).filter(([field, value]) => value !== name && field !== key)); if (key) next[key] = name; return next; });
    setCheck(null);
  }
  async function runCheck() {
    setBusy("check");
    try {
      setCheck(await fuelWrite<Check>(path, "/import/check", { kind, rows: built.rows }));
      try { localStorage.setItem(`import.map.${kind}`, JSON.stringify(map)); } catch { }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  async function commit() {
    if (!check) return;
    const bad = new Set(check.problems.map(problem => problem.index));
    const rows = built.rows.filter((_, index) => !bad.has(index));
    setBusy("import");
    try {
      await fuelWrite(path, "/import", { kind, fileName, rows, openingDay });
      toast.success(`${rows.length} ${kindName(kind).toLowerCase()} rows imported.`);
      setCheck(null);
      await refresh();
      await history.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  async function undo(batch: Batch) {
    if (!window.confirm(`Undo the import of ${batch.fileName}? All ${batch.rows} rows it added will be removed.`)) return;
    try {
      await fuelWrite(path, `/imports/${batch.id}/undo`, {});
      toast.success("Import undone.");
      await refresh();
      await history.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const cutoff = history.data?.cutoff;
  const good = check ? check.ok : 0;
  const problemAt = new Map((check?.problems ?? []).map(problem => [problem.index, problem.message]));
  const sums = totalsOf[kind].filter(key => built.rows.some(row => numberOf(row[key])));
  const label = (key: string) => worked[key] && kind === "readings" ? worked[key] : targets[kind].find(item => item.key === key)?.label ?? key;
  const warnAt = new Map<number, string>();
  if (kind === "readings") {
    const value = (cell: unknown) => { const parsed = Number(String(cell ?? "").replace(/[,\s]/g, "")); return String(cell ?? "").trim() !== "" && Number.isFinite(parsed) ? parsed : NaN; };
    const order = built.rows.map((row, index) => ({ row, index })).sort((a, b) => String(a.row.nozzle).localeCompare(String(b.row.nozzle)) || String(a.row.day).localeCompare(String(b.row.day)));
    order.forEach(({ row, index }, place) => {
      const notes: string[] = [];
      const before = order[place - 1]?.row;
      if (before && before.nozzle === row.nozzle) {
        if (Math.abs(value(row.electronicOpening) - value(before.electronicClosing)) > 0.01) notes.push(`electronic opening is not the closing of ${dayLabel(String(before.day))}`);
        if (Math.abs(value(row.cashOpening) - value(before.cashClosing)) > 0.01) notes.push(`cash opening is not the closing of ${dayLabel(String(before.day))}`);
      }
      const manual = value(row.manualClosing) - value(row.manualOpening);
      if (Number.isFinite(manual) && Math.abs(manual - Number(row.litres)) > 1) notes.push(`manual litres differ from electronic by ${Math.abs(manual - Number(row.litres)).toFixed(2)} L`);
      if (notes.length) warnAt.set(index, notes.join("; "));
    });
  }
  const groups = check ? [...built.rows.reduce((all, row, index) => {
    const name = kind === "clients" || !/^\d{4}-\d{2}/.test(String(row.day ?? "")) ? String(row.sheet) : String(row.day).slice(0, 7);
    const group = all.get(name) ?? { name, rows: 0, problems: 0, days: new Set<string>(), totals: Object.fromEntries(sums.map(key => [key, 0])) as Record<string, number> };
    group.rows++;
    if (problemAt.has(index)) group.problems++;
    else for (const key of sums) group.totals[key] += numberOf(row[key]);
    if (row.day) group.days.add(String(row.day));
    return all.set(name, group);
  }, new Map<string, { name: string; rows: number; problems: number; days: Set<string>; totals: Record<string, number> }>()).values()].sort((a, b) => a.name.localeCompare(b.name)) : [];
  const monthName = (name: string) => /^\d{4}-\d{2}$/.test(name) ? new Date(`${name}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : name;
  const columnsShown = built.rows.length ? Object.keys(built.rows[0]).filter(name => !["sheet", "line"].includes(name)) : [];
  const listed = built.rows.map((row, index) => ({ row, index })).filter(({ index }) => filter === "all" || (filter === "warnings" ? warnAt.has(index) && !problemAt.has(index) : (filter === "problems") === problemAt.has(index)));
  return <div className="space-y-4">
    <Notice>Bring in records from before Station Flow. {cutoff ? <>Dates must be before <b>{dayLabel(cutoff)}</b>, when the first live shift opened.</> : "Once the first live shift opens, only dates before it can be imported."}
      {" "}Nothing is saved until you have looked over the preview and confirmed it, and each import can be undone.</Notice>

    {!other ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
      <p className="text-sm"><b>Monthly workbook.</b> <span className="text-muted-foreground">Upload it once: every month sheet is read and goes in as one import, with one preview and one undo.</span></p>
      <Button variant="ghost" size="sm" onClick={() => { setOther(true); chooseKind("sales"); }}><Icon name="tune" size={18} />Import other records</Button>
    </div> : <Box title="1. What are you importing?" icon="category" actions={<Button variant="ghost" size="sm" onClick={() => { setOther(false); chooseKind("readings"); }}>
      <Icon name="arrow_back" size={18} />Back to the monthly workbook</Button>}>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="What to import">
        {kindInfo.filter(item => item.kind !== "readings").map(item => <button key={item.kind} type="button" role="radio" aria-checked={kind === item.kind} onClick={() => chooseKind(item.kind)}
          className={`flex items-start gap-2 rounded-lg border p-3 text-left transition-colors ${kind === item.kind ? "border-primary bg-muted ring-1 ring-primary" : "hover:border-muted-foreground"}`}>
          <Icon name={item.icon} className={kind === item.kind ? "text-primary" : "text-muted-foreground"} />
          <span><span className="block text-sm font-semibold">{item.label}</span><span className="block text-xs text-muted-foreground">{item.note}</span></span>
        </button>)}
      </div>
    </Box>}

    <Box title={`${step(2)}. Choose the workbook`} icon="upload_file" note="Excel (.xlsx) or CSV. A workbook with one sheet per month is read in one go.">
      <div className="flex flex-wrap items-center gap-3">
        <Input type="file" accept=".xlsx,.csv" aria-label="Workbook" className="max-w-sm" onChange={event => { const file = event.target.files?.[0]; if (file) load(file); }} />
        {busy === "read" && <span className="text-sm text-muted-foreground">Reading the file…</span>}
        {fileName && busy !== "read" && <span className="text-sm text-muted-foreground">{fileName}, {sheets.length} sheet{sheets.length === 1 ? "" : "s"}</span>}
      </div>
      {sheets.length > 0 && <div className="mt-4 space-y-3">
        <fieldset><legend className="mb-2 text-sm font-medium">Sheets to read</legend>
          <div className="flex flex-wrap gap-2">{sheets.map(sheet => <label key={sheet.name} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
            <input type="checkbox" checked={chosen.includes(sheet.name)} onChange={event => { setChosen(event.target.checked ? [...chosen, sheet.name] : chosen.filter(name => name !== sheet.name)); setCheck(null); }} />
            {sheet.name}<span className="text-xs text-muted-foreground">{Math.max(sheet.rows.length - header - 1, 0)} rows</span></label>)}</div>
        </fieldset>
        <div className="flex flex-wrap gap-4">
          {kind !== "readings" && <div className="space-y-1"><Label htmlFor="import-header">Headings are on row</Label>
            <Input id="import-header" type="number" min={1} max={30} className="h-9 w-24" value={header + 1} onChange={event => { setHeader(Math.max(0, Number(event.target.value) - 1)); setCheck(null); }} /></div>}
          <div className="space-y-1"><Label htmlFor="import-year">Year, when a sheet gives only the day</Label>
            <Input id="import-year" type="number" min={2015} max={2100} className="h-9 w-28" value={year} onChange={event => { setYear(Number(event.target.value)); setCheck(null); }} /></div>
          {kind === "clients" && <div className="space-y-1"><Label htmlFor="import-opening">Opening balances are as at</Label>
            <Input id="import-opening" type="date" className="h-9 w-44" value={openingDay} onChange={event => setOpeningDay(event.target.value)} /></div>}
        </div>
      </div>}
    </Box>

    {sheets.length > 0 && <Box title={`${step(3)}. Match the columns`} icon="table_chart" note={kind === "readings"
      ? "Each day's block is found under its date, and the heading row is found by the word Nozzle. Columns not listed here can wait for a later update."
      : "Columns were matched by their headings. Check each one; the same choices are remembered for the next file."}>
      {kind === "sales" && <div className="mb-4 flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="How fuels are laid out">
        <label className="flex items-center gap-2"><input type="radio" checked={layout === "columns"} onChange={() => { setLayout("columns"); remap(kind, "columns", names); }} />Each fuel has its own columns</label>
        <label className="flex items-center gap-2"><input type="radio" checked={layout === "rows"} onChange={() => { setLayout("rows"); remap(kind, "rows", names); }} />One row per fuel, with a fuel column</label>
      </div>}
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Pill tone="ok">{names.filter(fieldOf).length} matched</Pill>
        <Pill>{names.filter(name => !fieldOf(name)).length} in your workbook, not used</Pill>
        {absent.some(field => field.required) || fuelMissing ? <Pill tone="bad">{absent.filter(field => field.required).length + (fuelMissing ? 1 : 0)} needed and missing</Pill> : <Pill tone="ok">Nothing needed is missing</Pill>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm">
          <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><th className="px-3 py-2">In your workbook</th><th className="px-3 py-2">Example</th><th className="px-3 py-2">Goes to</th></tr></thead>
          <tbody>{columns.map(column => <tr key={column.name} className="border-b last:border-0">
            <td className="px-3 py-1.5 font-medium">{column.name}</td>
            <td className="max-w-[10rem] truncate px-3 py-1.5 tabular-nums text-muted-foreground">{column.example}</td>
            <td className="px-3 py-1.5"><select aria-label={`${column.name} goes to`} className={`${selectClass} ${fieldOf(column.name) ? "" : "text-muted-foreground"}`} value={fieldOf(column.name)} onChange={event => setColumn(column.name, event.target.value)}>
              <option value="">Not used</option>{fieldList.map(field => <option key={field.key} value={field.key}>{field.label}{map[field.key] && map[field.key] !== column.name ? " (in use)" : ""}</option>)}
            </select></td></tr>)}</tbody>
        </table>{!columns.length && <p className="p-3 text-sm text-muted-foreground">{kind === "readings" ? "No sheet has a Nozzle heading. Choose the sheet with your pump readings." : "No headings found on this row."}</p>}</div>
        <div className="rounded-lg border">
          <h3 className="border-b px-3 py-2 text-sm font-semibold">Missing from your workbook</h3>
          {absent.length ? <ul>{absent.map(field => <li key={field.key} className="flex items-center gap-3 border-b px-3 py-2 last:border-0">
            <span className="min-w-0 flex-1 text-sm">{field.label}{field.required ? <span className="text-destructive"> *</span> : <span className="block text-xs text-muted-foreground">Optional</span>}</span>
            <select aria-label={`Column for ${field.label}`} className={`${selectClass} max-w-[11rem]`} value="" onChange={event => setField(field.key, event.target.value)}>
              <option value="">Not in the file</option>{names.map(name => <option key={name} value={name}>{name}</option>)}
            </select></li>)}</ul>
            : <p className="p-3 text-sm text-muted-foreground">Everything the system reads is matched.</p>}
          {fuelMissing && <p className="border-t px-3 py-2 text-sm text-destructive">Match the litres or amount column of at least one fuel.</p>}
        </div>
      </div>
    </Box>}

    {sheets.length > 0 && <Box title={`${step(4)}. Preview and confirm`} icon="fact_check" flush>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p className="text-sm">{missing.length || fuelMissing ? <span className="text-destructive">Match {[...missing, ...(fuelMissing ? ["at least one fuel"] : [])].join(", ")} first.</span>
          : <>{built.rows.length} rows found in {new Set(built.rows.map(row => row.sheet)).size} of {chosen.length} sheet{chosen.length === 1 ? "" : "s"}{built.skipped ? `, ${built.skipped} total or blank-date rows left out` : ""}.</>}</p>
        <Button variant={check ? "ghost" : "default"} disabled={!!missing.length || fuelMissing || !built.rows.length || !!busy} onClick={runCheck}>
          <Icon name={check ? "refresh" : "preview"} size={18} />{busy === "check" ? "Checking…" : check ? "Check again" : "Preview import"}</Button>
      </div>
      {check && <div className="border-t">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <th className="px-3 py-2">{kind === "clients" ? "Sheet" : "Month"}</th><th className="px-3 py-2 text-right">Rows</th>{kind !== "clients" && <th className="px-3 py-2 text-right">Days</th>}
            {sums.map(key => <th key={key} className="px-3 py-2 text-right">{label(key)}</th>)}<th className="px-3 py-2 text-right">Problems</th></tr></thead>
          <tbody>{groups.map(group => <tr key={group.name} className="border-b">
            <td className="px-3 py-2 font-medium">{monthName(group.name)}</td><td className="px-3 py-2 text-right tabular-nums">{group.rows}</td>
            {kind !== "clients" && <td className="px-3 py-2 text-right tabular-nums">{group.days.size}</td>}
            {sums.map(key => <td key={key} className="px-3 py-2 text-right tabular-nums">{figure(group.totals[key])}</td>)}
            <td className={`px-3 py-2 text-right tabular-nums ${group.problems ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{group.problems}</td></tr>)}</tbody>
          <tfoot><tr className="font-semibold"><td className="px-3 py-2">Total to import</td><td className="px-3 py-2 text-right tabular-nums">{good}</td>
            {kind !== "clients" && <td className="px-3 py-2 text-right tabular-nums">{new Set(built.rows.filter((_, index) => !problemAt.has(index)).map(row => String(row.day))).size}</td>}
            {sums.map(key => <td key={key} className="px-3 py-2 text-right tabular-nums">{figure(groups.reduce((total, group) => total + group.totals[key], 0))}</td>)}
            <td className="px-3 py-2 text-right tabular-nums">{check.problems.length}</td></tr></tfoot>
        </table></div>
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">Totals count only the rows that will be imported. Compare them with the totals in your workbook before you confirm.</p>

        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-2" role="radiogroup" aria-label="Rows to show">
          {([["all", `All ${built.rows.length}`], ["ready", `Ready ${good}`], ["problems", `Problems ${check.problems.length}`], ...(warnAt.size ? [["warnings", `To look at ${warnAt.size}`] as const] : [])] as const).map(([value, text]) =>
            <button key={value} type="button" role="radio" aria-checked={filter === value} onClick={() => setFilter(value)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${filter === value ? "border-primary bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{text}</button>)}
        </div>
        <div className="max-h-96 overflow-auto border-t"><table className="w-full text-sm">
          <thead className="sticky top-0 bg-card"><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-3 py-2">Sheet</th><th className="px-3 py-2">Row</th><th className="px-3 py-2">Status</th>
            {columnsShown.map(name => <th key={name} className={`px-3 py-2 ${totalsOf[kind].includes(name) ? "text-right" : ""}`}>{label(name)}</th>)}</tr></thead>
          <tbody>{listed.slice(0, 500).map(({ row, index }) => <tr key={index} className="border-b last:border-0">
            <td className="whitespace-nowrap px-3 py-1.5">{String(row.sheet)}</td><td className="px-3 py-1.5 tabular-nums">{String(row.line)}</td>
            <td className="px-3 py-1.5">{problemAt.has(index) ? <span className="text-destructive">{problemAt.get(index)}</span>
              : warnAt.has(index) ? <span className="flex items-center gap-2 whitespace-nowrap"><Pill tone="warn">Look at</Pill><span className="text-xs">{warnAt.get(index)}</span></span> : <Pill tone="ok">Ready</Pill>}</td>
            {columnsShown.map(name => <td key={name} className={`whitespace-nowrap px-3 py-1.5 tabular-nums ${totalsOf[kind].includes(name) ? "text-right" : ""}`}>
              {name === "day" && row.day ? dayLabel(String(row.day)) : totalsOf[kind].includes(name) && shown(row[name]) !== "" ? figure(numberOf(row[name])) : shown(row[name])}</td>)}</tr>)}</tbody>
        </table>
          {listed.length > 500 && <p className="px-4 py-2 text-xs text-muted-foreground">Showing the first 500 of {listed.length} rows.</p>}
          {!listed.length && <p className="px-4 py-3 text-sm text-muted-foreground">No rows here.</p>}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t bg-muted/40 px-4 py-3">
          {good ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            I have checked the preview and the figures match my workbook{check.problems.length ? `. The ${check.problems.length} rows with problems will be left out.` : "."}</label>
            : <span className="text-sm text-destructive">No row can be imported yet. Fix the problems in the workbook or the column matches, then check again.</span>}
          <span className="flex-1" />
          <Button disabled={!good || !confirmed || !!busy} onClick={commit}><Icon name="task_alt" size={18} />{busy === "import" ? "Importing…" : `Confirm and import ${good} rows`}</Button>
        </div>
      </div>}
    </Box>}

    <Box title="Past imports" icon="history" flush>
      {history.data?.batches.length ? <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><th className="px-3 py-2">When</th><th className="px-3 py-2">What</th><th className="px-3 py-2">File</th>
          <th className="px-3 py-2 text-right">Rows</th><th className="px-3 py-2">By</th><th className="px-3 py-2" /></tr></thead>
        <tbody>{history.data.batches.map(batch => <tr key={batch.id} className="border-b last:border-0">
          <td className="whitespace-nowrap px-3 py-2">{dayLabel(batch.createdAt.slice(0, 10))}</td><td className="px-3 py-2">{kindName(batch.kind)}</td>
          <td className="px-3 py-2">{batch.fileName}</td><td className="px-3 py-2 text-right tabular-nums">{batch.rows}</td><td className="px-3 py-2">{batch.by}</td>
          <td className="px-3 py-2 text-right">{batch.undoneAt ? <Pill>Undone</Pill> : <Button size="sm" variant="ghost" onClick={() => undo(batch)}><Icon name="undo" size={18} />Undo</Button>}</td>
        </tr>)}</tbody>
      </table></div> : <p className="p-4 text-sm text-muted-foreground">{history.isLoading ? "Loading…" : "Nothing imported yet."}</p>}
    </Box>
  </div>;
}
