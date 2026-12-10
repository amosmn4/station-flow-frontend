import { forwardRef, isValidElement, useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, Pencil, Trash2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { money } from "./operations";

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Please try again.";
export const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4"><CardTitle className="text-base">{title}</CardTitle>{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}</CardHeader><CardContent>{children}</CardContent></Card>;
}

export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} {...props} /></div>;
}

export function Choice({ label, options, name, value, defaultValue, onChange, placeholder, optional = false }: {
  label: string; name?: string; options: { id: string; name: string }[];
  value?: string; defaultValue?: string; onChange?: (value: string) => void; placeholder?: string; optional?: boolean;
}) {
  const id = useId();
  return <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <select id={id} className={selectClass} name={name} required={!optional} value={value} defaultValue={defaultValue} onChange={event => onChange?.(event.target.value)}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
    </select>
  </div>;
}

export function Form({ children, label, onSave, success, disabled = false, reset = true, trigger, variant = "default", rowAction }: {
  children: ReactNode; label: string; onSave: (fields: Record<string, string>) => Promise<unknown>;
  success?: string; disabled?: boolean; reset?: boolean; trigger?: string; rowAction?: "edit" | "delete"; variant?: "default" | "outline" | "ghost" | "brand" | "destructive" | "secondary" | "gold";
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await onSave(Object.fromEntries(new FormData(form)) as Record<string, string>);
      if (reset) form.reset();
      if (success) toast.success(success);
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return <Dialog open={open} onOpenChange={value => { if (!busy) { setOpen(value); setError(""); } }}>
    <DialogTrigger asChild>{rowAction
      ? <RowAction action={rowAction} label={trigger ?? label} disabled={disabled} />
      : <Button variant={variant} size="sm" disabled={disabled}>{trigger ?? label}</Button>}</DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[90vh] w-[95vw] overflow-y-auto">
      <DialogTitle>{trigger ?? label}</DialogTitle>
      <form onSubmit={submit} className="space-y-4">
    <fieldset disabled={busy || disabled} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
      <Button type="submit">{busy ? "Saving…" : label}</Button>
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </form></DialogContent></Dialog>;
}

const rowStyles = { view: ["rowView", Eye], edit: ["rowEdit", Pencil], delete: ["rowDelete", Trash2] } as const;
export const RowAction = forwardRef<HTMLButtonElement, ButtonProps & {
  action: keyof typeof rowStyles; label: string;
}>(({ action, label, children, ...props }, ref) => {
  const [variant, Icon] = rowStyles[action];
  return <Button ref={ref} {...props} aria-label={label} title={label} variant={variant} size="rowIcon">
    {children ?? <Icon aria-hidden="true" />}
  </Button>;
});
RowAction.displayName = "RowAction";

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

type Row = { id: string; cells: ReactNode[] };

function cellText(cell: ReactNode): string {
  if (typeof cell === "string" || typeof cell === "number") return String(cell);
  if (Array.isArray(cell)) return cell.map(cellText).join(" ");
  return isValidElement<{ children?: ReactNode }>(cell) ? cellText(cell.props.children) : "";
}

export function Pager({ total, page, size, onPage, onSize }: {
  total: number; page: number; size: number; onPage: (page: number) => void; onSize?: (size: string) => void;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
    <span>{total} records · Page {page} of {last}</span>
    <div className="flex flex-wrap items-center gap-2">
      {onSize && <label className="flex items-center gap-1 text-muted-foreground">Rows <select className="h-8 w-auto rounded-md border bg-background px-2 text-foreground" value={size} onChange={event => onSize(event.target.value)}>{[10,20,50].map(value => <option key={value}>{value}</option>)}</select></label>}
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <Button variant="outline" size="sm" disabled={page >= last} onClick={() => onPage(page + 1)}>Next</Button>
    </div>
  </div>;
}

export function DataTable({ headings, rows, empty, alwaysPaginate, stockColumn }: { headings: string[]; rows: Row[]; empty?: string; alwaysPaginate?: boolean; stockColumn?: number }) {
  const [stockFilter, setStockFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [column, setColumn] = useState("all");
  const [size, setSize] = useState("20");
  const [page, setPage] = useState(1);
  const searchable = headings.map((name, index) => ({ name, id: String(index) }))
    .filter(option => !["Action", "Details"].includes(option.name));
  const filtered = rows.filter(row => {
    if (stockColumn !== undefined && stockFilter !== "all" &&
      (Number(row.cells[stockColumn]) > 0) !== (stockFilter === "in")) return false;
    const cells = column === "all" ? searchable.map(item => row.cells[Number(item.id)]) : [row.cells[Number(column)]];
    return cells.some(cell => cellText(cell).toLowerCase().includes(search.trim().toLowerCase()));
  });
  const limit = Number(size);
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / limit)));
  return <div className="space-y-3">
    {rows.length > 0 && <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-[10rem] max-w-sm flex-1"><Field label="Search records" placeholder="Search records…" type="search" value={search}
        onChange={event => { setSearch(event.target.value); setPage(1); }} /></div>
      <div className="w-auto max-w-[12rem]"><Choice label="Search in" value={column}
        onChange={value => { setColumn(value); setPage(1); }}
        options={[{ id: "all", name: "All columns" }, ...searchable]} /></div>
      {stockColumn !== undefined && <div className="w-40"><Choice label="Stock status" value={stockFilter}
        onChange={value => { setStockFilter(value); setPage(1); }}
        options={[{ id: "all", name: "All stock" }, { id: "in", name: "In stock" }, { id: "out", name: "Out of stock" }]} /></div>}
    </div>}
    <TableRows headings={headings} rows={filtered.slice((current - 1) * limit, current * limit)}
      empty={rows.length ? "No matching records." : empty} />
    {(alwaysPaginate || rows.length > 0) && <Pager total={filtered.length} page={current} size={limit} onPage={setPage}
      onSize={value => { setSize(value); setPage(1); }} />}
  </div>;
}

export function ModuleTabs({ tabs, scope, actions }: {
  tabs: { label: string; tone?: "teal" | "gold" | "amber"; render: () => ReactNode }[]; scope?: string; actions?: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const [local, setLocal] = useState(0);
  const [visited, setVisited] = useState<string[]>([]);
  const active = scope ? Math.max(0, tabs.findIndex(tab => tab.label === params.get(scope))) : local;
  function select(index: number) {
    setVisited(previous => [...new Set([...previous, tabs[active].label])]);
    if (scope) {
      const next = new URLSearchParams(params);
      next.set(scope, tabs[index].label);
      setParams(next, { replace: true });
    } else setLocal(index);
  }
  return <div className="space-y-4">
    <nav aria-label="Module views" className="flex gap-1 overflow-x-auto border-b pb-1">
      {tabs.map((tab, index) => <Button key={tab.label} size="sm" aria-pressed={index === active}
        variant={index === active ? "default" : "ghost"} className={`shrink-0 ${tab.tone ? {
          teal: "bg-primary text-primary-foreground hover:bg-primary/90",
          gold: "bg-[#FFAA01] text-[#271800] hover:bg-amber-400",
          amber: "bg-[#9C5600] text-white hover:bg-[#814600]",
        }[tab.tone] : ""} ${tab.tone && index === active ? "underline underline-offset-4 ring-2 ring-inset ring-current font-bold" : ""}`}
        onClick={() => select(index)}>{tab.label}</Button>)}
      {actions && <div className="ml-1 shrink-0">{actions}</div>}
    </nav>
    {tabs.map((tab, index) => (index === active || visited.includes(tab.label)) &&
      <div key={tab.label} hidden={index !== active}>{tab.render()}</div>)}
  </div>;
}

export function TableRows({ headings, rows, empty = "No records yet." }: {
  headings: string[]; rows: { id: string; cells: ReactNode[] }[]; empty?: string;
}) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <div className="overflow-x-auto">
    <table className="w-full text-left text-sm max-sm:block" role="table">
      <thead className="max-sm:sr-only"><tr className="border-b bg-muted/50">
        {headings.map(heading => <th scope="col" className="whitespace-nowrap px-2 py-1.5 font-medium" key={heading}>{heading}</th>)}
      </tr></thead>
      <tbody className="max-sm:block" role="rowgroup">{rows.map(row => <tr role="row" className="border-b last:border-0 max-sm:grid max-sm:grid-cols-2 max-sm:gap-1 max-sm:py-1.5" key={row.id}>
        {row.cells.map((cell, index) => <td role="cell" className="px-2 py-1 max-sm:block max-sm:min-w-0 max-sm:break-words max-sm:p-1" key={headings[index]}><span className="mb-1 block text-xs text-muted-foreground sm:hidden">{headings[index]}</span>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function Totals({ values }: { values: [string, number][] }) {
  return <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
    {values.map(([label, cents]) => <div className="rounded-lg border bg-card p-3" key={label}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`mt-1 font-semibold tabular-nums ${cents < 0 ? "text-destructive" : ""}`}>{money(cents)}</dd>
    </div>)}
  </dl>;
}

export const NamedOptions = (values: readonly string[]) => values.map(name => ({ id: name, name }));

export type FilterSpec = { key: string; label: string; all?: string; options?: { id: string; name: string }[] };
export function FilterBar({ specs, values, onChange }: {
  specs: FilterSpec[]; values: Record<string, string>; onChange: (values: Record<string, string>) => void;
}) {
  const set = (key: string, value: string) => onChange({ ...values, [key]: value });
  const active = specs.some(spec => values[spec.key]);
  return <div className="mb-3 flex flex-wrap items-end gap-3">
    {specs.map(spec => spec.options
      ? <div key={spec.key} className="w-auto min-w-[9rem] max-w-[14rem]"><Choice label={spec.label} optional value={values[spec.key] ?? ""}
          onChange={value => set(spec.key, value)} options={[{ id: "", name: spec.all ?? "All" }, ...spec.options]} /></div>
      : <div key={spec.key} className="w-40"><Field label={spec.label} type="date" value={values[spec.key] ?? ""}
          min={spec.key === "to" ? values.from || undefined : undefined} max={spec.key === "from" ? values.to || undefined : undefined}
          onChange={event => set(spec.key, event.target.value)} /></div>)}
    {active && <Button variant="ghost" size="sm" onClick={() => onChange(Object.fromEntries(specs.map(spec => [spec.key, ""])))}>Clear filters</Button>}
  </div>;
}


export function VarianceCell({ value, format = money }: { value: number; format?: (value: number) => string }) {
  const color = value < 0 ? "bg-red-500/15 text-red-800 dark:text-red-200" :
    value > 0 ? "bg-amber-500/20 text-amber-900 dark:text-amber-100" : "bg-primary/15 text-teal-900 dark:text-teal-100";
  const status = value < 0 ? "Shortage" : value > 0 ? "Excess" : "Balanced";
  return <span className={`inline-flex rounded px-2 py-0.5 font-medium tabular-nums ${color}`} title={status}>
    <span aria-hidden="true" className="mr-1">{value < 0 ? "↓" : value > 0 ? "↑" : "✓"}</span>
    <span className="sr-only">{status}: </span>{format(value)}
  </span>;
}
