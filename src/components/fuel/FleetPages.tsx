import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field, Form, ModuleTabs, errorMessage } from "@/components/station/StationControls";
import { today } from "@/components/station/operations";
import { dayLabel, figure, fuelRead, fuelWrite, kes, kesLabel, litres, plates, units, useFuel, type Client } from "./fuelData";
import { Box, Choices, Figures, Icon, InlineForm, Loading, MoreDetails, Pill, SumTable, sumOf } from "./FuelUi";
import { usePeriod } from "./Period";
import { useAccess } from "@/components/access/access";
import type { FuelPageProps } from "./OpenShiftPage";

export type ClientRow = Client & {
  vehicleList: { reg: string; litres: number; total: number; lastDay: string | null }[];
  litres: number; invoiced: number; paid: number; outstanding: number; balance: number; oldestUnpaid: string | null;
};
type Statement = { client: Client; opening: number; closing: number; lines: { day: string; reference: string; details: string; debit: number; credit: number; balance: number }[] };
type Payment = { id: string; day: string; reference: string; method: string; amount: number; invoice: string; clientId: string; client: string };
const methods = ["Cash", "M-Pesa", "Bank", "Card"].map(name => ({ id: name, name }));
const daysSince = (day: string | null) => day ? Math.floor((Date.parse(today()) - Date.parse(day)) / 86400000) : 0;

function ClientForm({ client, path, refresh }: { client?: ClientRow; path: string; refresh: () => Promise<unknown> }) {
  return <Form label={client ? "Save client" : "Add fleet client"} trigger={client ? "Edit" : undefined} variant={client ? "outline" : "default"}
    success={client ? "Client saved." : "Fleet client added."} onSave={async fields => {
      await fuelWrite(path, client ? `/clients/${client.id}` : "/clients", fields);
      await refresh();
    }}>
    <Field label="Client name" name="name" required maxLength={120} defaultValue={client?.name} />
    <Field label="Credit limit (KES)" name="creditLimit" inputMode="decimal" defaultValue={client ? units(client.creditLimit) || "" : ""} />
    <div className="sm:col-span-2"><Field label="Vehicle registrations, separated by commas" name="vehicles" maxLength={190} placeholder="KDA 123A, KCB 456B" defaultValue={client?.vehicles ?? ""} /></div>
    <MoreDetails hint="contact, KRA PIN, discount" open={!!(client?.contactName || client?.phone || client?.email || client?.kraPin || client?.discount)}>
      <Field label="Contact person" name="contactName" maxLength={120} defaultValue={client?.contactName ?? ""} />
      <Field label="Phone" name="phone" maxLength={60} defaultValue={client?.phone ?? ""} />
      <Field label="Email" name="email" type="email" maxLength={190} defaultValue={client?.email ?? ""} />
      <Field label="KRA PIN" name="kraPin" maxLength={11} placeholder="P051234567X" defaultValue={client?.kraPin ?? ""} />
      <Field label="Discount per litre (KES)" name="discount" inputMode="decimal" defaultValue={client ? units(client.discount) || "" : ""} />
    </MoreDetails>
  </Form>;
}

export function FleetClients({ path, refresh }: FuelPageProps) {
  const { from, to, label } = usePeriod();
  const edit = useAccess().can("finance", "edit");
  const list = useFuel<{ clients: ClientRow[] }>(path, "/clients", from, to);
  const [selected, setSelected] = useState("");
  const rows = list.data?.clients ?? [];
  const client = rows.find(row => row.id === selected);
  const vehicles = rows.flatMap(row => row.vehicleList.map(vehicle => ({ ...vehicle, client: row.name })));
  if (list.isLoading) return <Loading what="fleet clients" />;
  if (list.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(list.error)}</p>;
  if (client) return <ClientDetail client={client} path={path} refresh={refresh} onBack={() => setSelected("")} />;
  return <div className="space-y-5">
    <Figures items={[
      { label: "Fleet clients", value: rows.length, note: `${vehicles.length} vehicles registered` },
      { label: `Fuel on invoice, ${label}`, value: `${litres(sumOf<ClientRow>(row => row.litres)(rows))} L` },
      { label: "Invoiced", value: kesLabel(sumOf<ClientRow>(row => row.invoiced)(rows)), note: `Paid ${kesLabel(sumOf<ClientRow>(row => row.paid)(rows))}` },
      { label: "Outstanding", value: kesLabel(sumOf<ClientRow>(row => row.outstanding)(rows)), bad: rows.some(row => row.creditLimit && row.outstanding > row.creditLimit) },
    ]} />
    <Box title="Fleet clients" icon="local_shipping" flush note="Click a client to open the statement, take a payment or edit vehicles." actions={edit ? <ClientForm path={path} refresh={refresh} /> : undefined}>
      <SumTable rows={rows} rowKey={row => row.id} onRow={row => setSelected(row.id)} empty="No fleet clients yet. Add one to sell fuel on invoice."
        exportName={`fleet-clients-${from}-${to}`} exportTitle={`Fleet clients, ${label}`} columns={[
          { label: "Code", value: row => row.code },
          { label: "Client", value: row => row.name, show: row => <span className="font-medium">{row.name}</span> },
          { label: "Vehicles", value: row => plates(row.vehicles).length },
          { label: "Litres", numeric: true, value: row => units(row.litres), format: figure, total: list => units(sumOf<ClientRow>(row => row.litres)(list)) },
          { label: "Invoiced KES", numeric: true, value: row => units(row.invoiced), format: figure, total: list => units(sumOf<ClientRow>(row => row.invoiced)(list)) },
          { label: "Paid KES", numeric: true, value: row => units(row.paid), format: figure, total: list => units(sumOf<ClientRow>(row => row.paid)(list)) },
          { label: "Outstanding KES", numeric: true, value: row => units(row.outstanding), format: figure, total: list => units(sumOf<ClientRow>(row => row.outstanding)(list)),
            show: row => <span className={row.creditLimit && row.outstanding > row.creditLimit ? "font-semibold text-destructive" : ""}>{kes(row.outstanding)}</span> },
          { label: "Credit limit", numeric: true, value: row => units(row.creditLimit), format: value => value ? figure(value) : "None" },
        ]} />
    </Box>
    <Box title={`Fuel by vehicle, ${label}`} icon="directions_car" flush>
      <SumTable rows={vehicles.filter(row => row.litres)} rowKey={row => `${row.client}-${row.reg}`} empty="No fleet fuel in this period."
        exportName={`fleet-vehicles-${from}-${to}`} columns={[
          { label: "Vehicle", value: row => row.reg, show: row => <span className="font-mono font-medium">{row.reg}</span> },
          { label: "Client", value: row => row.client },
          { label: "Litres", numeric: true, value: row => units(row.litres), format: figure, total: list => units(list.reduce((t, row) => t + row.litres, 0)) },
          { label: "Value KES", numeric: true, value: row => units(row.total), format: figure, total: list => units(list.reduce((t, row) => t + row.total, 0)) },
          { label: "Last fuelled", value: row => dayLabel(row.lastDay) },
        ]} />
    </Box>
  </div>;
}

function ClientDetail({ client, path, refresh, onBack }: { client: ClientRow; path: string; refresh: () => Promise<unknown>; onBack: () => void }) {
  const { from, to, label } = usePeriod();
  const edit = useAccess().can("finance", "edit");
  const statement = useQuery({ queryKey: ["operations", path, "fuel", "statement", client.id, from, to],
    queryFn: () => fuelRead<Statement>(path, `/clients/${client.id}/statement?from=${from}&to=${to}`) });
  const lines = statement.data?.lines ?? [];
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button variant="ghost" size="sm" onClick={onBack}><Icon name="arrow_back" size={18} />All fleet clients</Button>
      {edit && <ClientForm client={client} path={path} refresh={refresh} />}
    </div>
    <div className="rounded-xl border bg-card p-4">
      <h2 className="text-xl font-semibold">{client.name} <span className="text-sm font-normal text-muted-foreground">{client.code}</span></h2>
      <p className="mt-1 text-sm text-muted-foreground">{[client.contactName, client.phone, client.email, client.kraPin && `KRA PIN ${client.kraPin}`].filter(Boolean).join(" · ") || "No contact details"}</p>
    </div>
    <Figures items={[
      { label: "Balance today", value: kesLabel(client.balance), bad: !!client.creditLimit && client.balance > client.creditLimit, note: client.creditLimit ? `Limit ${kesLabel(client.creditLimit)}` : "No credit limit" },
      { label: `Invoiced, ${label}`, value: kesLabel(client.invoiced), note: `${litres(client.litres)} L` },
      { label: `Paid, ${label}`, value: kesLabel(client.paid) },
      { label: "Oldest unpaid", value: client.oldestUnpaid ? `${daysSince(client.oldestUnpaid)} days` : "None", note: dayLabel(client.oldestUnpaid) },
    ]} />
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Box title={`Statement of account, ${label}`} icon="receipt_long" flush>
        {statement.isLoading ? <div className="p-4"><Loading what="the statement" /></div> : statement.error ? <p role="alert" className="p-4 text-sm text-destructive">{errorMessage(statement.error)}</p> : <>
          <p className="flex justify-between border-b px-4 py-2 text-sm"><span className="text-muted-foreground">Balance brought forward</span><b className="tabular-nums">{kes(statement.data!.opening)}</b></p>
          <SumTable rows={lines} rowKey={row => `${row.reference}-${row.day}-${row.balance}`} empty="No invoices or payments in this period."
            exportName={`statement-${client.code}-${from}-${to}`} exportTitle={`${client.name} statement, ${label}`} columns={[
              { label: "Date", value: row => dayLabel(row.day) },
              { label: "Reference", value: row => row.reference },
              { label: "Details", value: row => row.details },
              { label: "Invoiced", numeric: true, value: row => units(row.debit), format: value => value ? figure(value) : "", total: list => units(list.reduce((t, row) => t + row.debit, 0)) },
              { label: "Paid", numeric: true, value: row => units(row.credit), format: value => value ? figure(value) : "", total: list => units(list.reduce((t, row) => t + row.credit, 0)) },
              { label: "Balance", numeric: true, value: row => units(row.balance), format: figure },
            ]} />
          <p className="flex justify-between border-t bg-muted/40 px-4 py-2 text-sm font-semibold"><span>Balance at {dayLabel(to)}</span><span className="tabular-nums">KES {kes(statement.data!.closing)}</span></p>
        </>}
      </Box>
      <div className="space-y-5">
        <Box title="Receive a payment" icon="payments">
          {!edit ? <p className="text-sm text-muted-foreground">Your role can view payments only.</p> : client.balance > 0 ? <PaymentForm path={path} refresh={refresh} clientId={client.id} /> : <p className="text-sm text-muted-foreground">Nothing is owed.</p>}
        </Box>
        <Box title="Vehicles" icon="directions_car" flush>
          <SumTable rows={client.vehicleList} rowKey={row => row.reg} empty="No vehicles registered." columns={[
            { label: "Reg", value: row => row.reg, show: row => <span className="font-mono">{row.reg}</span> },
            { label: "Litres", numeric: true, value: row => units(row.litres), format: figure },
            { label: "KES", numeric: true, value: row => units(row.total), format: figure },
            { label: "Last fuelled", value: row => dayLabel(row.lastDay) },
          ]} />
        </Box>
      </div>
    </div>
  </div>;
}

function PaymentForm({ path, refresh, clientId, clients }: { path: string; refresh: () => Promise<unknown>; clientId?: string; clients?: ClientRow[] }) {
  return <InlineForm submit="Record payment" success="Payment recorded against the oldest invoices first." wide={false}
    onSave={async fields => {
      await fuelWrite(path, `/clients/${clientId ?? fields.clientId}/payments`, fields);
      await refresh();
    }}>
    {clients && <Choices label="Client" name="clientId" placeholder="Select client" options={clients.filter(row => row.balance > 0).map(row => ({ id: row.id, name: `${row.name}, owes ${kes(row.balance)}` }))} />}
    <Field label="Date paid" name="day" type="date" required max={today()} defaultValue={today()} />
    <Choices label="Paid by" name="method" options={methods} defaultValue="M-Pesa" />
    <Field label="Reference (M-Pesa code, cheque no.)" name="reference" required maxLength={60} />
    <Field label="Amount (KES)" name="amount" required inputMode="decimal" />
  </InlineForm>;
}

export function ClientAccounts({ path, refresh }: FuelPageProps) {
  const { from, to, label } = usePeriod();
  const edit = useAccess().can("finance", "edit");
  const list = useFuel<{ clients: ClientRow[] }>(path, "/clients", from, to);
  const payments = useFuel<{ payments: Payment[] }>(path, "/payments", from, to);
  const rows = list.data?.clients ?? [];
  const paid = payments.data?.payments ?? [];
  const age = (row: ClientRow) => daysSince(row.oldestUnpaid);
  return <div className="space-y-5">
    <Figures items={[
      { label: "Owed at period end", value: kesLabel(sumOf<ClientRow>(row => row.outstanding)(rows)) },
      { label: `Invoiced, ${label}`, value: kesLabel(sumOf<ClientRow>(row => row.invoiced)(rows)) },
      { label: `Collected, ${label}`, value: kesLabel(sumOf<Payment>(row => row.amount)(paid)), note: `${paid.length} payment${paid.length === 1 ? "" : "s"}` },
      { label: "Over 30 days", value: kesLabel(sumOf<ClientRow>(row => age(row) > 30 ? row.balance : 0)(rows)), bad: rows.some(row => age(row) > 30 && row.balance > 0) },
    ]} />
    <ModuleTabs scope="accounts" tabs={[
      { label: "Summary", render: () => <Box title={`Client balances, ${label}`} icon="account_balance_wallet" flush>
        {list.isLoading ? <div className="p-4"><Loading /></div> : <SumTable rows={rows} rowKey={row => row.id} exportName={`client-accounts-${from}-${to}`} exportTitle={`Client accounts, ${label}`} columns={[
          { label: "Client", value: row => row.name },
          { label: "Invoiced", numeric: true, value: row => units(row.invoiced), format: figure, total: l => units(sumOf<ClientRow>(row => row.invoiced)(l)) },
          { label: "Paid", numeric: true, value: row => units(row.paid), format: figure, total: l => units(sumOf<ClientRow>(row => row.paid)(l)) },
          { label: "Owed at period end", numeric: true, value: row => units(row.outstanding), format: figure, total: l => units(sumOf<ClientRow>(row => row.outstanding)(l)) },
          { label: "Owed today", numeric: true, value: row => units(row.balance), format: figure, total: l => units(sumOf<ClientRow>(row => row.balance)(l)) },
          { label: "Oldest unpaid", value: row => row.oldestUnpaid ?? "", show: row => row.oldestUnpaid ? <Pill tone={age(row) > 30 ? "bad" : age(row) > 14 ? "warn" : "idle"}>{age(row)} days</Pill> : <span className="text-muted-foreground">Paid up</span> },
        ]} />}
      </Box> },
      { label: "Payments", render: () => <div className="grid gap-5 xl:grid-cols-[1fr_1.6fr]">
        <Box title="Receive a payment" icon="payments" note="The payment clears the oldest invoices first.">
          {edit ? <PaymentForm path={path} refresh={refresh} clients={rows} /> : <p className="text-sm text-muted-foreground">Your role can view payments only.</p>}
        </Box>
        <Box title={`Payments received, ${label}`} icon="receipt" flush>
          {payments.isLoading ? <div className="p-4"><Loading /></div> : <SumTable rows={paid} rowKey={row => row.id} exportName={`client-payments-${from}-${to}`} exportTitle={`Client payments, ${label}`} columns={[
            { label: "Date", value: row => dayLabel(row.day) }, { label: "Client", value: row => row.client }, { label: "Reference", value: row => row.reference },
            { label: "Method", value: row => row.method }, { label: "Invoice", value: row => row.invoice },
            { label: "Amount KES", numeric: true, value: row => units(row.amount), format: figure, total: l => units(sumOf<Payment>(row => row.amount)(l)) },
          ]} />}
        </Box>
      </div> },
    ]} />
  </div>;
}
