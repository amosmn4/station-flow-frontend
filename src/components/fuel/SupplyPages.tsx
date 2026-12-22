import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Form, errorMessage } from "@/components/station/StationControls";
import { today } from "@/components/station/operations";
import { dayLabel, figure, fuelOrder, fuelWrite, kes, kesLabel, litres, units, useFuel, useSetup, type Supplier } from "./fuelData";
import { Box, Choices, Figures, FuelDot, Icon, InlineForm, Loading, MoreDetails, Notice, Pill, SumTable, sumOf } from "./FuelUi";
import { usePeriod } from "./Period";
import { useAccess } from "@/components/access/access";
import type { FuelPageProps } from "./OpenShiftPage";

type Purchase = {
  id: string; reference: string; day: string; fuelType: string; supplier: string; tank: string; ordered: number; received: number; costPerLitre: number;
  value: number; transportMode: string; transporterName: string | null; transportCost: number; truck: string | null; paidAt: string | null; shiftNumber: number | null;
};

function SupplierForm({ supplier, path, refresh }: { supplier?: Supplier; path: string; refresh: () => Promise<unknown> }) {
  const [mode, setMode] = useState(supplier?.transportMode ?? "supplier");
  const fuels = (supplier?.fuels ?? "").split(",");
  return <Form label={supplier ? "Save supplier" : "Add supplier"} trigger={supplier ? "Edit" : undefined} variant={supplier ? "outline" : "default"}
    success={supplier ? "Supplier saved." : "Supplier added."} reset={false} onSave={async fields => {
      await fuelWrite(path, supplier ? `/suppliers/${supplier.id}` : "/suppliers", { ...fields, fuels: fuelOrder.filter(type => fields[`fuel_${type}`]) });
      await refresh();
    }}>
    <Field label="Supplier name" name="name" required maxLength={120} defaultValue={supplier?.name} />
    <Field label="KRA PIN" name="kraPin" required maxLength={11} placeholder="P051234567X" defaultValue={supplier?.kraPin} />
    <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-medium">Fuels supplied</legend>
      <div className="flex flex-wrap gap-4">{fuelOrder.map(type => <label key={type} className="flex items-center gap-2 text-sm">
        <input type="checkbox" name={`fuel_${type}`} value="1" defaultChecked={!supplier || fuels.includes(type)} className="h-4 w-4 accent-[hsl(var(--primary))]" />{type}</label>)}</div>
    </fieldset>
    <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-semibold">Transport</legend>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="radio" name="transportMode" value="supplier" checked={mode === "supplier"} onChange={() => setMode("supplier")} />Supplier delivers</label>
        <label className="flex items-center gap-2"><input type="radio" name="transportMode" value="transporter" checked={mode === "transporter"} onChange={() => setMode("transporter")} />Outsourced to a transporter</label>
      </div>
    </fieldset>
    {mode === "transporter" && <>
      <Field label="Transporter name" name="transporterName" required maxLength={120} defaultValue={supplier?.transporterName ?? ""} />
      <Field label="Transporter phone" name="transporterPhone" maxLength={40} defaultValue={supplier?.transporterPhone ?? ""} />
      <Field label="Transporter KRA PIN" name="transporterPin" maxLength={11} defaultValue={supplier?.transporterPin ?? ""} />
      <Field label="Transport rate per litre (KES)" name="transportRate" inputMode="decimal" defaultValue={supplier?.transportRate ? units(supplier.transportRate) : ""} />
    </>}
    <MoreDetails hint="registration, EPRA licence, contact person" open={!!(supplier?.regNo || supplier?.epraLicence || supplier?.contactName || supplier?.phone || supplier?.email || supplier?.address)}>
      <Field label="Company registration number" name="regNo" maxLength={60} placeholder="CPR/2010/12345" defaultValue={supplier?.regNo ?? ""} />
      <Field label="EPRA licence number" name="epraLicence" maxLength={60} defaultValue={supplier?.epraLicence ?? ""} />
      <Field label="Contact person" name="contactName" maxLength={120} defaultValue={supplier?.contactName ?? ""} />
      <Field label="Phone" name="phone" maxLength={40} defaultValue={supplier?.phone ?? ""} />
      <Field label="Email" name="email" type="email" maxLength={190} defaultValue={supplier?.email ?? ""} />
      <Field label="Address" name="address" maxLength={190} defaultValue={supplier?.address ?? ""} />
    </MoreDetails>
  </Form>;
}

export function Suppliers({ path, refresh }: FuelPageProps) {
  const edit = useAccess().can("finance", "edit");
  const setup = useSetup(path);
  if (setup.isLoading) return <Loading what="suppliers" />;
  const rows = setup.data?.suppliers ?? [];
  return <div className="space-y-5">
    <Figures items={[
      { label: "Suppliers", value: rows.length },
      { label: "Owed for fuel", value: kesLabel(sumOf<Supplier>(row => row.owed)(rows)) },
      { label: "Owed for transport", value: kesLabel(sumOf<Supplier>(row => row.transportOwed)(rows)) },
      { label: "Outsourced transport", value: rows.filter(row => row.transportMode === "transporter").length, note: "suppliers using a transporter" },
    ]} />
    <Box title="Suppliers" icon="factory" flush actions={edit ? <SupplierForm path={path} refresh={refresh} /> : undefined}>
      <SumTable rows={rows} rowKey={row => row.id} empty="No suppliers yet." exportName="fuel-suppliers" exportTitle="Fuel suppliers" columns={[
        { label: "Supplier", value: row => row.name, show: row => <div><b className="font-medium">{row.name}</b><span className="block text-xs text-muted-foreground">{row.fuels.split(",").filter(Boolean).join(", ")}</span></div> },
        { label: "KRA PIN", value: row => row.kraPin, show: row => <span className="font-mono">{row.kraPin}</span> },
        { label: "Reg. no.", value: row => row.regNo ?? "" },
        { label: "EPRA licence", value: row => row.epraLicence ?? "" },
        { label: "Contact", value: row => [row.contactName, row.phone].filter(Boolean).join(", "), show: row => <div>{row.contactName}<span className="block text-xs text-muted-foreground">{row.phone} {row.email}</span></div> },
        { label: "Transport", value: row => row.transportMode === "transporter" ? `Outsourced: ${row.transporterName}` : "Supplier delivers",
          show: row => row.transportMode === "transporter" ? <div>{row.transporterName}<span className="block text-xs text-muted-foreground">KES {kes(row.transportRate)} / L</span></div> : <Pill>Supplier delivers</Pill> },
        { label: "Owed KES", numeric: true, value: row => units(row.owed + row.transportOwed), format: figure, total: list => units(sumOf<Supplier>(row => row.owed + row.transportOwed)(list)) },
        { label: "", value: () => "", show: row => edit ? <SupplierForm supplier={row} path={path} refresh={refresh} /> : null },
      ]} />
    </Box>
  </div>;
}

export function Purchases({ path, refresh }: FuelPageProps) {
  const edit = useAccess().can("finance", "edit");
  const { from, to, label } = usePeriod();
  const setup = useSetup(path);
  const list = useFuel<{ purchases: Purchase[] }>(path, "/purchases", from, to);
  const [supplierId, setSupplierId] = useState("");
  const [tankId, setTankId] = useState("");
  const [mode, setMode] = useState("");
  const [received, setReceived] = useState("");
  if (setup.isLoading) return <Loading what="purchases" />;
  const data = setup.data!;
  const rows = list.data?.purchases ?? [];
  const supplier = data.suppliers.find(row => row.id === supplierId);
  const tank = data.tanks.find(row => row.id === tankId);
  const transport = mode || supplier?.transportMode || "supplier";
  const suggested = supplier?.transportRate && received ? Math.round(Number(received) * supplier.transportRate) : 0;

  async function markPaid(row: Purchase) {
    try {
      await fuelWrite(path, `/purchases/${row.id}/paid`, {});
      await refresh();
      toast.success(`${row.reference} marked as paid.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return <div className="space-y-5">
    <Figures items={[
      { label: `Litres received, ${label}`, value: litres(sumOf<Purchase>(row => row.received)(rows)), note: `${rows.length} deliver${rows.length === 1 ? "y" : "ies"}` },
      { label: "Fuel cost", value: kesLabel(sumOf<Purchase>(row => row.value)(rows)) },
      { label: "Transport cost", value: kesLabel(sumOf<Purchase>(row => row.transportCost)(rows)) },
      { label: "Unpaid", value: kesLabel(sumOf<Purchase>(row => row.paidAt ? 0 : row.value + row.transportCost)(rows)), bad: rows.some(row => !row.paidAt) },
    ]} />
    <Box title="Record a delivery" icon="local_gas_station" note={data.shift ? `Shift #${data.shift.number} is open, so this delivery is counted in its tank check.` : "No shift is open, so the tank stock goes up straight away."}>
      {!edit ? <p className="text-sm text-muted-foreground">Your role can view deliveries only.</p> : !data.suppliers.length || !data.tanks.length ? <Notice>Add {!data.suppliers.length ? "a supplier" : ""}{!data.suppliers.length && !data.tanks.length ? " and " : ""}{!data.tanks.length ? "a tank" : ""} first.</Notice> :
        <InlineForm submit="Save delivery" success="Delivery recorded." onSave={async fields => {
          await fuelWrite(path, "/purchases", { ...fields, paid: fields.paid === "1" });
          setReceived("");
          await refresh();
        }}>
          <Choices label="Supplier" name="supplierId" placeholder="Select supplier" value={supplierId} onChange={setSupplierId} options={data.suppliers.map(row => ({ id: row.id, name: row.name }))} />
          <Choices label="Into tank" name="tankId" placeholder="Select tank" value={tankId} onChange={setTankId} options={data.tanks.map(row => ({ id: row.id, name: `${row.name}, ${row.fuelType}` }))} />
          <Field label="Delivery date" name="day" type="date" required max={today()} defaultValue={today()} />
          <Field label="Delivery note / invoice no." name="reference" required maxLength={60} />
          <Field label="Litres received (by dip)" name="received" required inputMode="decimal" value={received} onChange={event => setReceived(event.target.value)} />
          <Field label="Cost per litre (KES)" name="costPerLitre" required inputMode="decimal" />
          <Choices label="Transport" name="transportMode" value={transport} onChange={setMode} options={[{ id: "supplier", name: "Supplier delivered" }, { id: "transporter", name: "Outsourced transporter" }]} />
          {transport === "transporter" && <>
            <Field label="Transporter" name="transporterName" maxLength={120} defaultValue={supplier?.transporterName ?? ""} key={`t-${supplierId}`} />
            <Field label="Transport cost (KES)" name="transportCost" inputMode="decimal" placeholder={suggested ? `${figure(units(suggested))} at the supplier's rate` : ""} />
          </>}
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="paid" value="1" className="h-4 w-4" />Already paid</label>
          <MoreDetails hint="litres ordered, truck and driver">
            <Field label="Litres ordered" name="ordered" inputMode="decimal" placeholder="Same as received if left blank" />
            <Field label="Truck and driver" name="truck" maxLength={120} placeholder="KBX 900Z, J. Otieno" />
          </MoreDetails>
          {tank && <p className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-3"><FuelDot type={tank.fuelType} />{tank.name} holds {litres(Math.round(Number(tank.stock) * 100))} of {figure(Number(tank.capacity))} L now.</p>}
        </InlineForm>}
    </Box>
    <Box title={`Deliveries, ${label}`} icon="inventory" flush>
      {list.isLoading ? <div className="p-4"><Loading /></div> : <SumTable rows={rows} rowKey={row => row.id} empty="No deliveries in this period."
        exportName={`fuel-purchases-${from}-${to}`} exportTitle={`Fuel purchases, ${label}`} columns={[
          { label: "Date", value: row => dayLabel(row.day) },
          { label: "Reference", value: row => row.reference },
          { label: "Supplier", value: row => row.supplier },
          { label: "Tank", value: row => `${row.tank} (${row.fuelType})` },
          { label: "Ordered L", numeric: true, value: row => units(row.ordered), format: figure, total: l => units(sumOf<Purchase>(row => row.ordered)(l)) },
          { label: "Received L", numeric: true, value: row => units(row.received), format: figure, total: l => units(sumOf<Purchase>(row => row.received)(l)),
            show: row => <span className={row.received < row.ordered ? "text-destructive" : ""}>{litres(row.received)}</span> },
          { label: "Cost KES", numeric: true, value: row => units(row.value), format: figure, total: l => units(sumOf<Purchase>(row => row.value)(l)) },
          { label: "Transport KES", numeric: true, value: row => units(row.transportCost), format: figure, total: l => units(sumOf<Purchase>(row => row.transportCost)(l)) },
          { label: "Shift", value: row => row.shiftNumber ? `#${row.shiftNumber}` : "" },
          { label: "Paid", value: row => row.paidAt ? "Paid" : "Unpaid", show: row => row.paidAt ? <Pill tone="ok">Paid</Pill>
            : !edit ? <Pill tone="warn">Unpaid</Pill> : <Button size="sm" variant="outline" onClick={() => markPaid(row)}><Icon name="done" size={16} />Mark paid</Button> },
        ]} />}
    </Box>
  </div>;
}
