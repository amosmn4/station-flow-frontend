import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Choice, DataTable, Field, FilterBar, Form, NamedOptions, Panel, RowAction, VarianceCell, errorMessage } from "./StationControls";
import { RecordActions } from "./RecordActions";
import { money, read, today, write, type Module, type Staff, type Stock } from "./operations";
import { workCatalog, type WorkKind } from "./workCatalog";

type WorkRow = { id: string; kind: WorkKind; reference: string; status: string; details: Record<string, string | number> };
type WorkData = { rows: WorkRow[]; clients: Staff[] };
type WorkField = { key: string; label: string; type: string; optional?: boolean; options?: readonly string[] };
type Props = { path: string; stock: Stock[]; staff: Staff[]; refresh: () => Promise<unknown>; admin?: boolean };

const groups: Partial<Record<Module, WorkKind[]>> = {
  LPG: ["cylinders", "refills", "exchanges", "lpgOrders"],
  "Auto Services": ["jobs", "servicePrices", "quotes", "warranties"],
  "Car Wash": ["washQueue", "washPackages", "washBookings"],
  Water: ["waterProduction", "waterPackages", "machines", "equipmentService", "deliveries"],
  Inventory: ["suppliers", "receipts", "orders", "counts"],
};

const calculated: Partial<Record<WorkKind, WorkField[]>> = {
  counts: [{ key: "previous", label: "Previous balance", type: "whole" }, { key: "variance", label: "Adjustment", type: "variance" }],
  orders: [{ key: "received", label: "Received", type: "whole" }],
  lpgOrders: [{ key: "invoiceReference", label: "Credit invoice", type: "text" }],
  jobs: [{ key: "estimate", label: "Estimated total", type: "money" }, { key: "actual", label: "Actual total", type: "money" }],
  quotes: [{ key: "total", label: "Total", type: "money" }],
  servicePrices: [{ key: "total", label: "Total", type: "money" }],
  waterProduction: [{ key: "net", label: "Net litres", type: "whole" }],
  waterPackages: [{ key: "perLitre", label: "KES per litre", type: "money" }],
  deliveries: [{ key: "variance", label: "Delivery variance (L)", type: "variance" }],
};

export function useWork(path: string) {
  return useQuery({ queryKey: ["operations", path, "work-records"], queryFn: () => read<WorkData>(path + "/work-records") });
}

export function workTabs(module: Module, props: Props) {
  return (groups[module] ?? []).map(kind => ({
    label: workCatalog[kind].label, render: () => <WorkList key={kind} kind={kind} {...props} />,
  }));
}

export const hints: Partial<Record<WorkKind, string>> = {
  suppliers: "Companies you buy stock from. You can also add a supplier straight from any supplier dropdown.",
  orders: "Optional. Record what you ordered so goods receipts can be checked against it.",
  receipts: "Stock delivered by a supplier. Posting adds the quantity to stock.",
  counts: "Physical count of an item. An administrator approves the difference before stock changes.",
  cylinders: "Optional. Register individual cylinder serials only if you track cylinders one by one.",
  refills: "Refilled cylinders received from your supplier. Posting adds full cylinders and, if selected, removes empties.",
  exchanges: "A customer returns an empty cylinder and pays for gas. Posting removes one full and adds one empty.",
  lpgOrders: "Cylinders taken on account by a fleet client. Posting removes stock and creates a credit invoice.",
  jobs: "Open a job card when a vehicle arrives. Complete it with the actual labour and parts to record usage.",
  servicePrices: "Your standard prices for garage services. Set these up first.",
  quotes: "Price estimates given to customers before work starts.",
  warranties: "Warranty given on completed work, with its expiry date.",
  washPackages: "Your wash menu and prices. Set these up first.",
  washQueue: "Vehicles waiting or being washed. Completing a wash records any supplies used.",
  washBookings: "Appointments booked ahead of time.",
  machines: "Water purification equipment. Production can only be posted against an operational machine.",
  equipmentService: "Service and maintenance history for water equipment.",
  waterProduction: "Litres produced. Posting adds the net litres to water stock.",
  waterPackages: "Water sizes and prices.",
  deliveries: "Bulk water loaded for delivery. Dispatching removes the litres from stock.",
};

function SupplierChoice({ field, options, defaultValue }: { field: WorkField; options: Staff[]; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  return <>
    <Choice name={field.key} label={field.label} value={value} onChange={setValue} optional={field.optional}
      placeholder={field.optional ? "None" : "Select supplier"} options={[...options, { id: "new", name: "+ Add new supplier" }]} />
    {value === "new" && <>
      <Field name="newSupplierName" label="New supplier name" required maxLength={120} />
      <Field name="newSupplierPhone" label="Supplier phone (optional)" type="tel" maxLength={60} />
    </>}
  </>;
}

export function workFieldTools(kind: WorkKind, { stock, staff, data }: { stock: Stock[]; staff: Staff[]; data?: WorkData }) {
  const spec: { label: string; status: string; fields: readonly WorkField[]; action?: string } = workCatalog[kind];
  function optionsFor(field: WorkField, activeOnly = true): Staff[] | undefined {
    if (field.options) return NamedOptions([...field.options]);
    if (field.type === "stock") return stock.filter(item => {
      if (!activeOnly) return true;
      if (groups.LPG?.includes(kind)) return item.module === "LPG";
      if (groups.Water?.includes(kind)) return item.module === "Water" && (!["waterProduction", "deliveries"].includes(kind) || /^(l|litres?|liters?)$/i.test(item.unit.trim()));
      if (kind === "jobs") return ["Auto Services", "Inventory"].includes(item.module);
      if (kind === "washQueue") return ["Car Wash", "Inventory"].includes(item.module);
      return true;
    }).map(item => ({ id: item.id, name: `${item.name} · ${item.quantity} ${item.unit}` }));
    if (field.type === "staff") return staff;
    if (field.type === "client") return data?.clients ?? [];
    if (Object.prototype.hasOwnProperty.call(workCatalog, field.type)) {
      return (data?.rows ?? []).filter(row => row.kind === field.type)
        .map(row => ({ id: row.id, name: row.details.name ? `${row.reference} · ${row.details.name}` : row.reference }));
    }
  }

  function formFields(row?: WorkRow) {
    return spec.fields.filter(field => !(kind === "deliveries" && field.key === "delivered")).map(field => {
      const value = row?.details[field.key];
      const options = optionsFor(field);
      if (field.type === "suppliers" && options) return <SupplierChoice key={field.key} field={field} options={options} defaultValue={String(value ?? "")} />;
      if (options) {
        const locked = kind === "cylinders" && (row?.details.lastExchange || row?.details.refillBatch) && ["stockId", "condition", "availability"].includes(field.key);
        return <Choice key={field.key} name={field.key} label={field.label} options={locked ? options.filter(option => option.id === value) : options}
          defaultValue={String(value ?? "")} placeholder={locked ? undefined : field.optional ? "None" : "Select…"} optional={field.optional} />;
      }
      const numeric = ["quantity", "whole", "money", "decimal"].includes(field.type);
      return <Field key={field.key} name={field.key} label={field.label} type={numeric ? "number" : field.type}
        required={!field.optional} maxLength={numeric ? undefined : 120}
        min={numeric ? field.type === "quantity" ? 1 : field.type === "decimal" ? 0.001 : 0 : undefined}
        step={field.type === "money" ? ".01" : field.type === "decimal" ? ".001" : numeric ? "1" : undefined}
        defaultValue={value ?? (field.key === "date" ? today() : field.key === "quantity" && kind === "exchanges" ? 1 : undefined)} />;
    });
  }
  return { spec, optionsFor, formFields };
}

export function ReferenceField({ kind }: { kind: WorkKind }) {
  return <Field name="reference" label={kind === "cylinders" ? "Serial number (optional)" : "Reference (optional)"} maxLength={80}
    placeholder="Generated automatically" />;
}

function WorkList({ kind, path, stock, staff, admin, refresh }: Props & { kind: WorkKind }) {
  const query = useWork(path);
  const [filter, setFilter] = useState<Record<string, string>>({});
  const { spec, optionsFor, formFields } = workFieldTools(kind, { stock, staff, data: query.data });
  const location = `${path}/work-records/${kind}`;
  const rows = (query.data?.rows ?? []).filter(row => row.kind === kind);
  const fields = [...spec.fields, ...(calculated[kind] ?? [])];
  const identity = kind === "cylinders" ? "Serial number" : "Reference";

  function display(row: WorkRow, field: WorkField) {
    const value = row.details[field.key];
    if (value == null) return "—";
    if (field.type === "variance") return <VarianceCell value={Number(value)} format={String} />;
    if (field.type === "money") return money(Math.round(Number(value) * 100));
    return optionsFor(field, false)?.find(option => option.id === value)?.name ?? value;
  }

  async function save(url: string, values: Record<string, string>) {
    await write(url, values);
    await Promise.all([query.refetch(), refresh()]);
  }

  return <Panel title={spec.label} actions={<Form trigger="Add record" label="Save record" disabled={!query.isSuccess} onSave={values => save(location, values)}>
    <ReferenceField kind={kind} />
    {formFields()}
  </Form>}>
    {hints[kind] && <p className="mb-3 text-sm text-muted-foreground">{hints[kind]}</p>}
    {query.isPending && <p>Loading records…</p>}
    {query.error && <p role="alert" className="text-destructive">{errorMessage(query.error)}</p>}
    {query.isSuccess && <>
      <FilterBar values={filter} onChange={setFilter} specs={[
        ...(spec.fields.some(field => field.key === "date") ? [{ key: "from", label: "From" }, { key: "to", label: "To" }] : []),
        { key: "status", label: "Status", all: "All statuses", options: NamedOptions([...new Set(rows.map(row => row.status))]) },
      ]} />
      <DataTable alwaysPaginate headings={[identity, "Status", ...fields.map(field => field.label), "Action"]}
        rows={rows.filter(row => (!filter.status || row.status === filter.status) &&
          (!filter.from || String(row.details.date ?? "") >= filter.from) && (!filter.to || String(row.details.date ?? "") <= filter.to)).map(row => {
          const detailUrl = `${location}/${row.id}`;
          return { id: row.id, cells: [row.reference, row.status, ...fields.map(field => display(row, field)),
            <div className="flex items-center gap-1">
              <Dialog><DialogTrigger asChild><RowAction action="view" label="View record" /></DialogTrigger>
                <DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto">
                  <DialogTitle>{row.reference}</DialogTitle>
                  <dl className="grid grid-cols-2 gap-2">
                    <dt>Status</dt><dd>{row.status}</dd>
                    {row.details.cancellationReason && <><dt>Cancellation reason</dt><dd>{row.details.cancellationReason}</dd></>}
                    {fields.map(field => <div key={field.key} className="contents"><dt>{field.label}</dt><dd>{display(row, field)}</dd></div>)}
                  </dl>
                </DialogContent>
              </Dialog>
              {row.status === spec.status && <Form rowAction="edit" trigger="Edit record" label="Save changes" onSave={values => save(detailUrl + "/edit", values)}>
                {formFields(row)}
              </Form>}
              {row.status === spec.status && spec.action && (kind !== "counts" || admin) &&
                <Form trigger={spec.action} label="Confirm" variant="brand" onSave={values => save(detailUrl + "/advance", values)}>
                  <p>Confirm this action for {row.reference}.</p>
                </Form>}
              {row.status === spec.status && (spec.action || kind === "orders") &&
                <Form rowAction="delete" trigger="Cancel record" label="Cancel record" onSave={values => save(detailUrl + "/cancel", values)}>
                  <Field name="reason" label="Cancellation reason" required maxLength={120} />
                </Form>}
              {kind === "deliveries" && row.status === "In transit" &&
                <Form trigger="Record delivery" label="Save delivery" onSave={values => save(detailUrl + "/edit", values)}>
                  <Field label="Delivered litres" name="delivered" type="number" min="0" max={row.details.loaded} required />
                </Form>}
            </div>] };
        })} />
    </>}
  </Panel>;
}

export function StockCatalogue({ module, stock, path, refresh }: Omit<Props, "staff"> & { module: Module }) {
  const query = useWork(path);
  const suppliers = (query.data?.rows ?? []).filter(row => row.kind === "suppliers")
    .map(row => ({ id: row.id, name: String(row.details.name) }));
  const all = module === "Inventory";
  const items = all ? stock : stock.filter(item => item.module === module);
  const metadata = [
    { name: "sku", label: module === "Lubricants" ? "Product code" : "SKU" },
    { name: "category", label: "Category" },
    { name: "grade", label: "Grade" },
    { name: "packSize", label: "Pack size" },
    { name: "costPrice", label: "Unit cost (KES)", step: ".01" },
    { name: "sellingPrice", label: "Selling price (KES)", step: ".01" },
    { name: "reorderLevel", label: "Reorder level", step: "1" },
  ] as const;
  function catalogueFields(item?: Stock) {
    return <>
      {all && !item && <Choice label="Module" name="module" defaultValue="Inventory" options={NamedOptions(["Inventory", "LPG", "Water", "Auto Services", "Car Wash", "Lubricants"])} />}
      <Field name="name" label="Item name" required maxLength={120} defaultValue={item?.name} />
      <Field name="unit" label="Stock unit" required maxLength={30} defaultValue={item?.unit} placeholder="Pieces, cylinders or litres" />
      <SupplierChoice field={{ key: "supplierId", label: "Supplier", type: "suppliers", optional: true }} options={suppliers} defaultValue={item?.supplierId ?? ""} />
      {metadata.filter(field => all || module === "Lubricants" || !["grade", "packSize"].includes(field.name)).map(field => {
        const value = item?.[field.name];
        return <Field key={field.name} name={field.name} label={field.label} type={"step" in field ? "number" : "text"}
          min={"step" in field ? 0 : undefined} step={"step" in field ? field.step : undefined} maxLength={80}
          defaultValue={typeof value === "number" && field.name !== "reorderLevel" ? value / 100 : value ?? undefined} />;
      })}
    </>;
  }
  const showSpecs = all || module === "Lubricants";
  const [filter, setFilter] = useState<Record<string, string>>({});
  const shown = items.filter(item => (!filter.module || item.module === filter.module) && (!filter.category || item.category === filter.category) &&
    (!filter.supplierId || item.supplierId === filter.supplierId) && (!filter.level || (item.quantity <= (item.reorderLevel ?? 0) ? "Reorder" : "Available") === filter.level));
  return <Panel title={all ? "Shared item register" : module === "Lubricants" ? "Lubricant products" : "Items and stock"}
    actions={<Form trigger="Add item" label="Save item" disabled={!query.isSuccess} onSave={async fields => {
      await write(path + "/stock", { module, ...fields });
      await refresh();
    }}>{catalogueFields()}</Form>}>
    {query.error && <p role="alert" className="text-destructive">{errorMessage(query.error)}</p>}
    {items.length > 0 && <FilterBar values={filter} onChange={setFilter} specs={[
      ...(all ? [{ key: "module", label: "Module", all: "All modules", options: NamedOptions([...new Set(items.map(item => item.module))]) }] : []),
      { key: "category", label: "Category", all: "All categories", options: NamedOptions([...new Set(items.flatMap(item => item.category ? [item.category] : []))]) },
      { key: "supplierId", label: "Supplier", all: "All suppliers", options: suppliers },
      { key: "level", label: "Stock level", all: "All levels", options: NamedOptions(["Available", "Reorder"]) },
    ]} />}
    <DataTable alwaysPaginate stockColumn={4}
      headings={["Item", module === "Lubricants" ? "Product code" : "SKU", "Module", "Unit", "On hand", "Category", "Supplier",
        "Unit cost", "Selling price", "Reorder level", "Stock level", ...(showSpecs ? ["Grade", "Pack size"] : []), "Action"]}
      rows={shown.map(item => ({
        id: item.id, cells: [item.name, item.sku ?? "—", item.module, item.unit, item.quantity, item.category ?? "—",
          suppliers.find(supplier => supplier.id === item.supplierId)?.name ?? "—",
          item.costPrice == null ? "—" : money(item.costPrice), item.sellingPrice == null ? "—" : money(item.sellingPrice),
          item.reorderLevel ?? 0, item.quantity <= (item.reorderLevel ?? 0) ? "Reorder" : "Available",
          ...(showSpecs ? [item.grade ?? "—", item.packSize ?? "—"] : []),
          <div className="flex gap-1">
            <Form rowAction="edit" trigger="Edit item" label="Save item" disabled={!query.isSuccess} onSave={async fields => {
              await write(`${path}/stock/${item.id}/catalogue`, fields);
              await refresh();
            }}>{catalogueFields(item)}</Form>
            {all && <Form trigger="Move stock" label="Save movement" variant="outline" onSave={async fields => {
              await write(path + "/transactions", { ...fields, module: item.module, stockId: item.id });
              await refresh();
            }}>
              <Choice name="kind" label="Movement" options={[{ id: "stock_in", name: "Receive stock" }, { id: "stock_out", name: "Remove stock" }]} />
              <Field name="quantity" label="Quantity" type="number" min="1" step="1" required />
            </Form>}
            <RecordActions path={path} kind="stock" id={item.id} title={item.name} refresh={refresh} />
          </div>],
      }))} />
  </Panel>;
}
