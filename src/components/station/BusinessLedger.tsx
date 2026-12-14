import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Choice, DataTable, Field, FilterBar, Form, NamedOptions, Panel, RowAction, Totals, VarianceCell, errorMessage } from "./StationControls";
import { RecordActions } from "./RecordActions";
import { Export, ReportHistory, type SavedReport } from "./StationReports";
import { dateTime, fuelTypes, money, read, today, write, type Shift, type Workspace } from "./operations";

type Client = { id: string; code: string; name: string; email?: string; phone?: string; vehicles?: string; discount?: number };
type Invoice = { id: string; client: { name: string }; reference: string; shiftId?: string; vehicle?: string;
  issuedAt: string; description: string; gross: number; discount: number; total: number; balance: number };
type Payment = { id: string; reference: string; paidAt: string; method: string; amount: number;
  invoice: { reference: string; shiftId?: string; client: { name: string } } };
type PumpReading = { id: string; day: string; pump: { name: string; fuelType: string }; nozzle?: { name: string; fuelType: string } | null; opening: string; closing: string; litres: string };
type TankReading = { id: string; day: string; tank: string; fuelType: string; litres: string; opening?: string; received?: string; dispensed?: string; expected?: string; variance?: string; note?: string };
type Ledger = { clients: Client[]; invoices: Invoice[]; payments: Payment[]; pumps: PumpReading[]; tanks: TankReading[] };
type Props = { path: string; workspace: Workspace; refresh: () => Promise<unknown> };

const paymentColumns = [
  { label: "Date", value: (row: Payment) => dateTime(row.paidAt) },
  { label: "Client", value: (row: Payment) => row.invoice.client.name },
  { label: "Invoice", value: (row: Payment) => row.invoice.reference },
  { label: "Payment reference", value: (row: Payment) => row.reference },
  { label: "Method", value: (row: Payment) => row.method },
  { label: "Amount (KES)", value: (row: Payment) => row.amount / 100 },
];

function invoicePrint(row: Invoice, station: string) {
  const popup = window.open("", "_blank", "width=720,height=650");
  if (!popup) return;
  popup.opener = null;
  popup.document.title = `Invoice ${row.reference}`;
  popup.document.body.style.cssText = "font: 16px system-ui; margin: 48px; white-space: pre-wrap";
  popup.document.body.textContent = [
    station, `Customer invoice ${row.reference}`, `Issued ${dateTime(row.issuedAt)}`, `Client: ${row.client.name}`,
    `Vehicle: ${row.vehicle || "—"}`, "", row.description, "", `Gross: ${money(row.gross)}`,
    `Discount: ${money(row.discount)}`, `Invoice total: ${money(row.total)}`, `Outstanding: ${money(row.balance)}`,
  ].join("\n");
  popup.print();
}

export function InvoiceForm({ path, workspace, refresh, shift, clients: supplied }: Props & {
  shift?: Shift; clients?: Client[];
}) {
  const list = useQuery({ queryKey: ["operations", path, "invoice-clients"], enabled: !supplied,
    queryFn: () => read<{ clients: Client[] }>(path + "/ledger?view=clients") });
  const clients = supplied ?? list.data?.clients;
  const [clientCode, setClientCode] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [litres, setLitres] = useState("");
  const [gross, setGross] = useState("");
  const [extra, setExtra] = useState("0");
  const client = clients?.find(item => item.code === clientCode);
  const linked = shift ?? workspace.shifts.find(item => item.id === shiftId);
  const line = linked?.nozzles?.find(item => item.fuelType === fuelType);
  const listed = workspace.prices.find(item => item.fuelType === fuelType);
  const rate = line ? line.price - (line.discount ?? 0) : listed ? listed.price - listed.discount : 0;
  const millilitres = fuelType ? Math.round(Number(litres || 0) * 1000) : 0;
  const autoGross = Math.round(millilitres * rate / 1000);
  const grossCents = gross === "" ? autoGross : Math.round(Number(gross) * 100);
  const fleetDiscount = Math.round(millilitres * (client?.discount ?? 0) / 1000);
  const total = grossCents - fleetDiscount - Math.round(Number(extra || 0) * 100);
  return <Form variant={shift ? "outline" : "default"} trigger={shift ? "Add invoice" : "Issue customer invoice"} label="Save invoice" onSave={async fields => {
    await write(path + "/ledger/invoices", { ...fields, shiftId: shift?.id ?? fields.shiftId });
    setClientCode(""); setShiftId(""); setFuelType(""); setLitres(""); setGross(""); setExtra("0");
    await refresh();
  }} success="Invoice issued." disabled={!clients?.length}>
        <Choice label="Customer" name="clientCode" placeholder="Select customer" value={clientCode} onChange={setClientCode}
          options={(clients ?? []).map(item => ({ id: item.code, name: item.discount ? `${item.name} (less ${money(item.discount)}/L)` : item.name }))} />
        <Field label="Invoice number (optional)" name="reference" maxLength={120} placeholder="Generated automatically" />
        {shift ? <p className="sm:col-span-2 text-sm text-muted-foreground">{shift.pumpName} · {shift.staffName}</p> : <Choice label="Linked fuel shift" name="shiftId" optional value={shiftId} onChange={setShiftId} options={[{ id: "", name: "Standalone invoice" },
          ...workspace.shifts.map(shift => ({ id: shift.id, name: `${shift.pumpName} · ${shift.staffName} · ${dateTime(shift.openedAt)}` }))]} />}
        <Field label="Vehicle registration" name="vehicle" maxLength={60} />
        <Field label="Description" name="description" required maxLength={120} />
        <Choice label="Fuel supplied" name="fuelType" optional value={fuelType} onChange={setFuelType}
          options={[{ id: "", name: "Not a fuel sale" }, ...NamedOptions(fuelTypes)]} />
        {fuelType ? <Field label="Litres" name="litres" type="number" min="0.001" step="0.001" required value={litres} onChange={event => setLitres(event.target.value)} />
          : <span className="max-sm:hidden" />}
        <Field label={fuelType ? "Gross amount (KES, worked out from litres)" : "Gross amount (KES)"} name="gross" type="number" min="0.01" step="0.01"
          required={!fuelType} value={gross} placeholder={fuelType && autoGross ? (autoGross / 100).toFixed(2) : undefined} onChange={event => setGross(event.target.value)} />
        <Field label="Other discount (KES)" name="discount" type="number" min="0" step="0.01" value={extra} onChange={event => setExtra(event.target.value)} />
        <Field label="Business date" name="day" type="date" defaultValue={today()} required />
        {fuelType && <div className="sm:col-span-2 rounded-md border bg-muted/30 p-3 text-sm">
          <p className="text-muted-foreground">{rate ? `${fuelType} at ${money(rate)} per litre${line ? " (this shift's price)" : ""}` : `No ${fuelType} price is set. Enter the gross amount.`}</p>
          <dl className="mt-2 grid grid-cols-3 gap-2 tabular-nums">
            <div><dt className="text-xs text-muted-foreground">Gross</dt><dd className="font-medium">{money(grossCents)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Fleet discount{client?.discount ? ` (${money(client.discount)}/L)` : ""}</dt><dd className="font-medium">{money(fleetDiscount)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Invoice total</dt><dd className={`font-semibold ${total < 0 ? "text-destructive" : ""}`}>{money(total)}</dd></div>
          </dl>
        </div>}
      </Form>;
}

function InvoicePayment({ invoice, save }: { invoice: Invoice; save: (fields: Record<string, string>) => Promise<void> }) {
  return <Form variant="outline" trigger="Record payment" label="Save payment" success="Payment saved."
    onSave={fields => save({ ...fields, invoiceReference: invoice.reference })}>
    <p className="sm:col-span-2 text-sm">{invoice.reference} · {invoice.client.name} · Balance {money(invoice.balance)}</p>
    <Field label="Payment reference (optional)" name="reference" maxLength={120} placeholder="M-Pesa code, or leave blank" />
    <Choice label="Payment method" name="method" options={NamedOptions(["Cash", "M-Pesa", "Card", "Bank"])} />
    <Field label="Amount (KES)" name="amount" type="number" min="0.01" max={invoice.balance / 100}
      step="0.01" defaultValue={invoice.balance / 100} required />
    <Field label="Business date" name="day" type="date" defaultValue={today()} required />
  </Form>;
}

function ReadingActions({ path, kind, row, refresh }: Pick<Props, "path" | "refresh"> & { kind: "pumps" | "tanks"; row: PumpReading | TankReading }) {
  const endpoint = `${path}/ledger/${kind}/${row.id}`;
  const title = "pump" in row ? `${row.pump.name}${row.nozzle ? " " + row.nozzle.name : ""} · ${row.day}` : `${row.tank} · ${row.day}`;
  return <div className="flex gap-1">
    <Form rowAction="edit" trigger={`Edit reading ${title}`} label="Save reading" success="Reading updated."
      onSave={async fields => { await write(endpoint + "/edit", fields); await refresh(); }}>
      <p className="sm:col-span-2 text-sm text-muted-foreground">{title}</p>
      {"pump" in row ? <>
        <Field label="Opening meter (L)" name="opening" type="number" min="0" step="0.001" required defaultValue={row.opening} />
        <Field label="Closing meter (L)" name="closing" type="number" min="0" step="0.001" required defaultValue={row.closing} />
      </> : <>
        <Choice label="Fuel type" name="fuelType" options={NamedOptions(["Diesel", "Petrol", "Kerosene"])} defaultValue={row.fuelType} />
        <Field label="Measured fuel level (L)" name="litres" type="number" min="0" step="0.001" required defaultValue={row.litres} />
        <Field label="Opening stock (L, optional)" name="opening" type="number" min="0" step="0.001" defaultValue={row.opening ?? ""} />
        <Field label="Received (L, optional)" name="received" type="number" min="0" step="0.001" defaultValue={row.received ?? ""} />
        <Field label="Dispensed (L, optional)" name="dispensed" type="number" min="0" step="0.001" defaultValue={row.dispensed ?? ""} />
        <Field label="Source reference or note" name="note" maxLength={190} defaultValue={row.note ?? ""} />
      </>}
    </Form>
    <Form rowAction="delete" trigger={`Delete reading ${title}`} label="Delete reading" variant="outline" success="Reading deleted."
      onSave={async fields => { await write(endpoint + "/remove", fields); await refresh(); }}>
      <p className="sm:col-span-2 text-sm">Delete the reading for {title}? The reason is kept in the audit log.</p>
      <Field label="Reason" name="reason" required maxLength={190} />
    </Form>
  </div>;
}

export function BusinessLedger({ path, workspace, refresh, view, station = "Station Flow" }: Props & {
  view: "pumps" | "tanks" | "clients" | "invoices" | "payments" | "report"; station?: string;
}) {
  const daily = view === "report";
  const cache = useQueryClient();
  const [savedPayments, setSavedPayments] = useState<Payment[]>([]);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [range, setRange] = useState({ from: daily ? today() : "", to: daily ? today() : "" });
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [preview, setPreview] = useState(false);
  const [readingPump, setReadingPump] = useState("");
  const readingNozzles = workspace.pumps.find(pump => pump.name === readingPump)?.nozzles ?? [];
  const query = useQuery({ queryKey: ["operations", path, "ledger", range], enabled: !daily, placeholderData: keepPreviousData,
    queryFn: () => read<Ledger>(`${path}/ledger?${new URLSearchParams(range)}`) });
  const data = query.data;
  const reload = async () => { await Promise.all([query.refetch(), refresh()]); };
  const save = (kind: keyof Ledger) => async (fields: Record<string, string>) => {
    await write(`${path}/ledger/${kind}`, fields);
    await refresh();
  };
  const labels = { pumps: "Daily pump readings", tanks: "Wet stock · tank readings", clients: "Fleet clients",
    invoices: "Customer invoices", payments: "Client payments", report: "Daily client payments report" };

  const [filter, setFilter] = useState<Record<string, string>>({});
  const unique = (values: string[]) => NamedOptions([...new Set(values)].sort());
  const dates = [{ key: "from", label: "From" }, { key: "to", label: "To" }];
  const specs = !data ? [] : {
    pumps: [...dates, { key: "pump", label: "Pump", all: "All pumps", options: unique(data.pumps.map(row => row.pump.name)) },
      { key: "fuelType", label: "Fuel type", all: "All fuel types", options: unique(data.pumps.map(row => row.nozzle?.fuelType ?? row.pump.fuelType)) }],
    tanks: [...dates, { key: "tank", label: "Tank", all: "All tanks", options: unique(data.tanks.map(row => row.tank)) },
      { key: "fuelType", label: "Fuel type", all: "All fuel types", options: unique(data.tanks.map(row => row.fuelType)) }],
    invoices: [...dates, { key: "client", label: "Customer", all: "All customers", options: unique(data.invoices.map(row => row.client.name)) },
      { key: "status", label: "Status", all: "All invoices", options: NamedOptions(["Balance due", "Paid"]) }],
    payments: [...dates, { key: "client", label: "Customer", all: "All customers", options: unique(data.payments.map(row => row.invoice.client.name)) },
      { key: "method", label: "Method", all: "All methods", options: NamedOptions(["Cash", "M-Pesa", "Card", "Bank"]) }],
    clients: [], report: [],
  }[view];
  const match = (value: string | undefined, key: string) => !filter[key] || value === filter[key];
  const pumpRows = (data?.pumps ?? []).filter(row => match(row.pump.name, "pump") && match(row.nozzle?.fuelType ?? row.pump.fuelType, "fuelType"));
  const tankRows = (data?.tanks ?? []).filter(row => match(row.tank, "tank") && match(row.fuelType, "fuelType"));
  const invoiceRows = (data?.invoices ?? []).filter(row => match(row.client.name, "client") && match(row.balance > 0 ? "Balance due" : "Paid", "status"));
  const paymentRows = daily ? savedPayments : (data?.payments ?? []).filter(row => match(row.invoice.client.name, "client") && match(row.method, "method"));
  const payments = <DataTable headings={[...paymentColumns.map(col => col.label), "Action"]}
    rows={paymentRows.map(row => ({ id: row.id, cells: [...paymentColumns.map(col => col.value(row)),
      <div className="flex flex-wrap gap-1"><RowAction action="view" label="View receipt" onClick={() => setReceipt(row)} />
      {!daily && <RecordActions path={path} kind="payment" id={row.id} title={row.reference} refresh={refresh} />}</div>] }))} />;
  function openCollections(saved: SavedReport<{ payments: Payment[] }>) {
    setRange({ from: saved.criteria.from, to: saved.criteria.to });
    setSavedPayments(saved.snapshot.payments);
    setPreview(true);
  }

  const actions = <>
      {daily && <Form variant="outline" trigger="Daily collections" label="Preview report"
        onSave={async values => {
          openCollections(await write(path + "/collection-report", { from: values.from, to: values.from }));
          await cache.invalidateQueries({ queryKey: ["operations", path, "saved-reports"] });
        }}>
        <Field label="Business date" name="from" type="date" defaultValue={range.from} required />
      </Form>}
      {view === "pumps" && <Form trigger="Record pump readings" label="Save readings" onSave={save("pumps")} success="Pump readings saved.">
        <Choice label="Pump" name="pump" options={workspace.pumps.map(pump => ({ id: pump.name, name: pump.name }))} placeholder="Choose pump"
          value={readingPump} onChange={setReadingPump} />
        <Choice key={readingPump} label="Nozzle" name="nozzle" placeholder="Choose nozzle"
          options={readingNozzles.map(nozzle => ({ id: nozzle.name, name: `${nozzle.name} · ${nozzle.fuelType}` }))} />
        <Field label="Business date" name="day" type="date" defaultValue={today()} required />
        <Field label="Opening meter (L)" name="opening" type="number" min="0" step="0.001" required />
        <Field label="Closing meter (L)" name="closing" type="number" min="0" step="0.001" required />
      </Form>}
      {view === "tanks" && <Form trigger="Record tank level" label="Save level" onSave={save("tanks")} success="Tank level saved.">
        <Field label="Tank name" name="tank" required maxLength={120} />
        <Choice label="Fuel type" name="fuelType" options={NamedOptions(["Diesel", "Petrol", "Kerosene"])} />
        <Field label="Business date" name="day" type="date" defaultValue={today()} required />
        <Field label="Measured fuel level (L)" name="litres" type="number" min="0" step="0.001" required />
        <Field label="Opening stock (L, optional)" name="opening" type="number" min="0" step="0.001" />
        <Field label="Received (L, optional)" name="received" type="number" min="0" step="0.001" />
        <Field label="Dispensed (L, optional)" name="dispensed" type="number" min="0" step="0.001" />
        <Field label="Source reference or note" name="note" maxLength={190} />
      </Form>}
      {view === "clients" && <Form trigger="Add client" label="Save client" onSave={save("clients")} success="Client saved.">
        <Field label="Client code (optional)" name="code" maxLength={120} placeholder="Generated automatically" />
        <Field label="Client name" name="name" required maxLength={120} />
        <Field label="Email" name="email" type="email" maxLength={190} />
        <Field label="Phone" name="phone" type="tel" maxLength={60} />
        <Field label="Fleet vehicle registrations" name="vehicles" maxLength={190} />
        <Field label="Fuel discount (KES per litre, optional)" name="discount" type="number" min="0" step="0.01" placeholder="0.00" />
        <p className="sm:col-span-2 text-sm text-muted-foreground">The discount comes off every litre on this client's fuel invoices automatically.</p>
      </Form>}
      {view === "invoices" && <InvoiceForm path={path} workspace={workspace} refresh={refresh} clients={data?.clients ?? []} />}
      {view === "payments" && <Form trigger="Record client payment" label="Save payment" onSave={save("payments")} success="Payment saved.">
        <Field label="Invoice number" name="invoiceReference" required maxLength={120} />
        <Field label="Payment reference (optional)" name="reference" maxLength={120} placeholder="M-Pesa code, or leave blank" />
        <Choice label="Payment method" name="method" options={NamedOptions(["Cash", "M-Pesa", "Card", "Bank"])} />
        <Field label="Amount (KES)" name="amount" type="number" min="0.01" step="0.01" required />
        <Field label="Business date" name="day" type="date" defaultValue={today()} required />
      </Form>}
  </>;
  const content = <>
    {specs.length > 0 && <FilterBar specs={specs} values={filter} onChange={next => {
      setFilter(next); setRange({ from: next.from ?? "", to: next.to ?? "" });
    }} />}
    {query.isFetching && <p className="text-sm text-muted-foreground">Loading records…</p>}
    {query.error && <p role="alert" className="text-sm text-destructive">{errorMessage(query.error)}</p>}
    {data && view === "pumps" && <DataTable headings={["Date", "Pump", "Nozzle", "Fuel", "Opening (L)", "Closing (L)", "Dispensed (L)", "Action"]}
      rows={pumpRows.map(row => ({ id: row.id, cells: [row.day, row.pump.name, row.nozzle?.name ?? "—", row.nozzle?.fuelType ?? row.pump.fuelType, row.opening, row.closing, row.litres,
        <ReadingActions path={path} kind="pumps" row={row} refresh={reload} />] }))} />}
    {data && view === "tanks" && <DataTable headings={["Date", "Tank", "Fuel", "Opening (L)", "Received (L)", "Dispensed (L)", "Expected (L)", "Measured (L)", "Variance (L)", "Source", "Action"]}
      rows={tankRows.map(row => ({ id: row.id, cells: [row.day, row.tank, row.fuelType, row.opening ?? "—", row.received ?? "—", row.dispensed ?? "—", row.expected ?? "—", row.litres, row.variance == null ? "—" : <VarianceCell value={Number(row.variance)} format={value => value.toFixed(3) + " L"} />, row.note ?? "—",
        <ReadingActions path={path} kind="tanks" row={row} refresh={reload} />] }))} />}
    {data && view === "clients" && <DataTable headings={["Code", "Client", "Email", "Phone", "Vehicles", "Fuel discount", "Action"]}
      rows={data.clients.map(row => ({ id: row.id, cells: [row.code, row.name, row.email, row.phone, row.vehicles, row.discount ? `${money(row.discount)}/L` : "-",
        <RecordActions path={path} kind="client" id={row.id} title={row.name} refresh={refresh}
          fields={{ name: row.name, email: row.email, phone: row.phone, vehicles: row.vehicles, discount: row.discount ? String(row.discount / 100) : "" }}
          labels={{ vehicles: "Vehicle registrations", discount: "Fuel discount (KES per litre)" }} />] }))} />}
    {data && view === "invoices" && <DataTable headings={["Date", "Number", "Customer", "Vehicle", "Total", "Balance", "Action"]}
      rows={invoiceRows.map(row => ({ id: row.id, cells: [dateTime(row.issuedAt), row.reference, row.client.name, row.vehicle ?? "—",
        money(row.total), money(row.balance), <div className="flex flex-wrap gap-1"><RowAction action="view" label="Preview invoice" onClick={() => setInvoice(row)} /><RecordActions path={path} kind="invoice" id={row.id} title={row.reference} refresh={refresh} />{row.balance > 0 && <InvoicePayment invoice={row} save={save("payments")} />}</div>] }))} />}
    {data && view === "payments" && payments}
    {daily && <ReportHistory path={path} scope="collections" onOpen={openCollections} />}
    <Dialog open={preview && daily} onOpenChange={setPreview}>
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] w-[96vw] max-w-5xl overflow-y-auto">
        <DialogTitle>Client payments · {range.from}</DialogTitle>
        {<>
          <Totals values={["Cash", "M-Pesa", "Card", "Bank"].map(method => [
            method, savedPayments.filter(row => row.method === method).reduce((sum, row) => sum + row.amount, 0),
          ])} />
          {payments}
          <Export name={`client-payments-${range.from}`} rows={savedPayments} columns={paymentColumns} />
        </>}
      </DialogContent>
    </Dialog>
    <Dialog open={!!receipt} onOpenChange={open => { if (!open) setReceipt(null); }}>
      {receipt && <DialogContent aria-describedby={undefined}>
        <DialogTitle>Payment receipt {receipt.reference}</DialogTitle>
        <dl className="space-y-2">{paymentColumns.map(column => <div key={column.label}>
          <dt className="text-sm text-muted-foreground">{column.label}</dt><dd>{column.value(receipt)}</dd>
        </div>)}</dl>
        <div className="flex flex-wrap gap-2">
          <Export name={"receipt-" + receipt.reference} rows={[receipt]} columns={paymentColumns} />
          <Button variant="brand" onClick={() => {
            const popup = window.open("", "_blank", "width=720,height=650");
            if (!popup) return;
            popup.opener = null;
            popup.document.title = "Receipt " + receipt.reference;
            popup.document.body.style.cssText = "font: 16px system-ui; margin: 48px; white-space: pre-wrap";
            popup.document.body.textContent = ["Payment receipt", ...paymentColumns.map(column =>
              column.label + ": " + column.value(receipt))].join("\n");
            popup.print();
          }}>Print / Save PDF</Button>
        </div>
      </DialogContent>}
    </Dialog>
    <Dialog open={!!invoice} onOpenChange={open => { if (!open) setInvoice(null); }}>
      {invoice && <DialogContent aria-describedby={undefined}>
        <DialogTitle>Customer invoice {invoice.reference}</DialogTitle>
        <p>{invoice.client.name} · {dateTime(invoice.issuedAt)} · {invoice.vehicle ?? "No vehicle specified"}</p>
        <p>{invoice.description}</p>
        <Totals values={[["Gross", invoice.gross], ["Discount", invoice.discount], ["Total", invoice.total], ["Balance", invoice.balance]]} />
        <Button onClick={() => invoicePrint(invoice, station)}>Print invoice</Button>
      </DialogContent>}
    </Dialog>
  </>;
  return <Panel title={labels[view]} actions={actions}>{content}</Panel>;
}
