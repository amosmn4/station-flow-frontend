import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Field, Form, errorMessage } from "@/components/station/StationControls";
import { dateTime } from "@/components/station/operations";
import { Box, Choices, Figures, Loading, Pill, SumTable } from "@/components/fuel/FuelUi";
import { accessRead, accessWrite } from "./access";

type Owner = { id: string; name: string; email: string; status: string; lastLogin: string | null };
type Business = {
  id: string; name: string; kraPin: string | null; regNo: string | null; phone: string | null; email: string | null; address: string | null;
  status: string; createdAt: string; owners: Owner[]; stations: number; people: number;
};

const notice = (message: string, status: string) => status === "sent" ? toast.success(`${message} Sign-in instructions sent.`)
  : toast.warning(`${message} ${status === "unconfigured" ? "Email is not configured, so share the sign-in details yourself." : "The email could not be sent."}`);

function check(fields: Record<string, string>, key = "ownerPassword") {
  if (fields[key] !== fields.confirmPassword) throw new Error("Passwords do not match.");
}

function BusinessFields({ business }: { business?: Business }) {
  return <>
    <Field label="Business name" name="name" required maxLength={120} defaultValue={business?.name} />
    <Field label="KRA PIN" name="kraPin" maxLength={11} placeholder="P051234567X" defaultValue={business?.kraPin ?? ""} />
    <Field label="Registration number" name="regNo" maxLength={60} defaultValue={business?.regNo ?? ""} />
    <Field label="Business phone" name="phone" maxLength={60} defaultValue={business?.phone ?? ""} />
    <Field label="Business email" name="email" type="email" maxLength={190} defaultValue={business?.email ?? ""} />
    <Field label="Address" name="address" maxLength={190} defaultValue={business?.address ?? ""} />
  </>;
}

function OwnerFields({ password = "ownerPassword" }: { password?: string }) {
  return <>
    {password === "ownerPassword" && <>
      <p className="text-sm font-semibold sm:col-span-2">Business owner (signs in and sets up stations, roles and users)</p>
      <Field label="Owner full name" name="ownerName" required maxLength={120} />
      <Field label="Owner email" name="ownerEmail" type="email" required maxLength={190} />
    </>}
    <Field label="Password (at least 10 characters, letters and numbers)" name={password} type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
    <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
  </>;
}

export function SystemPage() {
  const cache = useQueryClient();
  const list = useQuery({ queryKey: ["operations", "system", "businesses"], queryFn: () => accessRead<Business[]>("/system/businesses") });
  const refresh = () => cache.invalidateQueries({ queryKey: ["operations", "system"] });
  if (list.isLoading) return <Loading what="businesses" />;
  if (list.error) return <p role="alert" className="text-sm text-destructive">{errorMessage(list.error)}</p>;
  const rows = list.data ?? [];
  const owners = rows.flatMap(row => row.owners.map(owner => ({ ...owner, business: row.name })));
  return <div className="space-y-5">
    <Figures items={[
      { label: "Businesses", value: rows.length, note: `${rows.filter(row => row.status !== "Active").length} suspended` },
      { label: "Owners", value: owners.length },
      { label: "Stations", value: rows.reduce((total, row) => total + row.stations, 0) },
      { label: "People signing in", value: rows.reduce((total, row) => total + row.people, 0) },
    ]} />
    <Box title="Businesses" icon="domain" flush note="Create a business with its owner. The owner then registers stations and adds their people."
      actions={<Form label="Create business" success="" onSave={async fields => {
        check(fields);
        const result = await accessWrite<{ emailStatus: string }>("/system/businesses", fields);
        notice(`${fields.name} created.`, result.emailStatus);
        await refresh();
      }}><BusinessFields /><OwnerFields /></Form>}>
      <SumTable rows={rows} rowKey={row => row.id} empty="No businesses yet. Create the first one." exportName="businesses" exportTitle="Businesses on Station Flow" columns={[
        { label: "Business", value: row => row.name, show: row => <div><b className="font-medium">{row.name}</b><span className="block text-xs text-muted-foreground">{[row.kraPin, row.phone, row.email].filter(Boolean).join(" · ")}</span></div> },
        { label: "Owners", value: row => row.owners.map(owner => owner.email).join(", "), show: row => <div>{row.owners.map(owner => <span key={owner.id} className="block">{owner.name}
          <span className="text-xs text-muted-foreground"> {owner.email}{owner.status !== "Active" ? ` (${owner.status.toLowerCase()})` : ""}</span></span>)}</div> },
        { label: "Stations", numeric: true, value: row => row.stations },
        { label: "People", numeric: true, value: row => row.people },
        { label: "Created", value: row => dateTime(row.createdAt) },
        { label: "Status", value: row => row.status, show: row => <Pill tone={row.status === "Active" ? "ok" : "bad"}>{row.status}</Pill> },
        { label: "", value: () => "", show: row => <div className="flex justify-end gap-1">
          <Form label="Save" trigger="Edit" variant="outline" reset={false} success="Business saved." onSave={async fields => {
            await accessWrite(`/system/businesses/${row.id}`, fields);
            await refresh();
          }}><BusinessFields business={row} />
            <Choices label="Status" name="status" defaultValue={row.status} options={[{ id: "Active", name: "Active" }, { id: "Suspended", name: "Suspended (nobody in it can sign in)" }]} />
          </Form>
          <Form label="Add owner" trigger="Add owner" variant="outline" success="" onSave={async fields => {
            check(fields);
            const result = await accessWrite<{ emailStatus: string }>(`/system/businesses/${row.id}/owners`, fields);
            notice(`${fields.ownerName} added as an owner of ${row.name}.`, result.emailStatus);
            await refresh();
          }}><p className="text-sm sm:col-span-2">{row.name}</p><OwnerFields /></Form>
        </div> },
      ]} />
    </Box>
    <Box title="Owners" icon="badge" flush>
      <SumTable rows={owners} rowKey={row => row.id} empty="No owners yet." columns={[
        { label: "Owner", value: row => row.name, show: row => <div><b className="font-medium">{row.name}</b><span className="block text-xs text-muted-foreground">{row.email}</span></div> },
        { label: "Business", value: row => row.business },
        { label: "Status", value: row => row.status, show: row => <Pill tone={row.status === "Active" ? "ok" : "bad"}>{row.status === "Inactive" ? "Switched off" : row.status}</Pill> },
        { label: "Last sign in", value: row => row.lastLogin ? dateTime(row.lastLogin) : "Never" },
        { label: "", value: () => "", show: row => <div className="flex justify-end gap-1">
          <Form label="Save new password" trigger="Password" variant="outline" success="" onSave={async fields => {
            check(fields, "password");
            const result = await accessWrite<{ emailStatus: string }>(`/system/owners/${row.id}/password`, { password: fields.password });
            notice("Password reset. Their old sessions have ended.", result.emailStatus);
            await refresh();
          }}><p className="text-sm sm:col-span-2">{row.name} · {row.email}</p><OwnerFields password="password" /></Form>
          <Form label="Save" trigger={row.status === "Inactive" ? "Switch on" : "Switch off"} variant="outline" success="Owner updated." onSave={async () => {
            await accessWrite(`/system/owners/${row.id}`, { name: row.name, status: row.status === "Inactive" ? "Active" : "Inactive" });
            await refresh();
          }}><p className="text-sm sm:col-span-2">{row.status === "Inactive" ? `${row.name} will be able to sign in again.` : `${row.name} will be signed out and unable to sign in. A business keeps at least one active owner.`}</p></Form>
        </div> },
      ]} />
    </Box>
  </div>;
}
