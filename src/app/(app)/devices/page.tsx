import type { Metadata } from "next";
import Link from "next/link";
import { Badge, className, deviceName, Page, Table, Tag } from "@/components/ui";
import { can } from "@/lib/permissions";
import { CLASSES } from "@/lib/schemas";
import { learnerTypes, listDevices } from "@/lib/services/devices";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "Learner devices" };
export default async function Devices({ searchParams }: PageProps<"/devices">) {
  const actor = await me("register.view");
  const s = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, String(v)])) as Record<string, string>;
  const [list, types] = await Promise.all([
    listDevices(actor, { kind: "learner", q: s.q || undefined, type: s.type || undefined, status: s.status || undefined, class_level: s.class || undefined, custody: s.custody || undefined, unconfirmed: s.unconfirmed === "1" }), learnerTypes()]);
  return (
    <Page title="Learner devices" lead={s.unconfirmed ? "Approved devices that haven't been re-confirmed this term." : "Every tablet, laptop and smartwatch that learners bring or are lent."}
      actions={<><Link className="btn" href="/devices/new">New application</Link>{can(actor, "export") && <a className="btn plain" href="/api/export/register">Excel</a>}</>}>
      <form className="filters">
        <label>Search<input name="q" defaultValue={s.q} placeholder="Tag, name, make or serial" /></label>
        <label>Type<select name="type" defaultValue={s.type ?? ""}><option value="">All</option>{types.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label>Class<select name="class" defaultValue={s.class ?? ""}><option value="">All</option>{CLASSES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Status<select name="status" defaultValue={s.status ?? ""}><option value="">Current</option><option value="pending">Waiting</option><option value="approved">Approved</option><option value="suspended">Suspended</option><option value="rejected">Rejected</option><option value="removed">Removed</option></select></label>
        <button className="btn plain">Show</button>
      </form>
      <Table head={["Tag", "Learner", "Class", "Device", "Status", "Where it is"]} empty="No device matches. Clear a filter, or enter a new application.">
        {list.map((d) => <tr key={d.id}><td><Tag href={`/devices/${d.id}`}>{d.tag}</Tag></td><td>{d.learner_name}</td><td>{className(d)}</td><td>{d.type_label}, {deviceName(d)}</td><td><Badge is={d.status} /></td><td>{["approved", "suspended"].includes(d.status) && <Badge is={d.custody} />}</td></tr>)}
      </Table>
      {list.length === 300 && <p className="small">Showing the first 300. Search to narrow the list.</p>}
    </Page>
  );
}
