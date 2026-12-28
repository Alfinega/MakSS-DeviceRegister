import type { Metadata } from "next";
import Link from "next/link";
import { Badge, deviceName, Page, Table, Tag } from "@/components/ui";
import { can } from "@/lib/permissions";
import { CONDITIONS } from "@/lib/schemas";
import { equipmentTypes, listDevices } from "@/lib/services/devices";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "School equipment" };
export default async function Equipment({ searchParams }: PageProps<"/equipment">) {
  const actor = await me("register.view");
  const s = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, String(v)])) as Record<string, string>;
  const [list, types] = await Promise.all([listDevices(actor, { kind: "equipment", q: s.q || undefined, type: s.type || undefined, condition: s.condition || undefined }), equipmentTypes()]);
  return (
    <Page title="School equipment" lead="Computers, projectors, cameras, printers and network equipment that belong to the school."
      actions={<>{can(actor, "equipment.edit") && <Link className="btn" href="/equipment/new">Add equipment</Link>}{can(actor, "export") && <a className="btn plain" href="/api/export/equipment">Excel</a>}</>}>
      <form className="filters">
        <label>Search<input name="q" defaultValue={s.q} placeholder="Tag, make, serial or place" /></label>
        <label>Type<select name="type" defaultValue={s.type ?? ""}><option value="">All</option>{types.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label>Condition<select name="condition" defaultValue={s.condition ?? ""}><option value="">All</option>{Object.entries(CONDITIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <button className="btn plain">Show</button>
      </form>
      <Table head={["Tag", "Type", "Make and model", "Place", "Responsible", "Condition"]} empty="No equipment matches. Clear a filter, or add equipment.">
        {list.map((d) => <tr key={d.id}><td><Tag href={`/devices/${d.id}`}>{d.tag}</Tag></td><td>{d.type_label}</td><td>{deviceName(d)}</td><td>{d.location}</td><td>{d.responsible}</td><td><Badge is={d.condition} /></td></tr>)}
      </Table>
      {list.length === 300 && <p className="small">Showing the first 300. Search to narrow the list.</p>}
    </Page>
  );
}
