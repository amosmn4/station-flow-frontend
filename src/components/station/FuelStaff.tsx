import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Choice, DataTable, Field, Form, NamedOptions, Panel, Totals, errorMessage } from "./StationControls";
import { dateTime, money, shiftStatus, submitted, variance, write, type Shift, type Staff as StaffMember, type Workspace } from "./operations";

type Props = { workspace: Workspace; path: string; base: string; refresh: () => Promise<unknown> };

function CloseShift({ shift, path, refresh }: { shift: Shift; path: string; refresh: Props["refresh"] }) {
  const [litres, setLitres] = useState(shift.millilitres === null ? "" : String(shift.millilitres / 1000));
  const [cash, setCash] = useState(shift.cash === null ? "0" : String(shift.cash / 100));
  const [mpesa, setMpesa] = useState(shift.mpesa === null ? "0" : String(shift.mpesa / 100));
  const expected = Math.round(Math.round(Number(litres) * 1000) * shift.price / 1000);
  const tendered = Math.round(Number(cash) * 100) + Math.round(Number(mpesa) * 100);

  return <Form trigger={shift.endedAt ? "Resolve variance" : "End shift"} label={shift.endedAt ? "Save correction" : "End shift and reconcile"} reset={false} onSave={async fields => {
    const closed = await write<Shift>(`${path}/shifts/${shift.id}/close`, fields);
    await refresh();
    if (closed.reconciledAt) toast.success("Shift reconciled. Pump released.");
    else toast.warning("Variance saved. Resolve it before opening another fuel shift.");
  }}>
    <Field label="Litres from pump system" name="litres" type="number" step="0.001" min="0" required value={litres} onChange={e => setLitres(e.target.value)} />
    <Field label="Cash received (KES)" name="cash" type="number" step="0.01" min="0" required value={cash} onChange={e => setCash(e.target.value)} />
    <Field label="M-Pesa received (KES)" name="mpesa" type="number" step="0.01" min="0" required value={mpesa} onChange={e => setMpesa(e.target.value)} />
    {shift.endedAt && <Field label="Reason for correction" name="note" required maxLength={300} />}
    <div className="sm:col-span-2">
      <Totals values={[["Expected", expected], ["Submitted", tendered], ["Variance", tendered - expected]]} />
    </div>
  </Form>;
}

export function Fuel({ workspace, path, base, refresh }: Props) {
  const [employeeId, setEmployeeId] = useState("");
  const { pumps, staff, shifts } = workspace;
  const assignment = staff.find(person => person.id === employeeId)?.pumpIds ?? [];
  const availablePumps = pumps.filter(pump => !assignment.length || assignment.includes(pump.id));
  const pending = shifts.filter(shift => shift.endedAt);
  const canOpen = !!pumps.length && !!staff.length && !pending.length;
  return <div className="space-y-5">
    {pending.length > 0 && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm" role="status">
      New fuel shifts are blocked. Resolve the variance for {pending.map(shift => shift.pumpName).join(", ")}.
    </p>}
    <Panel title="Current shifts">
      <DataTable headings={["Pump", "Staff", "Fuel", "Opened", "Planned end", "Status", "Variance", "Action"]}
        empty="No open shifts or pending variances." rows={shifts.map(shift => ({
          id: shift.id, cells: [shift.pumpName, shift.staffName, shift.fuelType, dateTime(shift.openedAt),
            dateTime(shift.plannedEnd), shiftStatus(shift), shift.endedAt ? money(variance(shift)) : "—",
            <CloseShift key={shift.id} shift={shift} path={path} refresh={refresh} />],
        }))} />
    </Panel>
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Open a fuel shift">
        {(!pumps.length || !staff.length) && <p className="mb-4 text-sm text-muted-foreground">
          Add a pump and <Link className="underline" to={`${base}/staff`}>a staff member</Link> to open your first shift.
        </p>}
        <Form label="Open shift" disabled={!canOpen} success="Shift opened and staff clocked in." onSave={async fields => {
          await write(`${path}/shifts`, { ...fields,
            plannedEnd: fields.plannedEnd ? `${fields.plannedEnd}:00+03:00` : undefined });
          setEmployeeId("");
          await refresh();
        }}>
          <Choice label="Staff member" name="employeeId" placeholder="Select staff member" options={staff}
            value={employeeId} onChange={setEmployeeId} />
          <Choice key={employeeId} label="Pump" name="pumpId" placeholder="Select pump"
            options={availablePumps.map(pump => ({ ...pump, name: `${pump.name} · ${pump.fuelType}` }))} />
          <Field label="Fuel price (KES per litre)" name="price" type="number" min="0.01" step="0.01" required />
          <Field label="Planned end (Kenya time, optional)" name="plannedEnd" type="datetime-local" />
        </Form>
      </Panel>
      <Panel title="Pumps">
        <Form label="Add pump" success="Pump added." onSave={async fields => { await write(`${path}/pumps`, fields); await refresh(); }}>
          <Field label="Pump name" name="name" required maxLength={120} placeholder="Pump A" />
          <Choice label="Fuel type" name="fuelType" options={NamedOptions(["Diesel", "Petrol", "Kerosene"])} />
        </Form>
        <div className="mt-5"><DataTable headings={["Pump", "Fuel type"]} rows={pumps.map(pump => ({
          id: pump.id, cells: [pump.name, pump.fuelType],
        }))} empty="No pumps added." /></div>
      </Panel>
    </div>
  </div>;
}

export function Staff({ workspace, path, base, refresh }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  async function clock(employeeId: string, action: "in" | "out") {
    setBusy(employeeId);
    try {
      await write(`${path}/clock`, { employeeId, action });
      await refresh();
      toast.success(action === "in" ? "Staff member clocked in." : "Staff member clocked out.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }
  return <div className="space-y-5">
    <Panel title="Add a staff member">
      <Form label="Add staff" success="Staff member added." onSave={async fields => { await write(`${path}/staff`, fields); await refresh(); }}>
        <Field label="Full name" name="name" required maxLength={120} />
      </Form>
    </Panel>
    <Panel title="Attendance">
      <DataTable headings={["Staff member", "Assigned pumps", "Status", "Clocked in", "Action", "Pump assignment"]} rows={workspace.staff.map(person => {
        const active = workspace.clocks.find(entry => entry.employeeId === person.id);
        return { id: person.id, cells: [person.name, workspace.pumps.filter(pump => person.pumpIds?.includes(pump.id)).map(pump => pump.name).join(", ") || "Any pump", active ? "Clocked in" : "Clocked out", dateTime(active?.clockIn),
          active?.fuelShiftId ? <Button asChild variant="outline" size="sm"><Link to={`${base}/fuel`}>Go to fuel shift</Link></Button>
            : <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => clock(person.id, active ? "out" : "in")}>
                {active ? "Clock out" : "Clock in"}
              </Button>,
          <PumpAssignment key={`${person.id}:${person.pumpIds?.join(",")}`} person={person} pumps={workspace.pumps} path={path} refresh={refresh} />] };
      })} empty="Add a staff member to record attendance." />
    </Panel>
  </div>;
}

function PumpAssignment({ person, pumps, path, refresh }: {
  person: StaffMember; pumps: Workspace["pumps"]; path: string; refresh: Props["refresh"];
}) {
  const [selected, setSelected] = useState(person.pumpIds ?? []);
  return <Form trigger="Assign pumps" label="Save assignment" disabled={!pumps.length}
    success="Pump assignments saved." onSave={async () => {
      await write(`${path}/staff/${person.id}/pumps`, { pumpIds: selected });
      await refresh();
    }}>
    <fieldset className="sm:col-span-2 space-y-2">
      <legend className="mb-2 font-medium">Pumps for {person.name}</legend>
      {pumps.map(pump => <label key={pump.id} className="flex items-center gap-2">
        <input type="checkbox" checked={selected.includes(pump.id)} onChange={event => {
          setSelected(event.target.checked ? [...selected, pump.id] : selected.filter(id => id !== pump.id));
        }} />
        {pump.name} · {pump.fuelType}
      </label>)}
      <p className="text-sm text-muted-foreground">Clear all selections to allow this staff member to use any station pump.</p>
    </fieldset>
  </Form>;
}
