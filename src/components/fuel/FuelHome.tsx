import { useState } from "react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/components/station/StationControls";
import { dayLabel, decimalText, figure, fuelOrder, fuelRead, kes, kesLabel, litres, timeLabel, toCents, units, useFuel, useSetup,
  type Setup, type ShiftSummary, type Client } from "./fuelData";
import { Box, Figures, FuelDot, Icon, Loading, Pill, SumTable, fuelBar, sumOf } from "./FuelUi";
import { usePeriod } from "./Period";
import { useAccess } from "@/components/access/access";
import type { FuelPageProps } from "./OpenShiftPage";

type ClientRow = Client & { outstanding: number; invoiced: number; paid: number; litres: number };
type StaffRow = { id: string; name: string; owed: number; charged: number };

export function FuelHome({ path, base }: FuelPageProps) {
  const { from, to, label } = usePeriod();
  const { can } = useAccess();
  const setup = useSetup(path);
  const shifts = useFuel<{ shifts: ShiftSummary[] }>(path, "/shifts", from, to);
  const clients = useFuel<{ clients: ClientRow[] }>(path, "/clients", from, to);
  const staff = useFuel<{ staff: StaffRow[] }>(path, "/staff", from, to);
  if (setup.isLoading) return <Loading what="fuel" />;
  if (setup.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(setup.error)}</p>;
  const data = setup.data!;
  const rows = shifts.data?.shifts ?? [];
  const shift = data.shift;
  const filled = shift ? Object.keys(shift.draft?.readings ?? {}).filter(id => { const r = shift.draft?.readings?.[id]; return r?.e && r?.c && r?.m; }).length : 0;
  const latest = new Map<string, number>();
  for (const price of data.prices) if (!latest.has(price.fuelType)) latest.set(price.fuelType, price.price);

  const lowTanks = data.tanks.filter(tank => toCents(tank.capacity) && (toCents(tank.stock) + (shift?.received[tank.id] ?? 0)) / toCents(tank.capacity) < 0.15);
  const overLimit = (clients.data?.clients ?? []).filter(row => row.creditLimit > 0 && row.outstanding > row.creditLimit);
  const owing = (staff.data?.staff ?? []).filter(row => row.owed > 0);
  const supplierOwed = sumOf<Setup["suppliers"][number]>(row => row.owed + row.transportOwed)(data.suppliers);
  const late = shift && new Date(shift.endsAt).getTime() < Date.now() - 3600000;
  const attention: { tone: "bad" | "warn"; text: string; to: string; action: string }[] = [
    ...(data.legacyOpen > 0 ? [{ tone: "bad" as const, text: `${data.legacyOpen} older pump shift${data.legacyOpen > 1 ? "s are" : " is"} still open`, to: `${base}/fuel-setup?setup=Older+pump+shifts`, action: "Close" }] : []),
    ...(shift && late ? [{ tone: "bad" as const, text: `Shift #${shift.number} was due to end ${timeLabel(shift.endsAt)} and is still open`, to: `${base}/close-shift`, action: "Close it" }] : []),
    ...(!data.pumps.length ? [{ tone: "warn" as const, text: "No pumps set up yet", to: `${base}/fuel-setup?setup=Pumps+%26+nozzles`, action: "Set up" }] : []),
    ...(!data.tanks.length ? [{ tone: "warn" as const, text: "No tanks set up yet", to: `${base}/fuel-setup?setup=Tanks`, action: "Add" }] : []),
    ...lowTanks.map(tank => ({ tone: "warn" as const, text: `${tank.name} (${tank.fuelType}) is below 15%`, to: `${base}/purchases`, action: "Record delivery" })),
    ...(overLimit.length ? [{ tone: "warn" as const, text: `${overLimit.length} fleet client${overLimit.length > 1 ? "s are" : " is"} over the credit limit: ${overLimit.slice(0, 3).map(row => row.name).join(", ")}`, to: `${base}/fleet`, action: "View" }] : []),
    ...(owing.length ? [{ tone: "warn" as const, text: `${owing.length} staff member${owing.length > 1 ? "s owe" : " owes"} KES ${kes(sumOf<StaffRow>(row => row.owed)(owing))} in shortages`, to: `${base}/staff`, action: "View" }] : []),
    ...(supplierOwed > 0 ? [{ tone: "warn" as const, text: `KES ${kes(supplierOwed)} owed to suppliers for deliveries`, to: `${base}/purchases`, action: "View" }] : []),
  ];

  return <div className="space-y-5">
    <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
      <Box title="Needs attention" icon="notifications" flush actions={attention.length ? <Pill tone={attention.some(item => item.tone === "bad") ? "bad" : "warn"}>{attention.length}</Pill> : undefined}>
        {attention.length ? <ul className="divide-y">{attention.map(item => <li key={item.text} className="flex items-center gap-3 px-4 py-2.5 text-sm">
          <Icon name={item.tone === "bad" ? "error" : "warning"} size={20} className={item.tone === "bad" ? "text-destructive" : "text-amber-600 dark:text-amber-400"} />
          <span className="flex-1">{item.text}</span>
          <Link className="whitespace-nowrap font-semibold text-primary hover:underline" to={item.to}>{item.action}</Link></li>)}</ul>
          : <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground"><Icon name="check_circle" className="text-primary" />Nothing needs attention right now.</p>}
      </Box>

      <Box title={shift ? `Shift #${shift.number} is open` : "No shift open"} icon={shift ? "schedule" : "event_available"}
        actions={shift ? <Pill tone="live">Open</Pill> : data.last ? <Pill tone="ok">Last shift balanced</Pill> : undefined}>
        {shift ? <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{shift.label}, {dayLabel(shift.day)}, {timeLabel(shift.startsAt)} to {timeLabel(shift.endsAt)}. {shift.crew.map(member => member.name.split(" ")[0]).join(", ")}.</p>
          <div><div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Closing readings filled in</span><span>{filled} of {shift.nozzles.length} nozzles</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${shift.nozzles.length ? filled / shift.nozzles.length * 100 : 0}%` }} /></div></div>
          {can("shifts", "edit") && <Button asChild><Link to={`${base}/close-shift`}><Icon name="table_view" size={18} />Continue closing</Link></Button>}
        </div> : <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{data.last ? `Shift #${data.last.number} (${data.last.label.toLowerCase()}, ${dayLabel(data.last.day)}) closed at ${timeLabel(data.last.closedAt)}.` : "No shift has been run yet. Open one, close it on one sheet, and it must balance to 0.00 before the next can open."}</p>
          {can("shifts", "edit") && <Button asChild disabled={data.legacyOpen > 0}><Link to={`${base}/open-shift`}><Icon name="play_circle" size={18} />Open a shift</Link></Button>}
        </div>}
        {latest.size > 0 && <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Prices: {fuelOrder.filter(type => latest.has(type)).map(type => `${type} ${kes(latest.get(type)!)}`).join(", ")} KES/L</p>}
      </Box>
    </div>

    <div>
      <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{label}</h2>
      <Figures items={[
        { label: "Fuel sales", value: `KES ${kes(sumOf<ShiftSummary>(row => row.amount)(rows))}`, note: `${rows.filter(row => !row.imported).length} shift${rows.filter(row => !row.imported).length === 1 ? "" : "s"} closed${rows.some(row => row.imported) ? `, ${rows.filter(row => row.imported).length} imported days` : ""}` },
        { label: "Litres sold", value: litres(sumOf<ShiftSummary>(row => row.litres)(rows)), note: fuelOrder.map(type => {
          const total = sumOf<ShiftSummary>(row => row.fuel[type]?.litres ?? 0)(rows);
          return total ? `${type} ${litres(total)}` : "";
        }).filter(Boolean).join(" · ") || "Nothing sold yet" },
        { label: "Fleet clients owe", value: `KES ${kes(sumOf<ClientRow>(row => row.outstanding)(clients.data?.clients ?? []))}`, note: <Link className="underline" to={`${base}/accounts`}>Client accounts</Link> },
        { label: "Staff owe", value: `KES ${kes(sumOf<StaffRow>(row => Math.max(row.owed, 0))(staff.data?.staff ?? []))}`, bad: (staff.data?.staff ?? []).some(row => row.owed > 0),
          note: <Link className="underline" to={`${base}/staff`}>Shortages charged to staff</Link> },
      ]} />
    </div>

    <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
      <Box title="Tank levels" icon="propane_tank" note={shift ? "Stock at the start of this shift, plus deliveries received" : "Stock at the last closing dip"}>
        {data.tanks.length ? <ul className="space-y-4">{data.tanks.map(tank => {
          const stock = toCents(tank.stock) + (shift?.received[tank.id] ?? 0), capacity = toCents(tank.capacity);
          const share = capacity ? Math.min(100, stock / capacity * 100) : 0;
          return <li key={tank.id}><div className="mb-1 flex justify-between text-sm"><span><FuelDot type={tank.fuelType} />{tank.name}</span>
            <span className="tabular-nums text-muted-foreground"><b className="text-foreground">{litres(stock)}</b> of {decimalText(tank.capacity, 0)} L</span></div>
            <div className="h-2.5 overflow-hidden rounded bg-muted"><div className={`h-full ${share < 15 ? "bg-destructive" : fuelBar(tank.fuelType)}`} style={{ width: `${share}%` }} /></div>
            {share < 15 && <p className="mt-1 text-xs text-destructive">Low. Order a delivery.</p>}</li>;
        })}</ul> : <p className="text-sm text-muted-foreground">No tanks yet. <Link className="underline" to={`${base}/fuel-setup?setup=Tanks`}>Add tanks</Link></p>}
      </Box>
      <Box title="Recent shifts" icon="history" flush actions={<Button asChild size="sm" variant="outline"><Link to={`${base}/shifts`}>All shifts</Link></Button>}>
        <SumTable rows={rows.slice(0, 6)} rowKey={row => row.id} empty={`No shifts closed in ${label}.`} columns={[
          { label: "Shift", value: row => row.imported ? row.label : `#${row.number}`, show: row => row.imported ? <span className="inline-flex items-center gap-2">{row.label}<Pill>Imported</Pill></span> : <span className="font-medium">#{row.number} <span className="font-normal text-muted-foreground">{row.label}</span></span> },
          { label: "Date", value: row => dayLabel(row.day) },
          { label: "Litres", numeric: true, value: row => units(row.litres), format: figure },
          { label: "Sales KES", numeric: true, value: row => units(row.amount), format: figure },
          { label: "Charged", numeric: true, value: row => units(row.charged), show: row => row.charged ? <span className="text-destructive">{kes(row.charged)}</span> : <Pill tone="ok">0.00</Pill> },
        ]} />
      </Box>
    </div>
  </div>;
}

type ShiftDetail = ShiftSummary & {
  nozzles: { id: string; pumpName: string; nozzleName: string; fuelType: string; staffName: string; openElectronic: string; closeElectronic: string; openCash: string; closeCash: string; openManual: number; closeManual: number; litres: string; amount: number }[];
  tanks: { id: string; tankName: string; fuelType: string; opening: string; received: string; dipCm: string | null; closing: string; sold: string }[];
  adjustments: { id: string; staffName?: string; employeeId: string; kind: string; category?: string | null; fuelType: string; litres: string; value: number; note: string | null }[];
  invoices: { id: string; reference: string; vehicle: string; fuelType: string; litres: string; total: number; client: { name: string } }[];
};

export function ShiftHistory({ path }: FuelPageProps) {
  const { from, to, label } = usePeriod();
  const shifts = useFuel<{ shifts: ShiftSummary[] }>(path, "/shifts", from, to);
  const [open, setOpen] = useState<string | null>(null);
  const rows = shifts.data?.shifts ?? [];
  const money = (pick: (row: ShiftSummary) => number) => ({ numeric: true, value: (row: ShiftSummary) => units(pick(row)), format: figure, total: (list: ShiftSummary[]) => units(sumOf(pick)(list)) });
  return <div className="space-y-5">
    <Figures items={[
      { label: "Shifts closed", value: rows.filter(row => !row.imported).length, note: rows.some(row => row.imported) ? `and ${rows.filter(row => row.imported).length} imported days` : undefined },
      { label: "Litres sold", value: litres(sumOf<ShiftSummary>(row => row.litres)(rows)) },
      { label: "Sales", value: kesLabel(sumOf<ShiftSummary>(row => row.amount)(rows)) },
      { label: "Charged to staff", value: kesLabel(sumOf<ShiftSummary>(row => row.charged)(rows)), bad: rows.some(row => row.charged > 0) },
    ]} />
    <Box title={`Shifts in ${label}`} icon="history" flush note="Click a shift to see its full closing sheet.">
      {shifts.isLoading ? <div className="p-4"><Loading what="shifts" /></div> : shifts.error ? <p role="alert" className="p-4 text-sm text-destructive">{errorMessage(shifts.error)}</p> :
        <SumTable rows={rows} rowKey={row => row.id} onRow={row => row.imported ? toast.info("Imported days have totals only, with no closing sheet.") : setOpen(row.id)} exportName={`shifts-${from}-${to}`} exportTitle={`Shifts, ${label}`} columns={[
          { label: "Shift", value: row => row.imported ? `${row.label}, imported` : `#${row.number} ${row.label}`,
            show: row => row.imported ? <span className="inline-flex items-center gap-2">{row.label}<Pill>Imported</Pill></span> : `#${row.number} ${row.label}` },
          { label: "Date", value: row => dayLabel(row.day) },
          { label: "Attendants", value: row => (row.crew ?? []).map(member => member.name).join(", ") },
          { label: "Litres", numeric: true, value: row => units(row.litres), format: figure, total: list => units(sumOf<ShiftSummary>(row => row.litres)(list)) },
          { label: "Sales KES", ...money(row => row.amount) },
          { label: "Cash", ...money(row => row.cash) },
          { label: "M-Pesa", ...money(row => row.mpesa) },
          { label: "Bank", ...money(row => row.bank) },
          { label: "Expenses", optional: true, ...money(row => row.expenses ?? 0) },
          { label: "Invoices", ...money(row => row.invoices) },
          { label: "Charged", ...money(row => row.charged) },
          { label: "Stock diff L", optional: true, numeric: true, value: row => units(row.variance), format: figure },
        ]} />}
    </Box>
    {open && <ShiftDialog path={path} id={open} onClose={() => setOpen(null)} />}
  </div>;
}

function ShiftDialog({ path, id, onClose }: { path: string; id: string; onClose: () => void }) {
  const detail = useQuery({ queryKey: ["operations", path, "fuel", "shift", id], queryFn: () => fuelRead<ShiftDetail>(path, `/shifts/${id}`) });
  const shift = detail.data;
  return <Dialog open onOpenChange={value => { if (!value) onClose(); }}>
    <DialogContent aria-describedby={undefined} className="max-h-[90vh] w-[95vw] max-w-5xl overflow-y-auto">
      <DialogTitle>{shift ? `Shift #${shift.number}, ${shift.label.toLowerCase()} · ${dayLabel(shift.day)}` : "Shift"}</DialogTitle>
      {detail.isLoading && <Loading what="the shift" />}
      {detail.error && <p role="alert" className="text-sm text-destructive">{errorMessage(detail.error)}</p>}
      {shift && <div className="space-y-5 text-sm">
        <p className="text-muted-foreground">{timeLabel(shift.startsAt)} to {timeLabel(shift.endsAt)}, closed {shift.closedAt ? `${dayLabel(shift.closedAt.slice(0, 10))} ${timeLabel(shift.closedAt)}` : ""}</p>
        <section><h3 className="mb-2 font-semibold">Pump readings</h3><div className="overflow-x-auto rounded-lg border"><SumTable rows={shift.nozzles} rowKey={row => row.id} columns={[
          { label: "Pump", value: row => `${row.pumpName} ${row.nozzleName}` },
          { label: "Attendant", value: row => row.staffName },
          { label: "Fuel", value: row => row.fuelType },
          { label: "Electronic", numeric: true, value: row => `${decimalText(row.openElectronic)} → ${decimalText(row.closeElectronic)}` },
          { label: "Cash", numeric: true, value: row => `${decimalText(row.openCash)} → ${decimalText(row.closeCash)}` },
          { label: "Manual", numeric: true, value: row => `${row.openManual} → ${row.closeManual}` },
          { label: "Litres", numeric: true, value: row => Number(row.litres), format: figure },
          { label: "KES", numeric: true, value: row => units(row.amount), format: figure, total: list => units(sumOf<ShiftDetail["nozzles"][number]>(row => row.amount)(list)) },
        ]} /></div></section>
        {shift.tanks.length > 0 && <section><h3 className="mb-2 font-semibold">Tank dips</h3><div className="overflow-x-auto rounded-lg border"><SumTable rows={shift.tanks} rowKey={row => row.id} columns={[
          { label: "Tank", value: row => row.tankName },
          { label: "Opening", numeric: true, value: row => Number(row.opening), format: figure },
          { label: "Received", numeric: true, value: row => Number(row.received), format: figure },
          { label: "Dip cm", numeric: true, value: row => row.dipCm ?? "" },
          { label: "Closing", numeric: true, value: row => Number(row.closing), format: figure },
          { label: "Left the tank", numeric: true, value: row => Number(row.sold), format: figure },
        ]} /></div></section>}
        <section><h3 className="mb-2 font-semibold">Settlement</h3><div className="overflow-x-auto rounded-lg border"><SumTable rows={shift.staff} rowKey={row => row.employeeId} columns={[
          { label: "Attendant", value: row => row.staffName },
          ...(["expected", "cash", "mpesa", "bank", "discount", "returns", "internalUse", "expenses", "invoices", "charged"] as const).map(key => ({
            label: { expected: "Expected", cash: "Cash", mpesa: "M-Pesa", bank: "Bank", discount: "Discounts", returns: "Returns", internalUse: "Internal", expenses: "Expenses", invoices: "Invoices", charged: "Charged" }[key],
            numeric: true, value: (row: ShiftSummary["staff"][number]) => units(row[key] ?? 0), format: figure, total: (list: ShiftSummary["staff"]) => units(sumOf<ShiftSummary["staff"][number]>(row => row[key] ?? 0)(list)),
          })),
        ]} /></div></section>
        {shift.invoices.length > 0 && <section><h3 className="mb-2 font-semibold">Fleet invoices</h3><div className="overflow-x-auto rounded-lg border"><SumTable rows={shift.invoices} rowKey={row => row.id} columns={[
          { label: "Invoice", value: row => row.reference }, { label: "Client", value: row => row.client.name }, { label: "Vehicle", value: row => row.vehicle },
          { label: "Fuel", value: row => row.fuelType }, { label: "Litres", numeric: true, value: row => Number(row.litres), format: figure },
          { label: "KES", numeric: true, value: row => units(row.total), format: figure, total: list => units(sumOf<ShiftDetail["invoices"][number]>(row => row.total)(list)) },
        ]} /></div></section>}
        {shift.adjustments.length > 0 && <section><h3 className="mb-2 font-semibold">Unsold fuel and expenses</h3><div className="overflow-x-auto rounded-lg border"><SumTable rows={shift.adjustments} rowKey={row => row.id} columns={[
          { label: "Type", value: row => row.kind === "return" ? "Returned to tank" : row.kind === "expense" ? `Expense: ${row.category ?? ""}` : "Internal use" }, { label: "Fuel", value: row => row.fuelType },
          { label: "Litres", numeric: true, value: row => Number(row.litres), format: figure }, { label: "KES", numeric: true, value: row => units(row.value), format: figure },
          { label: "Note", value: row => row.note ?? "" },
        ]} /></div></section>}
      </div>}
    </DialogContent>
  </Dialog>;
}
