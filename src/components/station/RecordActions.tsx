import { Field, Form } from "./StationControls";
import { write } from "./operations";

type RecordKind = "station" | "manager" | "staff" | "pump" | "nozzle" | "stock" | "client" | "shift" | "transaction" | "invoice" | "payment";
type Props = { path: string; kind: RecordKind; id: string; refresh: () => Promise<unknown> };

export function RecordActions({ path, kind, id, refresh, fields, labels, title, onRemove }: Props & {
  fields?: Record<string, string | null | undefined>; labels?: Record<string, string>; title: string; onRemove?: () => void;
}) {
  const canVoid = ["shift", "transaction", "invoice", "payment"].includes(kind);
  const action = canVoid ? "void" : "remove";
  const label = canVoid ? "Void" : "Delete";
  const endpoint = `${path}/maintain/${kind}/${id}`;
  return <div className="inline-flex flex-wrap gap-1">
    {fields && <Form rowAction="edit" trigger="Edit" label="Save changes" variant="brand" success="Changes saved."
      onSave={async values => { await write(endpoint + "/edit", values); await refresh(); }}>
      <p className="sm:col-span-2 text-sm text-muted-foreground">{title}</p>
      {Object.entries(fields).map(([name, value]) => <Field key={name} name={name} defaultValue={value ?? ""}
        label={labels?.[name] ?? name[0].toUpperCase() + name.slice(1)} required={["name", "fuelType", "unit"].includes(name)} maxLength={190} />)}
    </Form>}
    <Form rowAction="delete" trigger={label} label={`${label} record`} variant="outline" success={canVoid ? "Entry voided." : "Record removed."}
      onSave={async values => { await write(endpoint + "/" + action, values); onRemove?.(); await refresh(); }}>
      <p className="sm:col-span-2 text-sm">{title}. {canVoid ? "This reverses the entry and retains an audit trail." : "This removes the record from active lists and preserves its history."}</p>
      <Field label="Reason" name="reason" required maxLength={190} />
    </Form>
  </div>;
}
