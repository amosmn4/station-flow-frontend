import { isValidElement, useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { money } from "./operations";

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Please try again.";
export const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent>{children}</CardContent></Card>;
}

export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} {...props} /></div>;
}

export function Choice({ label, options, name, value, onChange, placeholder, optional = false }: {
  label: string; name?: string; options: { id: string; name: string }[];
  value?: string; onChange?: (value: string) => void; placeholder?: string; optional?: boolean;
}) {
  const id = useId();
  return <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <select id={id} className={selectClass} name={name} required={!optional} value={value} onChange={event => onChange?.(event.target.value)}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
    </select>
  </div>;
}

export function Form({ children, label, onSave, success, disabled = false, reset = true, trigger }: {
  children: ReactNode; label: string; onSave: (fields: Record<string, string>) => Promise<unknown>;
  success?: string; disabled?: boolean; reset?: boolean; trigger?: string;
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
    <DialogTrigger asChild><Button disabled={disabled}>{trigger ?? label}</Button></DialogTrigger>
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

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

type Row = { id: string; cells: ReactNode[] };

function cellText(cell: ReactNode): string {
  if (typeof cell === "string" || typeof cell === "number") return String(cell);
  if (Array.isArray(cell)) return cell.map(cellText).join(" ");
  return isValidElement<{ children?: ReactNode }>(cell) ? cellText(cell.props.children) : "";
}

export function Pager({ total, page, size, onPage }: {
  total: number; page: number; size: number; onPage: (page: number) => void;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
    <span>{total} records · Page {page} of {last}</span>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <Button variant="outline" size="sm" disabled={page >= last} onClick={() => onPage(page + 1)}>Next</Button>
    </div>
  </div>;
}

export function DataTable({ headings, rows, empty }: { headings: string[]; rows: Row[]; empty?: string }) {
  const [search, setSearch] = useState("");
  const [column, setColumn] = useState("all");
  const [size, setSize] = useState("20");
  const [page, setPage] = useState(1);
  const searchable = headings.map((name, index) => ({ name, id: String(index) }))
    .filter(option => !["Action", "Details"].includes(option.name));
  const filtered = rows.filter(row => {
    const cells = column === "all" ? searchable.map(item => row.cells[Number(item.id)]) : [row.cells[Number(column)]];
    return cells.some(cell => cellText(cell).toLowerCase().includes(search.trim().toLowerCase()));
  });
  const limit = Number(size);
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / limit)));
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Search records" type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
      <Choice label="Filter by column" value={column} onChange={value => { setColumn(value); setPage(1); }}
        options={[{ id: "all", name: "All columns" }, ...searchable]} />
      <Choice label="Rows per page" value={size} options={NamedOptions(["10", "20", "50"])}
        onChange={value => { setSize(value); setPage(1); }} />
    </div>
    <TableRows headings={headings} rows={filtered.slice((current - 1) * limit, current * limit)}
      empty={rows.length ? "No matching records." : empty} />
    <Pager total={filtered.length} page={current} size={limit} onPage={setPage} />
  </div>;
}

export function ModuleTabs({ tabs }: { tabs: { label: string; render: () => ReactNode }[] }) {
  const [active, setActive] = useState(0);
  return <div className="space-y-4">
    <nav aria-label="Module views" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
      {tabs.map((tab, index) => <Button key={tab.label} size="sm" aria-pressed={index === active}
        variant={index === active ? "secondary" : "ghost"} className={index === active ? "bg-background shadow-sm" : ""}
        onClick={() => setActive(index)}>{tab.label}</Button>)}
    </nav>
    <div key={active}>{tabs[active].render()}</div>
  </div>;
}

export function TableRows({ headings, rows, empty = "No records yet." }: {
  headings: string[]; rows: { id: string; cells: ReactNode[] }[]; empty?: string;
}) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <div className="overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead><tr className="border-b bg-muted/50">
        {headings.map(heading => <th scope="col" className="whitespace-nowrap p-3 font-medium" key={heading}>{heading}</th>)}
      </tr></thead>
      <tbody>{rows.map(row => <tr className="border-b last:border-0" key={row.id}>
        {row.cells.map((cell, index) => <td className="p-3" key={headings[index]}>{cell}</td>)}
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
