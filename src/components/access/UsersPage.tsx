import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Form, ModuleTabs, errorMessage } from "@/components/station/StationControls";
import { dateTime } from "@/components/station/operations";
import { Box, Choices, Icon, InlineForm, Loading, Notice, Pill, SumTable } from "@/components/fuel/FuelUi";
import { accessRead, accessWrite, useAccess, type Area, type Level } from "./access";

type Role = { id: string; key: string | null; name: string; description: string | null; permissions: Record<Area, Level>; users: number; builtIn: boolean; assignable: boolean };
type Person = { id: string; name: string; email: string; status: string; activeRole: string; roleId: string; homeLocation: string | null; allStations: boolean; lastLogin: string | null };
type Team = { owner: boolean; users: Person[]; roles: Role[]; stations: { id: string; name: string }[]; areas: { key: Area; label: string; note: string }[]; levels: Level[] };

const levelNames: Record<Level, string> = { none: "No access", view: "View", edit: "Edit", manage: "Manage" };
const levelNotes: Record<Level, string> = { none: "Hidden", view: "Read only", edit: "Can record", manage: "Can also change settings and void" };

function passwordCheck(fields: Record<string, string>) {
  if (fields.password !== fields.confirmPassword) throw new Error("Passwords do not match.");
}

function PersonFields({ team, person }: { team: Team; person?: Person }) {
  return <>
    <Field label="Full name" name="name" required maxLength={120} defaultValue={person?.name} />
    {!person && <Field label="Email (used to sign in)" name="email" type="email" required maxLength={190} />}
    <Choices label="Role" name="roleId" defaultValue={person?.roleId} options={team.roles.filter(role => role.assignable).map(role => ({ id: role.id, name: role.name }))} />
    <Choices label="Works at" name="stationId" defaultValue={person ? person.allStations ? "all" : person.homeLocation ?? "" : team.stations.length === 1 && !team.owner ? team.stations[0].id : ""} placeholder="Select station"
      options={team.owner ? [...team.stations, { id: "all", name: "All stations" }] : team.stations} />
  </>;
}

function PasswordFields() {
  return <>
    <Field label="Password (at least 10 characters, letters and numbers)" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
    <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
    <p className="text-sm text-muted-foreground sm:col-span-2">Share the password with the person privately. They get an email with sign-in instructions.</p>
  </>;
}

const notice = (message: string, status: string) => status === "sent" ? toast.success(`${message} Sign-in instructions sent.`)
  : toast.warning(`${message} ${status === "unconfigured" ? "Email is not configured, so tell them yourself." : "The email could not be sent."}`);

function People({ team, refresh }: { team: Team; refresh: () => Promise<unknown> }) {
  const roleName = (id: string) => id === "owner" ? "Owner" : team.roles.find(role => role.id === id)?.name ?? "Station manager";
  const where = (person: Person) => person.activeRole === "Admin" || person.allStations ? "All stations" : team.stations.find(row => row.id === person.homeLocation)?.name ?? "Not assigned";
  return <Box title={team.owner ? "People who sign in" : `People at ${team.stations.map(station => station.name).join(", ")}`} icon="group" flush
    note={team.owner ? undefined : "You can add people here and give them roles with no more rights than your own. The business owner sets what each role can do."} actions={<Form label="Add user" reset success="" onSave={async fields => {
    passwordCheck(fields);
    const result = await accessWrite<{ emailStatus: string }>("/team/users", fields);
    notice(`${fields.name} added.`, result.emailStatus);
    await refresh();
  }}><PersonFields team={team} /><PasswordFields /></Form>}>
    <SumTable rows={team.users} rowKey={row => row.id} empty={team.owner ? "No one added yet." : "No one added at this station yet. Use Add user."} exportName="users" exportTitle="Users and roles" columns={[
      { label: "Name", value: row => row.name, show: row => <div><b className="font-medium">{row.name}</b><span className="block text-xs text-muted-foreground">{row.email}</span></div> },
      { label: "Role", value: row => roleName(row.roleId), show: row => row.activeRole === "Admin" ? <Pill tone="live">Owner</Pill> : roleName(row.roleId) },
      { label: "Works at", value: where },
      { label: "Status", value: row => row.status, show: row => <Pill tone={row.status === "Active" ? "ok" : row.status === "Inactive" ? "bad" : "warn"}>{row.status === "Inactive" ? "Switched off" : row.status}</Pill> },
      { label: "Last sign in", value: row => row.lastLogin ? dateTime(row.lastLogin) : "Never" },
      { label: "", value: () => "", show: row => row.activeRole === "Admin" ? null : <div className="flex justify-end gap-1">
        <Form label="Save" trigger="Edit" variant="outline" reset={false} success="User saved." onSave={async fields => {
          await accessWrite(`/team/users/${row.id}`, fields);
          await refresh();
        }}>
          <PersonFields team={team} person={row} />
          <Choices label="Can sign in" name="status" defaultValue={row.status === "Inactive" ? "Inactive" : "Active"}
            options={[{ id: "Active", name: "Yes" }, { id: "Inactive", name: "No, switch this account off" }]} />
        </Form>
        {row.status !== "Inactive" && <Form label="Save new password" trigger="Password" variant="outline" success="" onSave={async fields => {
          passwordCheck(fields);
          const result = await accessWrite<{ emailStatus: string }>(`/team/users/${row.id}/password`, fields);
          notice("Password reset. Their old sessions have ended.", result.emailStatus);
          await refresh();
        }}><p className="text-sm sm:col-span-2">{row.name} · {row.email}</p><PasswordFields /></Form>}
      </div> },
    ]} />
  </Box>;
}

function Matrix({ id, team, value, onChange }: { id: string; team: Team; value: Record<Area, Level>; onChange?: (area: Area, level: Level) => void }) {
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><th className="px-4 py-2">Module</th>
      {team.levels.map(level => <th key={level} className="px-3 py-2 text-center" title={levelNotes[level]}>{levelNames[level]}</th>)}</tr></thead>
    <tbody>{team.areas.map(area => <tr key={area.key} className="border-b last:border-0">
      <td className="px-4 py-2"><b className="font-medium">{area.label}</b><span className="block text-xs text-muted-foreground">{area.note}</span></td>
      {team.levels.map(level => <td key={level} className="px-3 py-2 text-center">
        <input type="radio" className="h-4 w-4 accent-[hsl(var(--primary))]" name={`${id}-${area.key}`} aria-label={`${area.label}: ${levelNames[level]}`}
          checked={value[area.key] === level} disabled={!onChange} onChange={() => onChange?.(area.key, level)} />
      </td>)}
    </tr>)}</tbody>
  </table></div>;
}

function RoleEditor({ team, role, refresh, onDone }: { team: Team; role?: Role; refresh: () => Promise<unknown>; onDone?: () => void }) {
  const blank = Object.fromEntries(team.areas.map(area => [area.key, "none"])) as Record<Area, Level>;
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [rights, setRights] = useState<Record<Area, Level>>(role?.permissions ?? blank);
  const [busy, setBusy] = useState(false);
  const changed = !role || name !== role.name || description !== (role.description ?? "") || JSON.stringify(rights) !== JSON.stringify(role.permissions);
  async function save(remove = false) {
    if (remove && !window.confirm(`Remove the ${role?.name} role?`)) return;
    setBusy(true);
    try {
      await accessWrite(role ? `/team/roles/${role.id}` : "/team/roles", remove ? { remove: true } : { name, description, permissions: rights });
      await refresh();
      toast.success(remove ? "Role removed." : role ? `${name} saved. People in this role get the new rights straight away.` : `${name} created.`);
      onDone?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return <section className="rounded-xl border bg-card">
    <header className="flex flex-wrap items-end gap-3 border-b px-4 py-3">
      <div className="min-w-[180px] flex-1"><label className="text-xs text-muted-foreground" htmlFor={`name-${role?.id ?? "new"}`}>Role name</label>
        <Input id={`name-${role?.id ?? "new"}`} value={name} maxLength={60} onChange={event => setName(event.target.value)} className="h-9" /></div>
      <div className="min-w-[220px] flex-[2]"><label className="text-xs text-muted-foreground" htmlFor={`desc-${role?.id ?? "new"}`}>What this role does</label>
        <Input id={`desc-${role?.id ?? "new"}`} value={description} maxLength={190} onChange={event => setDescription(event.target.value)} className="h-9" /></div>
      <div className="flex items-center gap-2">
        {role && <span className="text-sm text-muted-foreground">{role.users} {role.users === 1 ? "person" : "people"}</span>}
        {role?.builtIn && <Pill>Built in</Pill>}
        {role && !role.builtIn && <Button variant="ghost" size="sm" disabled={busy || role.users > 0} title={role.users ? "Move its people to another role first" : undefined} onClick={() => save(true)}><Icon name="delete" size={18} />Remove</Button>}
        <Button size="sm" disabled={busy || !changed || !name.trim()} onClick={() => save()}>{busy ? "Saving…" : role ? "Save rights" : "Create role"}</Button>
      </div>
    </header>
    <Matrix id={role?.id ?? "new"} team={team} value={rights} onChange={(area, level) => setRights(current => ({ ...current, [area]: level }))} />
  </section>;
}

function Roles({ team, refresh }: { team: Team; refresh: () => Promise<unknown> }) {
  const [adding, setAdding] = useState(false);
  if (!team.owner) return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">What each role can do. Only the business owner can change these.</p>
    {team.roles.map(role => <Box key={role.id} title={role.name} icon="badge" note={role.description ?? undefined} flush
      actions={role.assignable ? <Pill tone="ok">You can give this</Pill> : <Pill>More rights than yours</Pill>}>
      <Matrix id={role.id} team={team} value={role.permissions} /></Box>)}
  </div>;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-3xl text-sm text-muted-foreground">{team.levels.map(level => `${levelNames[level]}: ${levelNotes[level].toLowerCase()}`).join(". ")}.</p>
      {!adding && <Button onClick={() => setAdding(true)}><Icon name="add" size={18} />New role</Button>}
    </div>
    {adding && <div className="space-y-2"><RoleEditor team={team} refresh={refresh} onDone={() => setAdding(false)} />
      <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>Cancel</Button></div>}
    <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3">
      <span><b>Owner</b><span className="ml-2 text-sm text-muted-foreground">Manage on every module, at every station. This cannot be changed.</span></span><Pill tone="live">Full access</Pill></section>
    {team.roles.map(role => <RoleEditor key={`${role.id}-${JSON.stringify(role.permissions)}-${role.name}`} team={team} role={role} refresh={refresh} />)}
  </div>;
}

function BusinessProfile({ refresh }: { refresh: () => Promise<unknown> }) {
  const { access } = useAccess();
  const business = access?.business;
  return <Box title="Business profile" icon="storefront" note="The business name is printed at the top of every PDF, Excel and Word download.">
    <InlineForm key={business?.name ?? "new"} submit="Save business profile" success="Business profile saved." onSave={async fields => { await accessWrite("/business", fields); await refresh(); }}>
      <Field label="Business name" name="name" required maxLength={120} defaultValue={business?.name ?? ""} />
      <Field label="KRA PIN" name="kraPin" maxLength={11} placeholder="P051234567X" defaultValue={business?.kraPin ?? ""} />
      <Field label="Registration number" name="regNo" maxLength={60} defaultValue={business?.regNo ?? ""} />
      <Field label="Phone" name="phone" maxLength={60} defaultValue={business?.phone ?? ""} />
      <Field label="Email" name="email" type="email" maxLength={190} defaultValue={business?.email ?? ""} />
      <Field label="Address" name="address" maxLength={190} defaultValue={business?.address ?? ""} />
    </InlineForm>
  </Box>;
}

export function UsersPage() {
  const { can, loading } = useAccess();
  const allowed = can("users", "manage");
  const cache = useQueryClient();
  const team = useQuery({ queryKey: ["operations", "team"], enabled: allowed, queryFn: () => accessRead<Team>("/team") });
  const refresh = () => cache.invalidateQueries({ queryKey: ["operations"] });
  if (loading) return <Loading what="users" />;
  if (!allowed) return <Notice tone="bad">Your role cannot manage users. Ask the business owner.</Notice>;
  if (team.isLoading) return <Loading what="users" />;
  if (team.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(team.error)}</p>;
  const data = team.data!;
  return <ModuleTabs scope="users" tabs={[
    { label: "People", render: () => <People team={data} refresh={refresh} /> },
    { label: "Roles & rights", render: () => <Roles team={data} refresh={refresh} /> },
    ...(data.owner ? [{ label: "Business profile", render: () => <BusinessProfile refresh={refresh} /> }] : []),
  ]} />;
}
