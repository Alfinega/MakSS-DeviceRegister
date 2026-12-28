import type { Metadata } from "next";
import Link from "next/link";
import { Page, Table } from "@/components/ui";
import { ROLES, type Role } from "@/lib/permissions";
import { auditTrail } from "@/lib/services/reports";
import { me } from "@/lib/session";
import { showDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Activity log" };
const KINDS = { device: "Devices", learner: "Learners", incident: "Cases", held_item: "Held items", use_request: "Requests", setting: "Decisions", staff: "Staff", export: "Downloads" };
export default async function Audit({ searchParams }: PageProps<"/audit">) {
  const actor = await me("audit.view");
  const s = await searchParams;
  const entity = typeof s.entity === "string" && s.entity in KINDS ? s.entity : undefined;
  const list = await auditTrail(actor, { entity, before: Number(s.before) || undefined });
  return (
    <Page title="Activity log" lead="Who did what, and when. It can't be edited, and it never holds a learner's details.">
      <form className="filters"><label>About<select name="entity" defaultValue={entity ?? ""}><option value="">Everything</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label><button className="btn plain">Show</button></form>
      <Table head={["When", "Who", "What", "Detail"]} empty="Nothing here yet.">
        {list.map((a) => <tr key={a.id}><td className="when">{showDateTime(a.at)}</td><td>{a.who ?? "System"}{a.actor_role && <small> ({ROLES[a.actor_role as Role]})</small>}</td><td>{a.action.replace(/[._]/g, " ")}</td><td>{[a.detail, a.fields?.join(", ").replaceAll("_", " ")].filter(Boolean).join(": ")}</td></tr>)}
      </Table>
      {list.length === 100 && <p><Link className="btn plain" href={`/audit?${entity ? `entity=${entity}&` : ""}before=${list.at(-1)!.id}`}>Older</Link></p>}
    </Page>
  );
}
