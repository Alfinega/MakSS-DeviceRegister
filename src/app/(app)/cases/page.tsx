import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Level, Page, Table, Tag } from "@/components/ui";
import { can } from "@/lib/permissions";
import { listIncidents } from "@/lib/services/cases";
import { me } from "@/lib/session";
import { showDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Cases" };
export default async function Cases({ searchParams }: PageProps<"/cases">) {
  const actor = await me();
  const s = String((await searchParams).status ?? "");
  const list = await listIncidents(actor, ["open", "closed"].includes(s) ? s : undefined);
  return (
    <Page title="Cases" lead={can(actor, "incident.viewAll") ? "Broken rules, losses, damage and faults." : "The cases you reported."}
      actions={<><Link className="btn" href="/cases/new">Report a problem</Link>{can(actor, "export") && <a className="btn plain" href="/api/export/incidents">Excel</a>}</>}>
      <nav className="tabs" aria-label="Status">{[["", "All"], ["open", "Open"], ["closed", "Closed"]].map(([v, l]) => <Link key={v} href={v ? `/cases?status=${v}` : "/cases"} aria-current={s === v ? "page" : undefined}>{l}</Link>)}</nav>
      <Table head={["Case", "What happened", "Level", "Device", "Learner", "When", "Status"]} empty="No cases here.">
        {list.map((i) => <tr key={i.id}><td><Link href={`/cases/${i.id}`}>Case {i.number}</Link></td><td>{i.type_label}</td><td><Level n={i.level} /></td><td>{i.tag && <Tag>{i.tag}</Tag>}</td><td>{i.learner_name}</td><td className="when">{showDateTime(i.occurred_at)}</td><td><Badge is={i.status} /></td></tr>)}
      </Table>
    </Page>
  );
}
