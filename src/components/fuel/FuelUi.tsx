import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { errorMessage, selectClass } from "@/components/station/StationControls";
import { Export } from "@/components/station/StationReports";
import type { ExportColumn } from "@/lib/exportCsv";

export function Icon({ name, className = "", size = 20 }: { name: string; className?: string; size?: number }) {
  return <span aria-hidden="true" className={`material-symbols-outlined shrink-0 select-none leading-none ${className}`} style={{ fontSize: size }}>{name}</span>;
}

const dots: Record<string, string> = { Petrol: "bg-amber-500", Diesel: "bg-blue-700 dark:bg-blue-400", Kerosene: "bg-slate-500" };
export function FuelDot({ type }: { type: string }) {
  return <span aria-hidden="true" className={`mr-2 inline-block h-2.5 w-2.5 shrink-0 rounded-sm align-[1px] ${dots[type] ?? "bg-muted-foreground"}`} />;
}
export const fuelBar = (type: string) => dots[type] ?? "bg-muted-foreground";

export function Pill({ tone = "idle", children }: { tone?: "ok" | "warn" | "bad" | "idle" | "live"; children: ReactNode }) {
  const tones = {
    ok: "border-primary/60 text-teal-800 dark:text-teal-200",
    live: "border-primary text-teal-800 dark:text-teal-200",
    warn: "border-amber-600/60 text-amber-800 dark:text-amber-200",
    bad: "border-destructive/60 bg-destructive/10 text-destructive",
    idle: "border-border text-muted-foreground",
  };
  return <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>
    {tone === "live" && <span className="h-1.5 w-1.5 rounded-full bg-current" />}{children}
  </span>;
}

const BoxActions = createContext<HTMLElement | null>(null);

export function Box({ title, icon, note, actions, children, flush = false }: {
  title: ReactNode; icon?: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return <BoxActions.Provider value={slot}><section className="rounded-xl border bg-card text-card-foreground">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">{icon && <Icon name={icon} className="text-primary" />}{title}</h2>
        {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 empty:hidden">{actions}<span ref={setSlot} className="contents" /></div>
    </header>
    <div className={flush ? "" : "p-4"}>{children}</div>
  </section></BoxActions.Provider>;
}

export function MoreDetails({ hint, open = false, children }: { hint: string; open?: boolean; children: ReactNode }) {
  return <details open={open} className="group rounded-lg border sm:col-span-2 lg:col-span-full">
    <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
      <Icon name="chevron_right" size={18} className="transition-transform group-open:rotate-90" />More details<span className="font-normal text-muted-foreground">{hint}</span>
    </summary>
    <div className="grid gap-4 border-t p-3 sm:grid-cols-2">{children}</div>
  </details>;
}

export function Figures({ items }: { items: { label: string; value: ReactNode; note?: ReactNode; bad?: boolean }[] }) {
  return <dl className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card lg:grid-cols-4">
    {items.map(item => <div key={item.label} className="border-b border-r p-4 last:border-r-0 lg:border-b-0 [&:nth-child(2)]:max-lg:border-r-0">
      <dt className="text-xs text-muted-foreground">{item.label}</dt>
      <dd className={`mt-1 text-xl font-bold tabular-nums tracking-tight ${item.bad ? "text-destructive" : ""}`}>{item.value}</dd>
      {item.note && <dd className="text-xs text-muted-foreground">{item.note}</dd>}
    </div>)}
  </dl>;
}

export type Column<T> = { label: string; value: (row: T) => string | number | null | undefined; show?: (row: T) => ReactNode; numeric?: boolean; total?: (rows: T[]) => number; format?: (value: number) => string; optional?: boolean };

export type Measures<T> = { sum: (label: string, pick: (row: T) => number, optional?: boolean) => Column<T> };
const measures = <T,>(): Measures<T> => ({ sum: (label, pick, optional) => ({ label, optional, numeric: true, value: row => Math.round(pick(row)) / 100,
  format: value => value.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), total: rows => Math.round(rows.reduce((t, row) => t + (pick(row) || 0), 0)) / 100 }) });

export const columnsOf = <T,>(given: Column<T>[] | ((measure: Measures<T>) => Column<T>[])) => typeof given === "function" ? given(measures<T>()) : given;
export const toExport = <T,>(columns: Column<T>[]): ExportColumn<T>[] => columns.map(column => ({ label: column.label, value: column.value, total: column.total }));
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const periodLine = (from: string, to: string) => `Period: ${shortDay(from)} to ${shortDay(to)}`;

export function SumTable<T>({ columns: given, rows, empty = "Nothing recorded in this period.", rowKey, onRow, exportName, exportTitle, exportPeriod }: {
  columns: Column<NoInfer<T>>[] | ((measure: Measures<NoInfer<T>>) => Column<NoInfer<T>>[]); rows: T[]; empty?: string; rowKey: (row: NoInfer<T>) => string; onRow?: (row: NoInfer<T>) => void; exportName?: string; exportTitle?: string; exportPeriod?: string;
}) {
  const all = columnsOf<T>(given);
  const range = exportName?.match(/(\d{4}-\d{2}-\d{2})-(\d{4}-\d{2}-\d{2})$/);
  const subtitle = exportPeriod ?? (range ? periodLine(range[1], range[2]) : undefined);
  const choosable = all.length > 6 && !!exportName;
  const storeKey = `columns.${(exportName ?? "").replace(/-\d{4}-\d{2}.*$/, "")}`;
  const [hidden, setHidden] = useState<string[]>(() => {
    try { const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null"); if (Array.isArray(saved)) return saved; } catch { }
    return all.filter(column => column.optional).map(column => column.label);
  });
  const columns = choosable ? all.filter(column => !hidden.includes(column.label)) : all;
  const totals = columns.some(column => column.total);
  const exportColumns = toExport(all);
  const slot = useContext(BoxActions);
  function toggle(label: string) {
    const next = hidden.includes(label) ? hidden.filter(item => item !== label) : [...hidden, label];
    setHidden(next);
    try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { }
  }
  const tools = (exportName && rows.length > 0) || choosable ? <>
    {choosable && <ColumnsMenu labels={all.slice(1).map(column => column.label)} hidden={hidden} onToggle={toggle} />}
    {exportName && rows.length > 0 && <Export name={exportName} title={exportTitle} subtitle={subtitle} rows={rows} columns={exportColumns} />}
  </> : null;
  return <div>
    {tools && (slot ? createPortal(tools, slot) : <div className="flex justify-end gap-2 border-b px-4 py-2">{tools}</div>)}
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
          {columns.map(column => <th key={column.label} scope="col" className={`whitespace-nowrap px-3 py-2 font-semibold ${column.numeric ? "text-right" : ""}`}>{column.label}</th>)}
        </tr></thead>
        <tbody>
          {rows.length ? rows.map(row => <tr key={rowKey(row)} onClick={onRow ? () => onRow(row) : undefined}
            onKeyDown={onRow ? event => { if (event.key === "Enter") onRow(row); } : undefined} tabIndex={onRow ? 0 : undefined}
            className={`border-b last:border-0 ${onRow ? "cursor-pointer hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none" : ""}`}>
            {columns.map(column => <td key={column.label} className={`px-3 py-2 tabular-nums ${column.numeric ? "whitespace-nowrap text-right" : ""}`}>
              {column.show ? column.show(row) : column.numeric && typeof column.value(row) === "number" ? (column.format ?? String)(column.value(row) as number) : column.value(row)}
            </td>)}
          </tr>) : <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-muted-foreground">{empty}</td></tr>}
        </tbody>
        {totals && rows.length > 0 && <tfoot><tr className="border-t bg-muted/40 font-semibold">
          {columns.map((column, index) => <td key={column.label} className={`px-3 py-2 tabular-nums ${column.numeric ? "whitespace-nowrap text-right" : ""}`}>
            {column.total ? (column.format ?? String)(column.total(rows)) : index === 0 ? "Total" : ""}
          </td>)}
        </tr></tfoot>}
      </table>
    </div>
  </div>;
}

function ColumnsMenu({ labels, hidden, onToggle }: { labels: string[]; hidden: string[]; onToggle: (label: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const shown = labels.filter(label => !hidden.includes(label)).length;
  return <div ref={box} className="relative inline-block">
    <Button variant="ghost" size="sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Icon name="view_column" size={18} />Columns<span className="text-xs text-muted-foreground">{shown}/{labels.length}</span>
    </Button>
    {open && <div role="menu" className="absolute right-0 z-50 mt-1 max-h-80 w-52 overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-md">
      {labels.map(label => <label key={label} role="menuitemcheckbox" aria-checked={!hidden.includes(label)} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-muted">
        <input type="checkbox" checked={!hidden.includes(label)} onChange={() => onToggle(label)} className="h-4 w-4 accent-[hsl(var(--primary))]" />{label}</label>)}
    </div>}
  </div>;
}

export const sumOf = <T,>(pick: (row: T) => number) => (rows: T[]) => rows.reduce((total, row) => total + (pick(row) || 0), 0);

export function Notice({ tone = "info", children }: { tone?: "info" | "bad"; children: ReactNode }) {
  return <div className={`flex items-start gap-3 rounded-lg px-4 py-3 text-sm ${tone === "bad" ? "bg-destructive/10" : "bg-blue-500/10"}`}>
    <Icon name={tone === "bad" ? "lock" : "info"} className={tone === "bad" ? "text-destructive" : "text-blue-700 dark:text-blue-300"} />
    <div className="min-w-0">{children}</div>
  </div>;
}

export function Loading({ what = "records" }: { what?: string }) {
  return <p className="text-sm text-muted-foreground">Loading {what}…</p>;
}

export function InlineForm({ onSave, success, children, submit, wide = true }: {
  onSave: (fields: Record<string, string>, form: HTMLFormElement) => Promise<unknown>; success?: string; children: ReactNode; submit: string; wide?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await onSave(Object.fromEntries(new FormData(form)) as Record<string, string>, form);
      form.reset();
      if (success) toast.success(success);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={handle}>
    <fieldset disabled={busy} className="space-y-4">
      <div className={`grid gap-4 sm:grid-cols-2 ${wide ? "lg:grid-cols-3" : ""}`}>{children}</div>
      <div className="flex items-center gap-3"><Button type="submit">{busy ? "Saving…" : submit}</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}</div>
    </fieldset>
  </form>;
}

export function Choices({ label, name, options, value, defaultValue, onChange, required = true, placeholder }: {
  label: string; name?: string; options: { id: string; name: string }[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; required?: boolean; placeholder?: string;
}) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>
    <select id={id} name={name} required={required} className={selectClass} value={value} defaultValue={defaultValue} onChange={event => onChange?.(event.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
    </select></div>;
}
