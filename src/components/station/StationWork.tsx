import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Choice, DataTable, Field, Form, NamedOptions, Panel, RowAction, VarianceCell, errorMessage } from "./StationControls";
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

function useWork(path: string) {
  return useQuery({ queryKey: ["operations", path, "work-records"], queryFn: () => read<WorkData>(path + "/work-records") });
}

export function workTabs(module: Module, props: Props) {
  return (groups[module] ?? []).map(kind => ({
    label: workCatalog[kind].label, render: () => <WorkList key={kind} kind={kind} {...props} />,
  }));
}

function WorkList({ kind, path, stock, staff, admin, refresh }: Props & { kind: WorkKind }) {
  const query = useWork(path);
  const [status, setStatus] = useState("");
  const spec: { label: string; status: string; fields: readonly WorkField[]; action?: string } = workCatalog[kind];
  const location = `${path}/work-records/${kind}`;
  const rows = (query.data?.rows ?? []).filter(row => row.kind === kind);
  const fields = [...spec.fields, ...(calculated[kind] ?? [])];
  const identity = kind === "cylinders" ? "Serial number" : "Reference";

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
    if (field.type === "client") return query.data?.clients ?? [];
    if (Object.prototype.hasOwnProperty.call(workCatalog, field.type)) {
      return (query.data?.rows ?? []).filter(row => row.kind === field.type)
        .map(row => ({ id: row.id, name: row.details.name ? `${row.reference} · ${row.details.name}` : row.reference }));
    }
  }

  function display(row: WorkRow, field: WorkField) {
    const value = row.details[field.key];
    if (value == null) return "—";
    if (field.type === "variance") return <VarianceCell value={Number(value)} format={String} />;
    if (field.type === "money") return money(Math.round(Number(value) * 100));
    return optionsFor(field, false)?.find(option => option.id === value)?.name ?? value;
  }

  function formFields(row?: WorkRow) {
    return spec.fields.filter(field => !(kind === "deliveries" && field.key === "delivered")).map(field => {
      const value = row?.details[field.key];
      const options = optionsFor(field);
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
        defaultValue={value ?? (field.key === "date" ? today() : undefined)} />;
    });
  }

  async function save(url: string, values: Record<string, string>) {
    await write(url, values);
    await Promise.all([query.refetch(), refresh()]);
  }

  return <Panel title={spec.label} actions={<Form trigger="Add record" label="Save record" disabled={!query.isSuccess} onSave={values => save(location, values)}>
    <Field name="reference" label={identity} required maxLength={80} />
    {formFields()}
  </Form>}>
    {query.isPending && <p>Loading records…</p>}
    {query.error && <p role="alert" className="text-destructive">{errorMessage(query.error)}</p>}
    {query.isSuccess && <>
      <div className="mb-3 w-48"><Choice label="Status" value={status} onChange={setStatus} optional
        placeholder="All statuses" options={NamedOptions([...new Set(rows.map(row => row.status))])} /></div>
      <DataTable alwaysPaginate headings={[identity, "Status", ...fields.map(field => field.label), "Action"]}
        rows={rows.filter(row => !status || row.status === status).map(row => {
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
      <Choice name="supplierId" label="Supplier" options={suppliers} optional defaultValue={item?.supplierId ?? ""} placeholder="Select supplier" />
      {metadata.filter(field => all || module === "Lubricants" || !["grade", "packSize"].includes(field.name)).map(field => {
        const value = item?.[field.name];
        return <Field key={field.name} name={field.name} label={field.label} type={"step" in field ? "number" : "text"}
          min={"step" in field ? 0 : undefined} step={"step" in field ? field.step : undefined} maxLength={80}
          defaultValue={typeof value === "number" && field.name !== "reorderLevel" ? value / 100 : value ?? undefined} />;
      })}
    </>;
  }
  const showSpecs = all || module === "Lubricants";
  return <Panel title={all ? "Shared item register" : module === "Lubricants" ? "Lubricant products" : "Items and stock"}
    actions={<Form trigger="Add item" label="Save item" disabled={!query.isSuccess} onSave={async fields => {
      await write(path + "/stock", { module, ...fields });
      await refresh();
    }}>{catalogueFields()}</Form>}>
    {query.error && <p role="alert" className="text-destructive">{errorMessage(query.error)}</p>}
    <DataTable alwaysPaginate stockColumn={4}
      headings={["Item", module === "Lubricants" ? "Product code" : "SKU", "Module", "Unit", "On hand", "Category", "Supplier",
        "Unit cost", "Selling price", "Reorder level", "Stock level", ...(showSpecs ? ["Grade", "Pack size"] : []), "Action"]}
      rows={items.map(item => ({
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
