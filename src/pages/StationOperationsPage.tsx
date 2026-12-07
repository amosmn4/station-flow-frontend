import { toast } from "sonner";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ModulePageShell } from "@/components/layout/ModulePageShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAppPaths } from "@/hooks/useAppPaths";
import { useSession } from "@/data/sessionStore";
import { Choice, DataTable, Empty, Field, Form, ModuleTabs, Panel, errorMessage } from "@/components/station/StationControls";
import { Fuel, Staff } from "@/components/station/FuelStaff";
import { Finance, Reports } from "@/components/station/StationReports";
import { StationTrade } from "@/components/station/StationTrade";
import { read, sectionModules, write, type StationList, type Workspace } from "@/components/station/operations";
import { navigation, overview, stationsPage } from "@/components/station/navigation";

function Setup({ data, onSelect, refresh, base }: {
  data: StationList; onSelect: (id: string) => void; refresh: () => Promise<unknown>; base: string;
}) {
  const [stationId, setStationId] = useState("");
  return <div className="space-y-5">
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Register a station">
        <Form label="Register station" success="Station registered." onSave={async fields => {
          const station = await write<{ id: string }>("", fields);
          setStationId(station.id);
          onSelect(station.id);
          await refresh();
        }}>
          <Field label="Station name" name="name" required maxLength={120} />
          <Field label="Town (optional)" name="city" maxLength={120} />
        </Form>
      </Panel>
      <Panel title="Create a station manager">
        {!data.stations.length && <p className="mb-4 text-sm text-muted-foreground">Register a station first.</p>}
        <Form label="Create manager" disabled={!data.stations.length} onSave={async fields => {
          confirmPassword(fields);
          const { emailStatus } = await write<{ emailStatus: string }>(`/${fields.stationId}/managers/create`, { name: fields.name, email: fields.email, password: fields.password });
          managerNotice("Manager created.", emailStatus);
          await refresh();
        }}>
          <Choice label="Station" options={data.stations} name="stationId" placeholder="Select station"
            value={stationId} onChange={setStationId} />
          <Field label="Manager name" name="name" required maxLength={120} />
          <Field label="Email address" name="email" type="email" required maxLength={190} />
          <PasswordFields />
        </Form>
      </Panel>
    </div>
    <Panel title="Registered stations">
      <DataTable headings={["Station", "Town", "Station managers", "Action"]} rows={data.stations.map(station => ({
        id: station.id, cells: [station.name, station.city ?? "—",
          data.stationManagers.filter(manager => manager.homeLocation === station.id).map(manager =>
            <div key={manager.id}>{manager.name} · {manager.email} ({manager.status})</div>),
          <Button variant="outline" size="sm" asChild>
            <Link to={base} onClick={() => onSelect(station.id)}>View station</Link>
          </Button>],
      }))} />
    </Panel>
    <Panel title="Station managers">
      <DataTable headings={["Name", "Email", "Station", "Status", "Action"]} rows={data.stationManagers.map(manager => ({
        id: manager.id,
        cells: [manager.name, manager.email, data.stations.find(station => station.id === manager.homeLocation)?.name ?? "—",
          manager.status, <Form trigger="Reset password" label="Save new password" onSave={async fields => {
            confirmPassword(fields);
            const { emailStatus } = await write<{ emailStatus: string }>(
              `/${manager.homeLocation}/managers/${manager.id}/password`, { password: fields.password });
            managerNotice("Password reset. Previous sessions ended.", emailStatus);
            await refresh();
          }}><p className="sm:col-span-2 text-sm">{manager.name} · {manager.email}</p><PasswordFields /></Form>],
      }))} />
    </Panel>
  </div>;
}

function PasswordFields() {
  return <>
    <Field label="Password (at least 12 characters)" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} />
    <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={72} />
    <p className="sm:col-span-2 text-sm text-muted-foreground">The email includes sign-in instructions. Share the password with the manager privately.</p>
  </>;
}

function confirmPassword(fields: Record<string, string>) {
  if (fields.password !== fields.confirmPassword) throw new Error("Passwords do not match.");
}

function managerNotice(message: string, emailStatus: string) {
  if (emailStatus === "sent") toast.success(`${message} Sign-in instructions sent.`);
  else toast.warning(`${message} ${emailStatus === "unconfigured" ? "Email is not configured." : "Email delivery failed."}`);
}

function Overview({ workspace, base }: { workspace: Workspace; base: string }) {
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-3">
      {[
        { label: "Open fuel shifts", value: workspace.shifts.filter(shift => !shift.endedAt).length, section: "fuel" },
        { label: "Variances to resolve", value: workspace.shifts.filter(shift => shift.endedAt).length, section: "fuel" },
        { label: "Staff clocked in", value: workspace.clocks.length, section: "staff" },
      ].map(item => <Link to={`${base}/${item.section}`} key={item.label}>
        <Card className="p-4 hover:border-primary"><p className="text-sm text-muted-foreground">{item.label}</p>
          <p className="mt-1 text-2xl font-semibold">{item.value}</p></Card>
      </Link>)}
    </div>
    {(!workspace.pumps.length || !workspace.staff.length) && <Panel title="Set up your first fuel shift">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li><Link className="underline" to={`${base}/fuel`}>Add a pump and select its fuel type.</Link></li>
        <li><Link className="underline" to={`${base}/staff`}>Add the staff member who will run the pump.</Link></li>
        <li><Link className="underline" to={`${base}/fuel`}>Open a shift by selecting the pump, staff member and fuel price.</Link></li>
      </ol>
    </Panel>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {navigation.map(({ section, label, icon: Icon, description }) =>
        <Link to={`${base}/${section}`} key={section}>
          <Card className="flex h-full gap-3 p-4 hover:border-primary">
            <Icon className="h-5 w-5 shrink-0 text-primary" />
            <div><h2 className="font-semibold">{label}</h2><p className="text-sm text-muted-foreground">{description}</p></div>
          </Card>
        </Link>)}
    </div>
  </div>;
}

export default function StationOperationsPage() {
  const { section = "" } = useParams();
  const page = [overview, stationsPage, ...navigation].find(item => item.section === section);
  const { base } = useAppPaths();
  const { user } = useSession();
  const cache = useQueryClient();
  const [selection, setSelection] = useState(() => sessionStorage.getItem(`operations.station.${user.id}`) ?? "");
  const list = useQuery({ queryKey: ["operations", "stations", user.id], queryFn: () => read<StationList>("") });
  const station = list.data?.stations.find(item => item.id === selection) ?? list.data?.stations[0];
  const path = station ? `/${station.id}` : "";
  const workspace = useQuery({ queryKey: ["operations", path, "workspace"], enabled: !!station && !!page && section !== "locations",
    queryFn: () => read<Workspace>(`${path}/workspace`) });
  const refresh = () => cache.invalidateQueries({ queryKey: ["operations"] });

  function select(id: string) {
    setSelection(id);
    sessionStorage.setItem(`operations.station.${user.id}`, id);
  }

  if (!page) return <Navigate to={base} replace />;
  if (section === "locations" && list.data && !list.data.admin) return <Navigate to={base} replace />;
  const data = workspace.data;
  const props = data ? { workspace: data, path, base, refresh } : null;
  return <ModulePageShell title={page.label} description={section === "locations" ? "Register stations and assign their managers." : station?.name ?? ""} icon={page.icon}>
    {list.isLoading && <Empty>Loading stations…</Empty>}
    {list.error && <p role="alert" className="text-sm text-destructive">{errorMessage(list.error)}</p>}
    {section === "locations" && list.data?.admin && <Setup data={list.data} onSelect={select} refresh={refresh} base={base} />}
    {section !== "locations" && list.data && !station && <Panel title="No station available">
      {list.data.admin ? <Button asChild><Link to={`${base}/locations`}>Register a station</Link></Button>
        : <Empty>Ask your administrator to assign an active station to your account.</Empty>}
    </Panel>}
    {section !== "locations" && list.data?.admin && station && <div className="max-w-xs">
      <Choice label="Viewing station" options={list.data.stations} value={station.id} onChange={select} />
    </div>}
    {section !== "locations" && workspace.isFetching && !data && <Empty>Loading station records…</Empty>}
    {workspace.error && <p role="alert" className="text-sm text-destructive">{errorMessage(workspace.error)}</p>}
    {props && <div key={`${path}-${section}`}>
      {section === "" && <Overview workspace={props.workspace} base={base} />}
      {section === "fuel" && <ModuleTabs tabs={[
        { label: "Operations", render: () => <Fuel {...props} /> },
        { label: "Reports", render: () => <Reports path={path} staff={props.workspace.staff} module="Fuel" /> },
      ]} />}
      {section === "staff" && <ModuleTabs tabs={[
        { label: "Attendance", render: () => <Staff {...props} /> },
        { label: "Reports", render: () => <Reports path={path} staff={props.workspace.staff} mode="staff" /> },
      ]} />}
      {section === "finance" && <ModuleTabs tabs={[
        { label: "Overview", render: () => <Finance path={path} refresh={refresh} /> },
        { label: "Reports", render: () => <Reports path={path} staff={props.workspace.staff} mode="finance" /> },
      ]} />}
      {section === "reports" && <Reports path={path} staff={props.workspace.staff} />}
      {sectionModules[section] && <StationTrade module={sectionModules[section]} stock={props.workspace.stock} path={path} refresh={refresh} />}
    </div>}
  </ModulePageShell>;
}
