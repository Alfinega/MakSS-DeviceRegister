import type { Metadata } from "next";
import Link from "next/link";
import { eraseLearner } from "../../actions";
import { ActionForm, Check } from "@/components/form";
import { Card, className, Page, Table } from "@/components/ui";
import { can } from "@/lib/permissions";
import { CLASSES } from "@/lib/schemas";
import { listLearners, readyToErase } from "@/lib/services/learners";
import { me } from "@/lib/session";
import { showDate } from "@/lib/time";

export const metadata: Metadata = { title: "Learners" };
export default async function Learners({ searchParams }: PageProps<"/learners">) {
  const actor = await me("register.view");
  const s = await searchParams;
  const q = typeof s.q === "string" ? s.q : "", c = typeof s.class === "string" ? s.class : "";
  const edit = can(actor, "learner.edit");
  const [list, erase] = await Promise.all([listLearners(actor, { q: q || undefined, class_level: c || undefined }), can(actor, "learner.erase") ? readyToErase(actor) : []]);
  return (
    <Page title="Learners" lead="Only what registration needs: name, class, and the parent's name and phone." actions={edit && <><Link className="btn" href="/learners/new">Add a learner</Link><Link className="btn plain" href="/learners/import">Import from Excel</Link></>}>
      <form className="filters"><label>Search<input name="q" defaultValue={q} placeholder="Name or admission number" /></label>
        <label>Class<select name="class" defaultValue={c}><option value="">All</option>{CLASSES.map((x) => <option key={x}>{x}</option>)}</select></label><button className="btn plain">Show</button></form>
      <Table head={["Admission no", "Name", "Class", "Day or boarding", "Devices", ""]} empty="No learner matches.">
        {list.map((l) => <tr key={l.id}><td>{l.admission_no}</td><td><Link href={`/learners/${l.id}`}>{l.full_name}</Link></td><td>{className(l)}</td><td>{l.residence === "day" ? "Day" : "Boarding"}</td><td>{l.devices}</td><td>{l.status === "left" && <span className="badge off">Left</span>}</td></tr>)}
      </Table>
      {erase.length > 0 && <Card title={`Ready to erase: ${erase.length}`}><p>These learners have left. Erasing removes their name, parent, phone and device details for good. The counts in reports stay.</p>
        {erase.slice(0, 20).map((l) => <details key={l.id} className="row"><summary>{l.full_name}, left {showDate(l.left_on)}</summary><ActionForm action={eraseLearner} submit="Erase for good" tone="danger" hidden={{ id: l.id }}><Check name="sure" label="I understand this can't be undone" /></ActionForm></details>)}</Card>}
    </Page>
  );
}
