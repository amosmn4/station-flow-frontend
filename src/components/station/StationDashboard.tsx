import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, Fuel, Package, Receipt, TriangleAlert, Users, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Choice, DataTable, Empty, NamedOptions, Panel, errorMessage } from "./StationControls";
import { modules, money, pendingShift, read, today, variance, type Report, type Workspace } from "./operations";

const kenyaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Nairobi" });
function dayKey(value: string) { return kenyaDate.format(new Date(value)); }
function offsetDay(day: string, offset: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
const shortDay = (day: string) => new Intl.DateTimeFormat("en-KE", {
  day: "numeric", month: "short", timeZone: "Africa/Nairobi",
}).format(new Date(day + "T12:00:00Z"));

export function StationDashboard({ workspace, path, base, admin }: {
  workspace: Workspace; path: string; base: string; admin: boolean;
}) {
  const [period, setPeriod] = useState("7");
  const to = today();
  const from = offsetDay(to, 1 - Number(period));
  const results = useQuery({
    queryKey: ["operations", path, "dashboard", from, to],
    queryFn: () => read<Report>(`${path}/report?${new URLSearchParams({ type: "custom", from, to })}`),
  });
  const days = Array.from({ length: Number(period) }, (_, index) => offsetDay(from, index));
  const trends = new Map(days.map(day => [day, 0]));
  const moduleTotals = new Map<string, number>(modules.map(module => [module, 0]));
  function record(day: string, module: string, value: number) {
    if (!trends.has(day)) return;
    trends.set(day, (trends.get(day) ?? 0) + value);
    moduleTotals.set(module, (moduleTotals.get(module) ?? 0) + value);
  }
  for (const sale of results.data?.transactions ?? []) if (sale.kind === "sale") {
    record(dayKey(sale.recordedAt), sale.module, sale.cash + sale.mpesa + (sale.card ?? 0));
  }
  for (const shift of results.data?.shifts ?? []) if (shift.reconciledAt) {
    record(shift.saleDay || dayKey(shift.endedAt ?? shift.reconciledAt), "Fuel", (shift.expected ?? 0) - (shift.discount ?? 0));
  }
  const pending = workspace.shifts.filter(pendingShift);
  const open = workspace.shifts.filter(shift => !shift.endedAt && !pendingShift(shift));
  const outOfStock = workspace.stock.filter(item => item.quantity === 0);
  const cards = [
    { label: "Net sales today", value: results.data ? money(trends.get(to) ?? 0) : "—", icon: Wallet, href: "/finance", color: "text-primary bg-primary/10" },
    { label: "Open fuel shifts", value: open.length, icon: Fuel, href: "/fuel", color: "text-primary bg-primary/10" },
    { label: "Pending variances", value: pending.length, icon: TriangleAlert, href: "/fuel", color: "text-amber-800 bg-amber-500/15 dark:text-amber-200" },
    { label: "Staff clocked in", value: workspace.clocks.length, icon: Users, href: "/staff", color: "text-primary bg-primary/10" },
  ];
  const bars = [...moduleTotals.entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  const barMax = Math.max(1, ...bars.map(([, value]) => value));
  const values = days.map(day => trends.get(day) ?? 0);
  const lineMax = Math.max(1, ...values);
  const points = values.map((value, index) => [12 + index * 336 / (values.length - 1), 104 - 94 * value / lineMax]);
  const links = [
    { label: "Manage fuel shifts", path: "/fuel", icon: Fuel },
    { label: "Manage inventory", path: "/inventory", icon: Package },
    { label: "Finance and invoices", path: "/finance", icon: Receipt },
    { label: "View reports", path: "/reports", icon: ClipboardList },
    ...(admin ? [{ label: "Manage stations", path: "/locations", icon: Users }] : []),
  ];

  return <div className="min-w-0 space-y-5">
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
      {cards.map(({ label, value, icon: Icon, href, color }) => <Link key={label} to={base + href} className="min-w-0">
        <Card className="flex h-full items-center gap-3 p-4 hover:border-primary">
          <div className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${color}`}><Icon className="size-4" aria-hidden="true" /></div>
          <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p>
            <p className="break-words text-xl font-semibold tabular-nums">{value}</p></div>
        </Card>
      </Link>)}
    </div>

    <section className="space-y-3" aria-label="Sales performance">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="font-semibold">Sales performance</h2>
          <p className="text-sm text-muted-foreground">{shortDay(from)} – {shortDay(to)} · Kenya time</p></div>
        <div className="w-28"><Choice label="Days shown" value={period} onChange={setPeriod} options={NamedOptions(["7", "30"])} /></div>
      </div>
      {results.isLoading && <Empty>Loading sales…</Empty>}
      {results.error && <p role="alert" className="text-sm text-destructive">{errorMessage(results.error)}</p>}
      {results.data && <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel title="Net sales by module">
          {bars.length ? <div className="space-y-3" aria-label="Net sales by module bar chart">
            {bars.map(([module, value]) => <div key={module}>
              <div className="mb-1 flex flex-wrap justify-between gap-1 text-sm"><span>{module}</span><span className="tabular-nums">{money(value)}</span></div>
              <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${100 * value / barMax}%` }} /></div>
            </div>)}
          </div> : <Empty>No sales in this period.</Empty>}
        </Panel>
        <Panel title="Daily net sales">
          {bars.length ? <>
            <div className="flex items-center justify-between text-xs text-muted-foreground"><span>Peak daily sales</span><span>{money(lineMax)}</span></div>
            <svg viewBox="0 0 360 116" className="mt-2 h-auto w-full text-primary" role="img"
              aria-label="Daily net sales line chart. Exact amounts are listed below.">
              {[10, 57, 104].map(y => <line key={y} x1="12" x2="348" y1={y} y2={y} stroke="currentColor" opacity=".2" />)}
              <polyline points={points.map(point => point.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
              {points.map(([x, y], index) => <circle key={days[index]} cx={x} cy={y} r={period === "7" ? 3 : 2} fill="currentColor"><title>{shortDay(days[index])}: {money(values[index])}</title></circle>)}
            </svg>
            <div className="flex justify-between text-xs text-muted-foreground"><span>{shortDay(from)}</span><span>{shortDay(to)}</span></div>
            <details className="mt-3 text-sm"><summary className="cursor-pointer">Daily figures</summary>
              <DataTable headings={["Day", "Net sales"]} rows={days.map((day, index) => ({ id: day, cells: [shortDay(day), money(values[index])] }))} />
            </details>
          </> : <Empty>No sales in this period.</Empty>}
        </Panel>
      </div>}
      <p className="text-xs text-muted-foreground">Includes reconciled fuel and module sales. Invoice collections appear in Finance.</p>
    </section>

    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <Panel title="Shift exceptions" actions={<Button size="sm" variant="default" asChild><Link to={base + "/fuel"}>Fuel shifts</Link></Button>}>
        <DataTable headings={["Pump", "Staff", "Variance"]} empty="No unresolved fuel variances."
          rows={pending.map(shift => ({ id: shift.id, cells: [
            <Link className="underline" to={base + "/fuel#shift-" + shift.id}>{shift.pumpName}</Link>, shift.staffName, money(variance(shift)),
          ] }))} />
      </Panel>
      <Panel title="Out of stock" actions={<Button size="sm" variant="default" asChild><Link to={base + "/inventory"}>Inventory</Link></Button>}>
        <DataTable headings={["Item", "Module"]} empty={workspace.stock.length ? "All items have stock on hand." : "No inventory items yet."}
          rows={outOfStock.map(item => ({ id: item.id, cells: [item.name, item.module] }))} />
      </Panel>
    </div>

    <Panel title="Quick actions">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {links.map(({ label, path: href, icon: Icon }) => <Button key={href} asChild
          variant={href === "/fuel" ? "gold" : "default"} className="h-auto min-w-0 justify-start whitespace-normal py-2 text-left">
          <Link to={base + href}>
            <Icon aria-hidden="true" />{label}
            <ArrowRight className="ml-auto" aria-hidden="true" />
          </Link>
        </Button>)}
      </div>
    </Panel>
  </div>;
}
