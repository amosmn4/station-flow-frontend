import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Choice, Empty, Field, Form, NamedOptions, Panel, ModuleTabs, Pager, errorMessage } from "./StationControls";
import { ReferenceField, StockCatalogue, useWork, workFieldTools, workTabs } from "./StationWork";
import { RecordActions } from "./RecordActions";
import { Export, TransactionTable, Reports, transactionColumns } from "./StationReports";
import { modules, read, write, type Module, type Stock, type Staff, type Transaction } from "./operations";
import { workCatalog, type WorkKind } from "./workCatalog";

type TradeProps = { module: Module; stock: Stock[]; staff: Staff[]; path: string; refresh: () => Promise<unknown> };
type Action = { id: string; label: string; work?: WorkKind; post?: boolean; sale?: boolean; stock?: boolean; done: string };

const actions: Partial<Record<Module, Action[]>> = {
  LPG: [
    { id: "exchange", label: "Cylinder exchange (customer brings an empty)", work: "exchanges", post: true, done: "Exchange recorded. Full stock reduced and empty stock increased." },
    { id: "sale", label: "Sell a new cylinder or accessory", sale: true, done: "Sale recorded." },
    { id: "refill", label: "Receive refilled cylinders from supplier", work: "refills", post: true, done: "Refill received. Full cylinder stock updated." },
    { id: "order", label: "Credit order for a fleet client", work: "lpgOrders", post: true, done: "Order fulfilled and credit invoice issued." },
    { id: "stock", label: "Adjust stock (receive or remove)", stock: true, done: "Stock updated." },
  ],
  "Auto Services": [
    { id: "job", label: "Open a job card", work: "jobs", done: "Job card opened." },
    { id: "quote", label: "Give a quotation", work: "quotes", done: "Quotation saved." },
    { id: "sale", label: "Record a service or parts sale", sale: true, done: "Sale recorded." },
    { id: "stock", label: "Receive or remove parts", stock: true, done: "Stock updated." },
  ],
  "Car Wash": [
    { id: "queue", label: "Add a vehicle to the wash queue", work: "washQueue", done: "Vehicle added to the queue." },
    { id: "booking", label: "Book a wash", work: "washBookings", done: "Booking saved." },
    { id: "sale", label: "Record a wash payment or supplies sale", sale: true, done: "Sale recorded." },
    { id: "stock", label: "Receive or remove supplies", stock: true, done: "Stock updated." },
  ],
  Inventory: [
    { id: "receipt", label: "Receive goods from a supplier", work: "receipts", post: true, done: "Goods received. Stock updated." },
    { id: "sale", label: "Sell an item", sale: true, done: "Sale recorded." },
    { id: "count", label: "Record a stock count", work: "counts", done: "Count saved. An administrator approves the adjustment." },
    { id: "stock", label: "Adjust stock (receive or remove)", stock: true, done: "Stock updated." },
  ],
  Lubricants: [
    { id: "sale", label: "Sell lubricants", sale: true, done: "Sale recorded." },
    { id: "stock", label: "Receive or remove lubricants", stock: true, done: "Stock updated." },
  ],
  Water: [
    { id: "sale", label: "Sell water", sale: true, done: "Sale recorded." },
    { id: "production", label: "Record water produced", work: "waterProduction", post: true, done: "Production posted to water stock." },
    { id: "delivery", label: "Dispatch a bulk delivery", work: "deliveries", post: true, done: "Delivery dispatched." },
    { id: "stock", label: "Receive or remove stock", stock: true, done: "Stock updated." },
  ],
};

const guides: Partial<Record<Module, string[]>> = {
  LPG: ["Add stock items in LPG Stock: one for each full size and one for each empty size, for example Full 13 kg and Empty 13 kg.",
    "Receive gas from your supplier with Refill batches, or Record Activity, then Receive refilled cylinders.",
    "Serve customers with Record Activity: exchanges, new cylinder sales and fleet credit orders.",
    "Check Stock movements and Reports. Every exchange, refill and sale appears there and in General inventory."],
  "Auto Services": ["Set up your Service pricing and add parts in Parts Inventory.",
    "When a vehicle arrives, use Record Activity to open a job card or give a quotation.",
    "Complete the job card with the actual labour and parts. Parts used are taken from stock automatically.",
    "Review Service records, Stock movements and Reports."],
  "Car Wash": ["Set up your Wash packages and add supplies.", "Use Record Activity to add vehicles to the queue or book a wash.",
    "Complete each wash from the Vehicle queue tab.", "Review Sales and Reports."],
  Water: ["Register your equipment and set Water package prices.", "Record production and sales with Record Activity.",
    "Dispatch bulk deliveries and record what was delivered.", "Review Stock movements and Reports."],
};

const order: Partial<Record<Module, string[]>> = {
  LPG: ["LPG Stock", "Refill batches", "Cylinder exchanges", "Customer orders & credit invoices", "Sales", "Stock Movements", "Cylinder register"],
  "Auto Services": ["Garage job cards", "Garage quotations", "Service Records", "Parts Inventory", "Stock Movements", "Garage service pricing", "Warranty history"],
  "Car Wash": ["Vehicle queue", "Car wash bookings", "Sales", "Supplies", "Stock Movements", "Wash packages"],
};

function SaleFields({ module, stock, staff }: Omit<TradeProps, "path" | "refresh">) {
  const [saleItem, setSaleItem] = useState("");
  const service = module === "Auto Services" || module === "Car Wash";
  const saleOptions = stock.filter(item => item.quantity > 0 && (item.module === module || item.module === "Inventory"));
  const selected = saleOptions.find(item => item.id === saleItem);
  if (!saleOptions.length) return <p className="sm:col-span-2 text-sm text-muted-foreground">Receive stock under this module or General inventory before recording a sale.</p>;
  return <>
    <Choice label="Item sold or used" options={saleOptions.map(item => ({
      id: item.id, name: `${item.name} · ${item.quantity} ${item.unit}${item.module === module ? "" : " · General inventory"}`,
    }))} name="stockId" value={saleItem} onChange={setSaleItem} placeholder="Select available stock" />
    <Field label="Quantity" name="quantity" type="number" step="1" min="1" max={selected?.quantity} required defaultValue="1" />
    {service && <Field label="Service details" name="description" maxLength={60} />}
    <Choice label="Served by" name="employeeId" optional options={[{ id: "", name: "Unassigned" }, ...staff]} />
    <Field label="Cash received (KES)" name="cash" type="number" step="0.01" min="0" required defaultValue="0" />
    <Field label="M-Pesa received (KES)" name="mpesa" type="number" step="0.01" min="0" required defaultValue="0" />
    <Field label="Discount (KES)" name="discount" type="number" step="0.01" min="0" defaultValue="0" />
  </>;
}

function MovementFields({ items }: { items: Stock[] }) {
  if (!items.length) return <p className="sm:col-span-2 text-sm text-muted-foreground">Add a stock item for this module first.</p>;
  return <>
    <Choice label="Item" options={items.map(item => ({ id: item.id, name: `${item.name} · ${item.quantity} ${item.unit}` }))} name="stockId" placeholder="Select item" />
    <Choice label="Movement" options={[{ id: "stock_in", name: "Receive stock" }, { id: "stock_out", name: "Remove stock" }]} name="kind" />
    <Field label="Quantity" name="quantity" type="number" required step="1" min="1" />
  </>;
}

export function QuickEntry({ module, stock, staff, path, refresh }: TradeProps) {
  const list = actions[module] ?? [];
  const [choice, setChoice] = useState(list[0]?.id ?? "");
  const work = useWork(path);
  const action = list.find(item => item.id === choice);
  if (!action) return null;
  const tools = action.work ? workFieldTools(action.work, { stock, staff, data: work.data }) : null;
  return <Form trigger="Record Activity" variant="default" label="Save" disabled={action.work ? !work.isSuccess : false} onSave={async fields => {
    if (action.work) await write(`${path}/work-records/${action.work}`, { ...fields, post: action.post ? "true" : "" });
    else await write(`${path}/transactions`, { ...fields, module, ...(action.sale ? { kind: "sale" } : {}) });
    await refresh();
    toast.success(action.done);
  }}>
    <div className="sm:col-span-2"><Choice label="What are you recording?" value={choice} onChange={setChoice} options={list.map(item => ({ id: item.id, name: item.label }))} /></div>
    <div key={choice} className="contents">
      {action.work && <>
        <p className="sm:col-span-2 text-sm text-muted-foreground">{workCatalog[action.work].label}{action.post ? ". Saved and posted in one step." : "."}</p>
        <ReferenceField kind={action.work} />
        {tools?.formFields()}
      </>}
      {action.sale && <SaleFields module={module} stock={stock} staff={staff} />}
      {action.stock && <MovementFields items={stock.filter(item => item.module === module)} />}
    </div>
  </Form>;
}

export const hasQuickEntry = (module: Module) => !!actions[module]?.length;

export function StationTrade({ module, stock, staff, path, refresh, hideReport = false, admin }: TradeProps & { hideReport?: boolean; admin?: boolean }) {
  const stockLabel = module === "LPG" ? "LPG Stock"
    : module === "Auto Services" ? "Parts Inventory" : module === "Car Wash" ? "Supplies" : "Items & Stock";
  const items = stock.filter(item => item.module === module);
  const saleOptions = stock.filter(item => item.quantity > 0 && (item.module === module || item.module === "Inventory"));
  const sales = () => <Panel title={module === "Auto Services" ? "Service records" : "Sales"} actions={<Form trigger="Record sale" label="Save sale" disabled={!saleOptions.length} success="Sale saved." onSave={async fields => {
          await write(`${path}/transactions`, { ...fields, module, kind: "sale" });
          await refresh();
        }}><SaleFields module={module} stock={stock} staff={staff} /></Form>}>
        <History path={path} module={module} refresh={refresh} group="sales" />
      </Panel>;
  const movements = () => <Panel title="Stock movements" actions={<Form trigger="Record stock movement" label="Save stock movement" success="Stock updated." disabled={!items.length} onSave={async fields => {
          await write(`${path}/transactions`, { ...fields, module });
          await refresh();
        }}><MovementFields items={items} /></Form>}>
        <p className="text-sm text-muted-foreground">Every change to this module's stock, including exchanges, refills, job cards and sales. The same entries appear in General inventory.</p>
        <History path={path} module={module} refresh={refresh} group="movements" />
      </Panel>;
  const stockList = () => <StockCatalogue module={module} stock={stock} path={path} refresh={refresh} />;
  const salesTab = { label: module === "Auto Services" ? "Service Records" : "Sales", render: sales };
  const tabs = [{ label: stockLabel, render: stockList }, { label: "Stock Movements", render: movements }, salesTab,
    ...workTabs(module, { path, stock, staff, refresh, admin }),
    ...(module === "Water" ? [{ label: "Production history", render: () => <Panel title="Water production movements"><History path={path} module={module} refresh={refresh} group="production" /></Panel> }] : [])];
  const rank = (label: string) => { const index = order[module]?.indexOf(label) ?? -1; return index < 0 ? 99 : index; };
  const ordered = order[module] ? [...tabs].sort((a, b) => rank(a.label) - rank(b.label)) : tabs;
  const guide = guides[module];
  return <div className="space-y-4">
    {guide && <details className="rounded-lg border bg-card p-3 text-sm">
      <summary className="cursor-pointer font-medium">How {module} works here</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">{guide.map(step => <li key={step}>{step}</li>)}</ol>
    </details>}
    <ModuleTabs tabs={[
      ...ordered,
      ...(!hideReport ? [{ label: "Reports", render: () => <Reports path={path} module={module} /> }] : []),
    ]} />
  </div>;
}

export function History({ path, module, group, refresh }: { path: string; module: Module | "all"; group: "sales" | "movements" | "production"; refresh: () => Promise<unknown> }) {
  const [filters, setFilters] = useState({ q: "", from: "", to: "", module: module as string, kind: group as string, size: "20" });
  const [page, setPage] = useState(1);
  function update(key: keyof typeof filters, value: string) {
    setPage(1);
    setFilters(previous => ({ ...previous, [key]: value }));
  }
  const params = new URLSearchParams({ ...filters, page: String(page) });
  async function everything() {
    const rows: Transaction[] = [];
    for (let next = 1; next <= 100; next++) {
      const batch = await read<{ rows: Transaction[]; total: number }>(`${path}/transactions?${new URLSearchParams({ ...filters, size: "50", page: String(next) })}`);
      rows.push(...batch.rows);
      if (rows.length >= batch.total || !batch.rows.length) break;
    }
    return rows;
  }
  const label = group === "sales" ? "sales" : group === "production" ? "production" : "stock-movements";
  const history = useQuery({
    queryKey: ["operations", path, "transactions", params.toString()],
    queryFn: () => read<{ rows: Transaction[]; total: number }>(`${path}/transactions?${params}`),
  });
  return <div className="mt-5 space-y-3">
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Search description" placeholder="Search descriptions…" type="search" value={filters.q} maxLength={120} onChange={e => update("q", e.target.value)} />
      {module === "all" && <Choice label="Module" options={[{ id: "all", name: "All modules" }, ...NamedOptions(modules.filter(item => item !== "Fuel"))]}
        value={filters.module} onChange={v => update("module", v)} />}
      <Field label="From date" type="date" value={filters.from} onChange={e => update("from", e.target.value)} />
      <Field label="To date" type="date" value={filters.to} onChange={e => update("to", e.target.value)} />
      {group === "movements" && <Choice label="Movement type" value={filters.kind} onChange={v => update("kind", v)}
        options={[{id: "movements", name: "All movements"}, {id: "stock_in", name: "Stock received"}, {id:"stock_out", name:"Stock removed"}, {id:"sold", name:"Stock sold"}]} />}
      <div className="ml-auto"><Export name={`${module === "all" ? "all-modules" : module.toLowerCase().replace(/\s+/g, "-")}-${label}-${filters.from || "all"}-${filters.to || "all"}`}
        columns={transactionColumns} rows={history.data?.rows ?? []} load={everything} title={`${module === "all" ? "All modules" : module} ${label.replace("-", " ")}`} /></div>
    </div>
    {history.isFetching && <Empty>Loading records…</Empty>}
    {history.error && <p role="alert" className="text-sm text-destructive">{errorMessage(history.error)}</p>}
    {history.data && <>
      <TransactionTable rows={history.data.rows} paged renderAction={row => <RecordActions path={path} kind="transaction" id={row.id} title={row.description} refresh={refresh} />} />
      <Pager page={page} size={Number(filters.size)} total={history.data.total} onPage={setPage} onSize={v => update("size", v)} />
    </>}
  </div>;
}
