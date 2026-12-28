import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { editLearner, learnerLeft } from "../../../actions";
import { ActionForm } from "@/components/form";
import { LearnerFields } from "@/components/learner-fields";
import { Badge, Card, className, deviceName, Facts, Page, Table, Tag } from "@/components/ui";
import { rows, pool } from "@/lib/db";
import { can } from "@/lib/permissions";
import { DEVICE_SQL, type DeviceRow } from "@/lib/services/core";
import { getLearner } from "@/lib/services/learners";
import { me } from "@/lib/session";
import { showDate } from "@/lib/time";

export const metadata: Metadata = { title: "Learner" };
export default async function LearnerPage({ params }: PageProps<"/learners/[id]">) {
  const actor = await me("register.view");
  const { id } = await params;
  const l = /^[0-9a-f-]{36}$/.test(id) ? await getLearner(actor, id) : undefined;
  if (!l) notFound();
  const list = await rows<DeviceRow>(pool, `${DEVICE_SQL} where d.learner_id=$1 order by d.applied_at desc`, [id]);
  const active = l.status === "active";
  return (
    <Page title={l.full_name} lead={active ? `${className(l)}, ${l.residence === "day" ? "day scholar" : "boarder"}` : l.status === "left" ? `Left on ${showDate(l.left_on)}` : "Details erased"}
      actions={active && <Link className="btn" href={`/devices/new?learner=${encodeURIComponent(l.admission_no ?? "")}`}>New application</Link>}>
      <Card title="Contact"><Facts items={[["Admission number", l.admission_no], ["Parent", l.guardian_name], ["Parent's phone", l.guardian_phone]]} /></Card>
      <Card title="Devices"><Table head={["Tag", "Device", "Status", "Where it is"]} empty="No device yet.">
        {list.map((d) => <tr key={d.id}><td><Tag href={`/devices/${d.id}`}>{d.tag}</Tag></td><td>{d.type_label}, {deviceName(d)}</td><td><Badge is={d.status} /></td><td>{["approved", "suspended"].includes(d.status) && <Badge is={d.custody} />}</td></tr>)}
      </Table></Card>
      {active && can(actor, "learner.edit") && <>
        <details className="card"><summary>Correct the details</summary><ActionForm action={editLearner} submit="Save" className="two" hidden={{ id }}><LearnerFields l={l} /></ActionForm></details>
        <details className="card"><summary>The learner has left the school</summary><p>Every device comes off the register. You can erase the personal details afterwards.</p><ActionForm action={learnerLeft} submit="Record that they left" tone="danger" hidden={{ id }} /></details></>}
    </Page>
  );
}
