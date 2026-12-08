import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Choice, Empty, Field, Form, NamedOptions, Panel, ModuleTabs, Pager, errorMessage } from "./StationControls";
import { StockCatalogue, workTabs } from "./StationWork";
import { RecordActions } from "./RecordActions";
import { TransactionTable, Reports } from "./StationReports";
import { modules, read, write, type Module, type Stock, type Staff, type Transaction } from "./operations";

export function StationTrade({ module, stock, staff, path, refresh, hideReport = false, admin }: {
  module: Module; stock: Stock[]; staff: Staff[]; hideReport?: boolean; admin?: boolean; path: string; refresh: () => Promise<unknown>;
}) {
  const [saleItem, setSaleItem] = useState("");
  const service = module === "Auto Services" || module === "Car Wash";
  const stockLabel = module === "LPG" ? "LPG Stock"
    : module === "Auto Services" ? "Parts Inventory" : module === "Car Wash" ? "Supplies" : "Items & Stock";
  const items = stock.filter(item => item.module === module);
  const options = items.map(item => ({ id: item.id, name: `${item.name} · ${item.quantity} ${item.unit}` }));

  const saleOptions = stock.filter(item => item.quantity > 0 && (item.module === module || item.module === "Inventory"));
  const selected = saleOptions.find(item => item.id === saleItem);
  const sales = () => <Panel title={module === "Auto Services" ? "Service records" : "Sales"} actions={<Form trigger="Record sale" label="Save sale" disabled={!saleOptions.length} success="Sale saved." onSave={async fields => {
          await write(`${path}/transactions`, { ...fields, module, kind: "sale" });
          setSaleItem("");
          await refresh();
        }}>
          <Choice label="Stock item consumed" options={saleOptions.map(item => ({
            id: item.id, name: `${item.name} · ${item.quantity} ${item.unit}${item.module === module ? "" : " · General inventory"}`,
          }))} name="stockId" value={saleItem} onChange={setSaleItem} placeholder="Select available stock" />
          <Field label="Quantity used or sold" name="quantity" type="number" step="1" min="1" max={selected?.quantity} required />
          {service && <Field label="Service details" name="description" maxLength={60} />}
          <Choice label="Staff member" name="employeeId" optional options={[{ id: "", name: "Unassigned" }, ...staff]} />
          <Field label="Discount (KES)" name="discount" type="number" step="0.01" min="0" defaultValue="0" />
          <Field label="Cash received (KES)" name="cash" type="number" step="0.01" min="0" required defaultValue="0" />
          <Field label="M-Pesa received (KES)" name="mpesa" type="number" step="0.01" min="0" required defaultValue="0" />
        </Form>}>
        {!saleOptions.length && <p className="mb-4 text-sm text-muted-foreground">Receive stock under this module or General inventory before recording a sale.</p>}

        <History path={path} module={module} refresh={refresh} group="sales" />
      </Panel>;
  const movements = () => <Panel title={"Stock movements"} actions={<Form trigger="Record stock movement" label="Save stock movement" success="Stock updated." disabled={!items.length} onSave={async fields => {
          await write(`${path}/transactions`, { ...fields, module });
          await refresh();
        }}>
          <Choice label="Item" options={options} name="stockId" placeholder="Select item" />
          <Choice label="Movement" options={[{ id: "stock_in", name: "Receive stock" }, { id: "stock_out", name: "Remove stock" }]} name="kind" />
          <Field label="Quantity" name="quantity" type="number" required step="1" min="1" />
        </Form>}>

        <History path={path} module={module} refresh={refresh} group="movements" />
      </Panel>;
  const stockList = () => <StockCatalogue module={module} stock={stock} path={path} refresh={refresh} />;
  const stockTabs = [{ label: stockLabel, render: stockList }, { label: "Stock Movements", render: movements }];
  const salesTab = { label: module === "Auto Services" ? "Service Records" : "Sales", render: sales };
  return <ModuleTabs tabs={[
    ...(service ? [salesTab, ...stockTabs] : [...stockTabs, salesTab]),
    ...workTabs(module, { path, stock, staff, refresh, admin }),
    ...(module === "Water" ? [{ label: "Production history", render: () => <Panel title="Water production movements"><History path={path} module={module} refresh={refresh} group="production" /></Panel> }] : []),
    ...(!hideReport ? [{ label: "Reports", render: () => <Reports path={path} module={module} /> }] : []),
  ]} />;
}

export function History({ path, module, group, refresh }: { path: string; module: Module | "all"; group: "sales" | "movements" | "production"; refresh: () => Promise<unknown> }) {
  const [filters, setFilters] = useState({ q: "", from: "", to: "", module: module as string, kind: group as string, size: "20" });
  const [page, setPage] = useState(1);
  function update(key: keyof typeof filters, value: string) {
    setPage(1);
    setFilters(previous => ({ ...previous, [key]: value }));
  }
  const params = new URLSearchParams({ ...filters, page: String(page) });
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
    </div>
    {history.isFetching && <Empty>Loading records…</Empty>}
    {history.error && <p role="alert" className="text-sm text-destructive">{errorMessage(history.error)}</p>}
    {history.data && <>
      <TransactionTable rows={history.data.rows} paged renderAction={row => <RecordActions path={path} kind="transaction" id={row.id} title={row.description} refresh={refresh} />} />
      <Pager page={page} size={Number(filters.size)} total={history.data.total} onPage={setPage} onSize={v => update("size", v)} />
    </>}
  </div>;
}
