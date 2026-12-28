import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { approveDevice, confirmDevice, deviceException, deviceStatus, editDevice, editEquipment, rejectDevice } from "../../../actions";
import { ActionForm, Check, Field, Select } from "@/components/form";
import { Badge, Card, className, deviceName, Facts, options, Page, Tag } from "@/components/ui";
import { pool } from "@/lib/db";
import { can } from "@/lib/permissions";
import { CONDITIONS, OWNERS } from "@/lib/schemas";
import { currentTerm, termName } from "@/lib/services/core";
import { approvalBlockers, deviceHistory, getDevice } from "@/lib/services/devices";
import { getLearner } from "@/lib/services/learners";
import { me } from "@/lib/session";
import { showDate, showDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Device" };
const SAID: Record<string, string> = {
  "device.applied": "Application entered", "device.approved": "Approved", "device.rejected": "Rejected", "device.edited": "Details changed", "device.suspended": "Suspended", "device.restored": "Restored",
  "device.removed": "Removed from the register", "device.confirmed": "Re-confirmed", "device.exception_set": "Principal's exception recorded", "device.exception_ended": "Principal's exception ended", "device.held": "Taken by the school", "device.returned": "Returned",
  "device.incident": "Case reported", "equipment.added": "Added", "equipment.edited": "Details changed",
  "storage.hand_in": "Handed in to storage", "storage.permitted_place": "Given out for use", "storage.approved_use": "Given out for an approved request", "storage.going_home": "Sent home",
};
export default async function DevicePage({ params }: PageProps<"/devices/[id]">) {
  const actor = await me();
  const { id } = await params;
  const d = /^[0-9a-f-]{36}$/.test(id) ? await getDevice(actor, id) : undefined;
  if (!d) notFound();
  const decide = can(actor, "device.decide"), edit = can(actor, "device.edit"), live = d.status === "approved" || d.status === "suspended";
  const [history, term, blockers, learner] = await Promise.all([deviceHistory(actor, id), currentTerm(pool), d.status === "pending" ? approvalBlockers(pool, d, actor) : [], d.learner_id && can(actor, "contact.view") ? getLearner(actor, d.learner_id) : undefined]);
  const confirmed = term && d.confirmed_term_id === term.id;
  const serials: [string, React.ReactNode][] = [["Serial number", d.serial], ["Identifying mark", d.identifying_mark], ["Wi-Fi network address", d.mac_address]];
  return (
    <Page title={<><Tag>{d.tag}</Tag> {deviceName(d)}</>} lead={<><Badge is={d.status} /> {d.kind === "learner" && live && <Badge is={d.custody} />} {d.kind === "equipment" && <Badge is={d.condition} />}</>}
      actions={<>{d.tag && <Link className="btn plain" href={`/devices/${id}/slip`}>Label and slip</Link>}{d.tag && <Link className="btn plain" href={`/cases/new?tag=${d.tag}`}>Report a problem</Link>}</>}>
      {d.status_reason && <p className="note warn">{d.status_reason}</p>}
      <div className="split wide-left">
        <Card title="Details">
          {d.kind === "learner" ? (
            <Facts items={[["Type", d.type_label], ["Learner", can(actor, "register.view") && d.learner_id ? <Link href={`/learners/${d.learner_id}`}>{d.learner_name}</Link> : d.learner_name], ["Class", className(d)], ["Parent", learner?.guardian_name], ["Parent's phone", learner?.guardian_phone], ["Owned by", OWNERS[d.owner]], ...serials,
              ["SIM card", d.takes_sim ? (d.sim_removed ? "Can take one, checked empty" : "Can take one, not checked") : "Can't take one"], ["Agreement signed", d.student_signed_on && d.parent_signed_on ? `Learner ${showDate(d.student_signed_on)}, parent ${showDate(d.parent_signed_on)}` : "Not complete"],
              ["Registered on", d.status !== "pending" && showDate(d.decided_at)], ["This term", live && term ? (confirmed ? `Confirmed for ${termName(term)}` : `Not confirmed for ${termName(term)}`) : null], ["Storage slot", d.storage_slot], ["Principal's exception", d.exception_text]]} />
          ) : <Facts items={[["Type", d.type_label], ["Place", d.location], ["Responsible", d.responsible], ["Serial number", d.serial], ["Condition", CONDITIONS[d.condition]], ["Added on", showDate(d.applied_at)]]} />}
        </Card>
        <div>
          {d.status === "pending" && decide && (
            <Card title="Decide">
              {blockers.length ? <><p>It can&apos;t be approved yet:</p><ul className="blockers">{blockers.map((b) => <li key={b}>{b}</li>)}</ul></> : <ActionForm action={approveDevice} submit="Approve and give a tag" hidden={{ id }} />}
              <ActionForm action={rejectDevice} submit="Reject" tone="danger" hidden={{ id }}><Field name="reason" label="Reason for rejecting" required /></ActionForm>
            </Card>
          )}
          {d.status === "pending" && !decide && <Card><p>This application is waiting for the Digital Manager.</p></Card>}
          {d.kind === "learner" && d.status === "approved" && decide && term && !confirmed && <Card title="Start of term"><p>Check the device, the learner and the SIM slot, then confirm.</p><ActionForm action={confirmDevice} submit={`Confirm for ${termName(term)}`} hidden={{ id }} /></Card>}
          {d.kind === "learner" && d.status === "approved" && can(actor, "device.exception") && (
            <Card title="Exception"><ActionForm action={deviceException} submit="Save exception" tone="plain" hidden={{ id }}><Field name="exception_text" label="What is allowed" value={d.exception_text} help="For example: the watch stays with the learner. Don't write a medical reason here. Empty the box to end it." /></ActionForm></Card>
          )}
          {live && decide && (
            <Card title="Change status"><ActionForm action={deviceStatus} submit="Change" tone="plain" hidden={{ id }}>
              <Select name="to" label="What should happen" required options={d.status === "approved" ? [...(d.kind === "learner" ? [{ value: "suspended", label: "Suspend: it may only go home" }] : []), { value: "removed", label: "Remove from the register" }] : [{ value: "approved", label: "Restore" }, { value: "removed", label: "Remove from the register" }]} />
              <Field name="reason" label="Reason" required /></ActionForm></Card>
          )}
        </div>
      </div>
      {edit && d.kind === "learner" && (live || d.status === "pending") && (
        <details className="card"><summary>Correct the details</summary>
          <ActionForm action={editDevice} submit="Save" className="two" hidden={{ id }}>
            <Field name="make" label="Make" required value={d.make} /><Field name="model" label="Model" required value={d.model} /><Field name="serial" label="Serial number" value={d.serial} /><Field name="identifying_mark" label="Identifying mark" value={d.identifying_mark} />
            <Field name="mac_address" label="Wi-Fi network address" value={d.mac_address} /><Field name="storage_slot" label="Storage slot" value={d.storage_slot} />
            <Field name="student_signed_on" type="date" label="Learner signed on" value={d.student_signed_on} /><Field name="parent_signed_on" type="date" label="Parent signed on" value={d.parent_signed_on} />
            <Check name="takes_sim" label="It can take a SIM card" value={d.takes_sim} /><Check name="sim_removed" label="Checked: no SIM card in it" value={d.sim_removed} />
          </ActionForm>
          <p className="small">A device given to another learner, or replaced, is registered again. <Link href={`/devices/new?replaces=${id}`}>Start a replacement</Link></p>
        </details>
      )}
      {can(actor, "equipment.edit") && d.kind === "equipment" && live && (
        <details className="card" open><summary>Update this equipment</summary>
          <ActionForm action={editEquipment} submit="Save" className="two" hidden={{ id }}>
            <Field name="location" label="Place" required value={d.location} /><Select name="condition" label="Condition" required empty={null} value={d.condition} options={options(CONDITIONS)} />
            <Field name="responsible" label="Person responsible" value={d.responsible} /><Field name="serial" label="Serial number" value={d.serial} /><Field name="make" label="Make" required value={d.make} /><Field name="model" label="Model" required value={d.model} />
          </ActionForm>
        </details>
      )}
      {history.length > 0 && <Card title="History"><ol className="history">{history.map((h, i) => <li key={i}><time>{showDateTime(h.at)}</time><span><b>{SAID[h.what] ?? h.what}</b>{h.note && ` (${h.note})`}{h.who && `, ${h.who}`}</span></li>)}</ol></Card>}
    </Page>
  );
}
