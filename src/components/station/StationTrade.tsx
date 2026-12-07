import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Choice, DataTable, Empty, Field, Form, NamedOptions, Panel, ModuleTabs, Pager, errorMessage } from "./StationControls";
import { TransactionTable, Reports } from "./StationReports";
import { read, stockModules, write, type Module, type Stock, type Transaction } from "./operations";

export function StationTrade({ module, stock, path, refresh }: {
  module: Module; stock: Stock[]; path: string; refresh: () => Promise<unknown>;
}) {
  const sellsStock = stockModules.includes(module);
  const stockLabel = module === "LPG" ? "Cylinders & Stock"
    : module === "Auto Services" ? "Parts Inventory" : module === "Car Wash" ? "Supplies" : "Items & Stock";
  const items = stock.filter(item => item.module === module);
  const options = items.map(item => ({ id: item.id, name: `${item.name} · ${item.quantity} ${item.unit}` }));

  const sales = () => <Panel title={module === "Auto Services" ? "Service records" : "Sales"}>
        {sellsStock && !items.length && <p className="mb-4 text-sm text-muted-foreground">Add a stock item and record stock received to make a sale.</p>}
        <Form trigger="Record sale" label="Save sale" disabled={sellsStock && !items.length} success="Sale saved." onSave={async fields => {
          await write(`${path}/transactions`, { ...fields, module, kind: "sale" });
          await refresh();
        }}>
          {sellsStock ? <>
            <Choice label="Item" options={options} name="stockId" placeholder="Select item" />
            <Field label="Quantity sold" name="quantity" type="number" step="1" min="1" required />
          </> : <Field label="Service provided" name="description" required maxLength={120} />}
          <Field label="Cash received (KES)" name="cash" type="number" step="0.01" min="0" required defaultValue="0" />
          <Field label="M-Pesa received (KES)" name="mpesa" type="number" step="0.01" min="0" required defaultValue="0" />
        </Form>
        <History path={path} module={module} group="sales" />
      </Panel>;
  const movements = () => <Panel title="Stock movements">
        <Form trigger="Record stock movement" label="Save stock movement" success="Stock updated." disabled={!items.length} onSave={async fields => {
          await write(`${path}/transactions`, { ...fields, module });
          await refresh();
        }}>
          <Choice label="Item" options={options} name="stockId" placeholder="Select item" />
          <Choice label="Movement" options={[{ id: "stock_in", name: "Receive stock" }, { id: "stock_out", name: "Remove stock" }]} name="kind" />
          <Field label="Quantity" name="quantity" type="number" required step="1" min="1" />
        </Form>
        <History path={path} module={module} group="movements" />
      </Panel>;
  const stockList = () => <Panel title={stockLabel}>
      <Form label="Add item" success="Stock item added." onSave={async fields => {
        await write(`${path}/stock`, { ...fields, module });
        await refresh();
      }}>
        <Field label="Item name" name="name" required maxLength={120} />
        <Field label="Stock unit" name="unit" required maxLength={30} placeholder={module === "LPG" ? "Cylinders" : module === "Water" ? "Bottles or litres" : "Pieces"} />
      </Form>
      <div className="mt-5"><DataTable headings={["Item", "Unit", "On hand"]} rows={items.map(item => ({
        id: item.id, cells: [item.name, item.unit, item.quantity],
      }))} /></div>
    </Panel>;

  const stockTabs = [{ label: stockLabel, render: stockList }, { label: "Stock Movements", render: movements }];
  const salesTab = { label: module === "Auto Services" ? "Service Records" : "Sales", render: sales };
  return <ModuleTabs tabs={[
    ...(sellsStock ? [...stockTabs, salesTab] : [salesTab, ...stockTabs]),
    { label: "Reports", render: () => <Reports path={path} module={module} /> },
  ]} />;
}

function History({ path, module, group }: { path: string; module: Module; group: "sales" | "movements" }) {
  const [filters, setFilters] = useState({ q: "", from: "", to: "", kind: group as string, size: "20" });
  const [page, setPage] = useState(1);
  function update(key: keyof typeof filters, value: string) {
    setPage(1);
    setFilters(previous => ({ ...previous, [key]: value }));
  }
  const params = new URLSearchParams({ ...filters, module, page: String(page) });
  const history = useQuery({
    queryKey: ["operations", path, "transactions", params.toString()],
    queryFn: () => read<{ rows: Transaction[]; total: number }>(`${path}/transactions?${params}`),
  });
  return <div className="mt-5 space-y-3">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Search description" type="search" value={filters.q} maxLength={120} onChange={e => update("q", e.target.value)} />
      <Field label="From date" type="date" value={filters.from} onChange={e => update("from", e.target.value)} />
      <Field label="To date" type="date" value={filters.to} onChange={e => update("to", e.target.value)} />
      {group === "movements" && <Choice label="Movement type" value={filters.kind} onChange={v => update("kind", v)}
        options={[{id: "movements", name: "All movements"}, {id: "stock_in", name: "Stock received"}, {id:"stock_out", name:"Stock removed"}, {id:"sold", name:"Stock sold"}]} />}
      <Choice label="Rows per page" options={NamedOptions(["10", "20", "50"])} value={filters.size} onChange={v => update("size", v)} />
    </div>
    {history.isFetching && <Empty>Loading records…</Empty>}
    {history.error && <p role="alert" className="text-sm text-destructive">{errorMessage(history.error)}</p>}
    {history.data && <>
      <TransactionTable rows={history.data.rows} paged />
      <Pager page={page} size={Number(filters.size)} total={history.data.total} onPage={setPage} />
    </>}
  </div>;
}
