import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage, selectClass } from "@/components/station/StationControls";
import { dayLabel, fuelRead, fuelWrite } from "./fuelData";
import { Box, FuelDot, Icon, Notice, Pill } from "./FuelUi";
import { build, fuelColumns, guess, headerRow, headers, readFile, targets, type Kind, type Sheet } from "./importSheets";

type Batch = { id: string; kind: Kind; fileName: string; rows: number; createdAt: string; undoneAt: string | null; by: string };
type Problem = { index: number; sheet: string; line: number; message: string };
type Check = { ok: number; problems: Problem[]; cutoff: string | null };

const kindInfo: { kind: Kind; label: string; note: string; icon: string }[] = [
  { kind: "sales", label: "Daily sales", note: "Litres and money per day. Fills every report.", icon: "local_gas_station" },
  { kind: "deliveries", label: "Deliveries", note: "Fuel received from suppliers.", icon: "local_shipping" },
  { kind: "clients", label: "Fleet clients", note: "With what each owed at the start.", icon: "groups" },
  { kind: "fleet", label: "Fleet sales", note: "Fuel taken on credit. Import clients first.", icon: "receipt_long" },
  { kind: "payments", label: "Client payments", note: "Paid against the oldest invoices first.", icon: "payments" },
];
const totalsOf: Record<Kind, string[]> = {
  sales: ["litres", "amount", "cash", "mpesa", "bank", "credit", "expenses"], deliveries: ["litres", "value", "transportCost"],
  clients: ["opening", "creditLimit"], fleet: ["litres", "amount"], payments: ["amount"],
};
const numberOf = (value: unknown) => { const parsed = Number(String(value ?? "").replace(/[,\s]/g, "")); return Number.isFinite(parsed) ? parsed : 0; };
const figure = (value: number) => value.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shown = (value: unknown) => typeof value === "number" ? String(Math.round(value * 100) / 100) : String(value ?? "");
const kindName = (kind: Kind) => kindInfo.find(item => item.kind === kind)?.label ?? kind;
const remembered = (kind: Kind) => { try { return JSON.parse(localStorage.getItem(`import.map.${kind}`) ?? "null") as Record<string, string> | null; } catch { return null; } };

export function ImportPage({ path, refresh }: { path: string; refresh: () => Promise<unknown> }) {
  const [kind, setKind] = useState<Kind>("sales");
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
  const [filter, setFilter] = useState<"all" | "ready" | "problems">("all");
  useEffect(() => { setConfirmed(false); setFilter("all"); }, [check]);
  const history = useQuery({ queryKey: ["operations", path, "fuel", "imports"], queryFn: () => fuelRead<{ cutoff: string | null; batches: Batch[] }>(path, "/imports") });

  const names = useMemo(() => {
    const all: string[] = [];
    for (const sheet of sheets.filter(item => chosen.includes(item.name))) for (const name of headers(sheet, header)) if (!all.includes(name)) all.push(name);
    return all;
  }, [sheets, chosen, header]);
  const plan = { kind, layout, map, header, year, sheets: chosen };
  const built = useMemo(() => sheets.length ? build(sheets, plan) : { rows: [], skipped: 0 }, [sheets, kind, layout, map, header, year, chosen]);
  const fields = targets[kind].filter(target => !(kind === "sales" && layout === "columns" && ["fuelType", "litres", "amount", "price"].includes(target.key)));
  const missing = fields.filter(target => target.required && !map[target.key]).map(target => target.label);
  const fuelMissing = kind === "sales" && layout === "columns" && !fuelColumns.some(fuel => map[`litres:${fuel}`] || map[`amount:${fuel}`]);

  function remap(nextKind: Kind, nextLayout: typeof layout, list: string[]) {
    const saved = remembered(nextKind);
    const usable = saved && Object.values(saved).every(name => list.includes(name)) ? saved : null;
    setMap(usable ?? guess(nextKind, list, nextLayout));
    setCheck(null);
  }
  function chooseKind(next: Kind) {
    setKind(next);
    remap(next, layout, names);
  }
  async function load(file: File) {
    setBusy("read");
    try {
      const read = await readFile(file);
      if (!read.length) throw new Error("This file has no sheets with data.");
      const top = headerRow(read[0]);
      setSheets(read);
      setFileName(file.name);
      setChosen(read.map(sheet => sheet.name));
      setHeader(top);
      const list = headers(read[0], top);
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
    setMap(current => { const next = { ...current }; if (value) next[key] = value; else delete next[key]; return next; });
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
  const label = (key: string) => targets[kind].find(item => item.key === key)?.label ?? key;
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
  const listed = built.rows.map((row, index) => ({ row, index })).filter(({ index }) => filter === "all" || (filter === "problems") === problemAt.has(index));
  return <div className="space-y-4">
    <Notice>Bring in records from before Station Flow. {cutoff ? <>Dates must be before <b>{dayLabel(cutoff)}</b>, when the first live shift opened.</> : "Once the first live shift opens, only dates before it can be imported."}
      {" "}Nothing is saved until you have looked over the preview and confirmed it, and each import can be undone.</Notice>

    <Box title="1. What are you importing?" icon="category">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5" role="radiogroup" aria-label="What to import">
        {kindInfo.map(item => <button key={item.kind} type="button" role="radio" aria-checked={kind === item.kind} onClick={() => chooseKind(item.kind)}
          className={`flex items-start gap-2 rounded-lg border p-3 text-left transition-colors ${kind === item.kind ? "border-primary bg-muted ring-1 ring-primary" : "hover:border-muted-foreground"}`}>
          <Icon name={item.icon} className={kind === item.kind ? "text-primary" : "text-muted-foreground"} />
          <span><span className="block text-sm font-semibold">{item.label}</span><span className="block text-xs text-muted-foreground">{item.note}</span></span>
        </button>)}
      </div>
    </Box>

    <Box title="2. Choose the workbook" icon="upload_file" note="Excel (.xlsx) or CSV. A workbook with one sheet per month is read in one go.">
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
          <div className="space-y-1"><Label htmlFor="import-header">Headings are on row</Label>
            <Input id="import-header" type="number" min={1} max={30} className="h-9 w-24" value={header + 1} onChange={event => { setHeader(Math.max(0, Number(event.target.value) - 1)); setCheck(null); }} /></div>
          <div className="space-y-1"><Label htmlFor="import-year">Year, when a sheet gives only the day</Label>
            <Input id="import-year" type="number" min={2015} max={2100} className="h-9 w-28" value={year} onChange={event => { setYear(Number(event.target.value)); setCheck(null); }} /></div>
          {kind === "clients" && <div className="space-y-1"><Label htmlFor="import-opening">Opening balances are as at</Label>
            <Input id="import-opening" type="date" className="h-9 w-44" value={openingDay} onChange={event => setOpeningDay(event.target.value)} /></div>}
        </div>
      </div>}
    </Box>

    {sheets.length > 0 && <Box title="3. Match the columns" icon="table_chart" note="Columns were matched by their headings. Check each one; the same choices are remembered for the next file.">
      {kind === "sales" && <div className="mb-4 flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="How fuels are laid out">
        <label className="flex items-center gap-2"><input type="radio" checked={layout === "columns"} onChange={() => { setLayout("columns"); remap(kind, "columns", names); }} />Each fuel has its own columns</label>
        <label className="flex items-center gap-2"><input type="radio" checked={layout === "rows"} onChange={() => { setLayout("rows"); remap(kind, "rows", names); }} />One row per fuel, with a fuel column</label>
      </div>}
      {kind === "sales" && layout === "columns" && <div className="mb-4 overflow-x-auto"><table className="w-full max-w-2xl text-sm">
        <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 pr-3">Fuel</th><th className="py-2 pr-3">Litres column</th><th className="py-2">Amount column</th></tr></thead>
        <tbody>{fuelColumns.map(fuel => <tr key={fuel} className="border-b last:border-0">
          <td className="py-2 pr-3 font-medium"><FuelDot type={fuel} />{fuel}</td>
          {(["litres", "amount"] as const).map(part => <td key={part} className="py-2 pr-3">
            <select aria-label={`${fuel} ${part}`} className={selectClass} value={map[`${part}:${fuel}`] ?? ""} onChange={event => setField(`${part}:${fuel}`, event.target.value)}>
              <option value="">Not in the file</option>{names.map(name => <option key={name} value={name}>{name}</option>)}
            </select></td>)}
        </tr>)}</tbody>
      </table></div>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {fields.map(target => <div key={target.key} className="space-y-1">
          <Label htmlFor={`map-${target.key}`}>{target.label}{target.required && <span className="text-destructive"> *</span>}</Label>
          <select id={`map-${target.key}`} className={selectClass} value={map[target.key] ?? ""} onChange={event => setField(target.key, event.target.value)}>
            <option value="">{target.required ? "Choose a column" : "Not in the file"}</option>{names.map(name => <option key={name} value={name}>{name}</option>)}
          </select></div>)}
      </div>
    </Box>}

    {sheets.length > 0 && <Box title="4. Preview and confirm" icon="fact_check" flush>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p className="text-sm">{missing.length || fuelMissing ? <span className="text-destructive">Match {[...missing, ...(fuelMissing ? ["at least one fuel"] : [])].join(", ")} first.</span>
          : <>{built.rows.length} rows found in {chosen.length} sheet{chosen.length === 1 ? "" : "s"}{built.skipped ? `, ${built.skipped} total or blank-date rows left out` : ""}.</>}</p>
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
          {([["all", `All ${built.rows.length}`], ["ready", `Ready ${good}`], ["problems", `Problems ${check.problems.length}`]] as const).map(([value, text]) =>
            <button key={value} type="button" role="radio" aria-checked={filter === value} onClick={() => setFilter(value)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${filter === value ? "border-primary bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{text}</button>)}
        </div>
        <div className="max-h-96 overflow-auto border-t"><table className="w-full text-sm">
          <thead className="sticky top-0 bg-card"><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-3 py-2">Sheet</th><th className="px-3 py-2">Row</th>
            {columnsShown.map(name => <th key={name} className={`px-3 py-2 ${totalsOf[kind].includes(name) ? "text-right" : ""}`}>{label(name)}</th>)}<th className="px-3 py-2">Status</th></tr></thead>
          <tbody>{listed.slice(0, 500).map(({ row, index }) => <tr key={index} className="border-b last:border-0">
            <td className="whitespace-nowrap px-3 py-1.5">{String(row.sheet)}</td><td className="px-3 py-1.5 tabular-nums">{String(row.line)}</td>
            {columnsShown.map(name => <td key={name} className={`whitespace-nowrap px-3 py-1.5 tabular-nums ${totalsOf[kind].includes(name) ? "text-right" : ""}`}>
              {name === "day" && row.day ? dayLabel(String(row.day)) : totalsOf[kind].includes(name) && shown(row[name]) !== "" ? figure(numberOf(row[name])) : shown(row[name])}</td>)}
            <td className="px-3 py-1.5">{problemAt.has(index) ? <span className="text-destructive">{problemAt.get(index)}</span> : <Pill tone="ok">Ready</Pill>}</td></tr>)}</tbody>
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
