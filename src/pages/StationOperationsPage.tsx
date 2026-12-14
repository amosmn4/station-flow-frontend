import { Eye } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ModulePageShell } from "@/components/layout/ModulePageShell";
import { Button } from "@/components/ui/button";
import { useAppPaths } from "@/hooks/useAppPaths";
import { useSession } from "@/data/sessionStore";
import { Choice, DataTable, Empty, Field, Form, ModuleTabs, Panel, RowAction, errorMessage } from "@/components/station/StationControls";
import { RecordActions } from "@/components/station/RecordActions";
import { Attendance, Fuel, FuelSales, Pumps, Staff } from "@/components/station/FuelStaff";
import { FuelOverview, FuelPrices } from "@/components/station/FuelOverview";
import { Finance, Reports } from "@/components/station/StationReports";
import { BusinessLedger } from "@/components/station/BusinessLedger";
import { StationDashboard } from "@/components/station/StationDashboard";
import { StockCatalogue, workTabs } from "@/components/station/StationWork";
import { History, QuickEntry, StationTrade, hasQuickEntry } from "@/components/station/StationTrade";
import { read, sectionModules, staffFor, write, type StationList, type Workspace } from "@/components/station/operations";
import { autoServices, navigation, overview, stationsPage } from "@/components/station/navigation";

function Setup({ data, onSelect, refresh, base, actionsOnly = false, selected = "", overviewActions = false }: {
  data: StationList; onSelect: (id: string) => void; refresh: () => Promise<unknown>; base: string; actionsOnly?: boolean; selected?: string; overviewActions?: boolean;
}) {
  const [stationId, setStationId] = useState(selected);
  if (actionsOnly) return <>
        <Form variant={overviewActions ? "gold" : "default"} label="Register station" success="Station registered." onSave={async fields => {
          const station = await write<{ id: string }>("", fields);
          setStationId(station.id);
          onSelect(station.id);
          await refresh();
        }}>
          <Field label="Station name" name="name" required maxLength={120} />
          <Field label="Town (optional)" name="city" maxLength={120} />
        </Form>
        <Form variant={overviewActions ? "default" : "brand"} label="Create manager" disabled={!data.stations.length} onSave={async fields => {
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
  </>;
  return <div className="space-y-5">
    <Panel title="Registered stations">
      <DataTable headings={["Station", "Town", "Station managers", "Action"]} rows={data.stations.map(station => ({
        id: station.id, cells: [station.name, station.city ?? "—",
          data.stationManagers.filter(manager => manager.homeLocation === station.id).map(manager =>
            <div key={manager.id}>{manager.name} · {manager.email} ({manager.status})</div>),
          <div className="flex gap-1 flex-wrap"><RowAction action="view" label={"View " + station.name} asChild>
            <Link to={base} onClick={() => onSelect(station.id)}><Eye aria-hidden="true" /></Link>
          </RowAction><RecordActions path={"/" + station.id} kind="station" id={station.id} title={station.name} refresh={refresh} fields={{ name: station.name, city: station.city }} /></div>],
      }))} />
    </Panel>
    <Panel title="Station managers">
      <DataTable headings={["Name", "Email", "Station", "Status", "Action"]} rows={data.stationManagers.map(manager => ({
        id: manager.id,
        cells: [manager.name, manager.email, data.stations.find(station => station.id === manager.homeLocation)?.name ?? "—",
          manager.status, <div className="flex flex-wrap gap-1"><RecordActions path={"/" + manager.homeLocation} kind="manager" id={manager.id} title={manager.name} refresh={refresh} fields={{ name: manager.name, email: manager.email }} /><Form trigger="Reset password" label="Save new password" onSave={async fields => {
            confirmPassword(fields);
            const { emailStatus } = await write<{ emailStatus: string }>(
              `/${manager.homeLocation}/managers/${manager.id}/password`, { password: fields.password });
            managerNotice("Password reset. Previous sessions ended.", emailStatus);
            await refresh();
          }}><p className="sm:col-span-2 text-sm">{manager.name} · {manager.email}</p><PasswordFields /></Form></div>],
      }))} />
    </Panel>
  </div>;
}

function PasswordFields() {
  return <>
    <Field label="Password (at least 10 characters, letters and numbers)" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
    <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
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

export default function StationOperationsPage() {
  const { section = "" } = useParams();
  const [params] = useSearchParams();
  const service = autoServices.find(item => item.id === params.get("service")) ?? autoServices[0];
  const page = [overview, stationsPage, ...navigation].find(item => item.section === section);
  const { base } = useAppPaths();
  const { user } = useSession();
  const cache = useQueryClient();
  const [selection, setSelection] = useState(() => sessionStorage.getItem(`operations.station.${user.id}`) ?? "");
  const list = useQuery({ queryKey: ["operations", "stations", user.id], queryFn: () => read<StationList>("") });
  const station = list.data?.stations.find(item => item.id === selection) ?? (list.data?.stations.length === 1 ? list.data.stations[0] : undefined);
  const path = station ? `/${station.id}` : "";
  const workspace = useQuery({ queryKey: ["operations", path, "workspace"], enabled: !!station && !!page && section !== "locations",
    queryFn: () => read<Workspace>(`${path}/workspace`) });
  const refresh = () => cache.invalidateQueries({ queryKey: ["operations"] });

  function select(id: string) {
    setSelection(id);
    sessionStorage.setItem(`operations.station.${user.id}`, id);
  }

  if (section === "carwash" || section === "lubricants") return <Navigate replace to={base + "/automotive?service=" + (section === "carwash" ? "Car+Wash" : "Lubricants")} />;
  if (!page) return <Navigate to={base} replace />;
  if (section === "locations" && list.data && !list.data.admin) return <Navigate to={base} replace />;
  const data = workspace.data;
  const props = data ? { workspace: data, path, base, refresh, station: station?.name } : null;
  const adminActions = list.data?.admin && (section === "locations" || !section);
  const hasStations = !!list.data?.stations.length;
  const activityModule = section === "automotive" ? service.module : section === "inventory" ? "Inventory" : sectionModules[section];
  return <ModulePageShell title={section === "automotive" ? service.label : page.label} description={section === "locations" ? "Register stations and assign their managers." : station?.name ?? "Select a station"} icon={page.icon}
    actions={<>
      {list.data?.admin && section !== "locations" && hasStations && <Choice label="Viewing station" options={list.data.stations}
        placeholder="Select station" value={station?.id ?? ""} onChange={select} />}
      {adminActions && <Setup data={list.data} onSelect={select} refresh={refresh} base={base} selected={station?.id} overviewActions={!section} actionsOnly />}
      {props && activityModule && hasQuickEntry(activityModule) && <QuickEntry key={activityModule} module={activityModule} stock={props.workspace.stock}
        staff={staffFor(props.workspace.staff, activityModule)} path={path} refresh={refresh} />}
      {props && section === "fuel" && <>
        <Button size="sm" variant="brand" asChild><Link to={base + "/inventory?inventory=Wet+stock"}>Wet stock</Link></Button>
      </>}
    </>}>
    {list.isLoading && <Empty>Loading stations…</Empty>}
    {list.error && <p role="alert" className="text-sm text-destructive">{errorMessage(list.error)}</p>}
    {section === "locations" && list.data?.admin && <Setup data={list.data} onSelect={select} refresh={refresh} base={base} />}
    {section !== "locations" && list.data && !station && <Panel title={hasStations ? "Choose a station" : "No station available"}>
      {list.data.admin && hasStations ? <Empty>Select the station you want to work in.</Empty> : list.data.admin ? <Button asChild><Link to={`${base}/locations`}>Register a station</Link></Button>
        : <Empty>Ask your administrator to assign an active station to your account.</Empty>}
    </Panel>}
    {section !== "locations" && workspace.isFetching && !data && <Empty>Loading station records…</Empty>}
    {workspace.error && <p role="alert" className="text-sm text-destructive">{errorMessage(workspace.error)}</p>}
    {props && <div key={`${path}-${section}`}>
      {section === "" && <StationDashboard workspace={data} path={path} base={base} admin={!!list.data?.admin} />}
      {section === "fuel" && <ModuleTabs scope="fuel" tabs={[
        { label: "Overview", render: () => <FuelOverview {...props} /> },
        { label: "Shifts", render: () => <Fuel {...props} /> },
        { label: "Sales", render: () => <FuelSales {...props} /> },
        { label: "Pumps & nozzles", render: () => <Pumps {...props} /> },
        { label: "Meter readings", render: () => <BusinessLedger {...props} view="pumps" /> },
        { label: "Prices", render: () => <FuelPrices {...props} /> },
        { label: "Reports", render: () => <Reports path={path} staff={staffFor(data.staff, "Fuel")} pumps={data.pumps} module="Fuel" /> },
      ]} />}
      {section === "staff" && <ModuleTabs scope="staff" tabs={[
        { label: "Staff", render: () => <Staff {...props} /> },
        { label: "Attendance", render: () => <Attendance {...props} /> },
        { label: "Reports", render: () => <Reports path={path} staff={data.staff} mode="staff" /> },
      ]} />}
      {section === "finance" && <ModuleTabs tabs={[
        { label: "Overview", render: () => <Finance path={path} refresh={refresh} /> },
        { label: "Fleet clients", render: () => <BusinessLedger {...props} view="clients" /> },
        { label: "Customer invoices", render: () => <BusinessLedger {...props} view="invoices" station={station?.name} /> },
        { label: "Client payments", render: () => <BusinessLedger {...props} view="payments" /> },
        { label: "Reports", render: () => <Reports path={path} staff={data.staff} mode="finance" /> },
        { label: "Daily collections", render: () => <BusinessLedger {...props} view="report" /> },
      ]} />}
      {section === "reports" && <ModuleTabs tabs={[
        { label: "Sales & operations", render: () => <Reports path={path} staff={props.workspace.staff} pumps={data.pumps} /> },
        { label: "Daily client payments", render: () => <BusinessLedger {...props} view="report" /> },
      ]} />}
      {section === "inventory" && <ModuleTabs scope="inventory" tabs={[
        { label: "All dry stock", render: () => <StockCatalogue module="Inventory" stock={data.stock} path={path} refresh={refresh} /> },
        ...workTabs("Inventory", { path, stock: data.stock, staff: staffFor(data.staff, "Inventory"), refresh, admin: list.data?.admin }),
        { label: "All movements", render: () => <Panel title="Stock movements across modules">
          <History path={path} module="all" refresh={refresh} group="movements" />
        </Panel> },
        { label: "Wet stock", render: () => <BusinessLedger {...props} view="tanks" /> },
        { label: "Reports", render: () => <Reports path={path} module="Inventory" /> },
      ]} />}
      {section === "automotive" && <StationTrade key={service.id} {...props} module={service.module} stock={data.stock} staff={staffFor(data.staff, service.module)} />}
      {section !== "automotive" && section !== "inventory" && sectionModules[section] && <StationTrade module={sectionModules[section]} stock={props.workspace.stock} staff={staffFor(props.workspace.staff, sectionModules[section])} path={path} refresh={refresh} />}
    </div>}
  </ModulePageShell>;
}
