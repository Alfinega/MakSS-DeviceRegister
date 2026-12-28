import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { askReview, closeIncident, decideReview, moveLevel, noteIncident } from "../../../actions";
import { ActionForm, Area, Field, Select } from "@/components/form";
import { Badge, Card, Facts, Level, options, Page, Tag } from "@/components/ui";
import { can } from "@/lib/permissions";
import { CONDITIONS } from "@/lib/schemas";
import { getIncident } from "@/lib/services/cases";
import { me } from "@/lib/session";
import { showDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Case" };
const KIND: Record<string, string> = { note: "Note", level_change: "Level changed", review_request: "Review asked for", review_decision: "Review decided", closed: "Closed", reopened: "Opened again" };
export default async function Case({ params }: PageProps<"/cases/[id]">) {
  const actor = await me();
  const { id } = await params;
  const i = /^[0-9a-f-]{36}$/.test(id) ? await getIncident(actor, id) : undefined;
  if (!i) notFound();
  const open = i.status === "open", serious = (i.level ?? 0) >= 3, about = i.device_kind === "equipment" ? "equipment" : "learner";
  const waiting = i.notes.filter((n) => n.kind.startsWith("review")).at(-1)?.kind === "review_request";
  const mayClose = can(actor, serious ? "incident.closeSerious" : "incident.close");
  return (
    <Page title={`Case ${i.number}: ${i.type_label}`} lead={<><Badge is={i.status} /> <Level n={i.level} /></>} actions={open && i.tag && about === "learner" && <Link className="btn plain" href={`/held/new?tag=${i.tag}&case=${id}`}>Record that you took it</Link>}>
      <div className="split wide-left">
        <div>
          <Card title="What happened"><p className="told">{i.description}</p>
            <Facts items={[["When", showDateTime(i.occurred_at)], ["Where", i.place], ["Device", i.tag && <><Tag href={`/devices/${i.device_id}`}>{i.tag}</Tag> {i.device_label}</>], ["Learner", i.learner_name && `${i.learner_name}, ${i.class_level}`], ["Reported by", i.reporter], ["Outcome", i.outcome], ["Closed", i.closed_at && `${showDateTime(i.closed_at)}, ${i.closer}`]]} /></Card>
          <Card title="Notes">{i.notes.length ? <ol className="history">{i.notes.map((n, k) => <li key={k}><time>{showDateTime(n.at)}</time><span><b>{KIND[n.kind]}{n.new_level && `, ${n.old_level ? `level ${n.old_level}` : "no level"} to level ${n.new_level}`}</b>: {n.body}{n.who && ` (${n.who})`}</span></li>)}</ol> : <p className="empty">No notes yet.</p>}
            {open && <ActionForm action={noteIncident} submit="Add note" tone="plain" hidden={{ id }}><Area name="body" label="New note" required /></ActionForm>}</Card>
        </div>
        <div>
          {open && about === "learner" && can(actor, "incident.level") && <Card title="Change the level"><ActionForm action={moveLevel} submit="Change level" tone="plain" hidden={{ id }}><Select name="level" label="Level" required options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `Level ${n}` }))} /><Field name="reason" label="Reason" required /></ActionForm></Card>}
          {open && mayClose && <Card title="Close the case"><ActionForm action={closeIncident} submit="Close case" hidden={{ id }}><Area name="outcome" label="Outcome" required help="What was decided, and who was told." />{about === "equipment" && <Select name="condition" label="Condition now" options={options(CONDITIONS)} />}</ActionForm></Card>}
          {open && serious && !mayClose && <Card><p>Only the Principal can close a level 3 or 4 case.</p></Card>}
          {about === "learner" && can(actor, "incident.viewAll") && !waiting && <details className="card"><summary>The learner or parent asks for a review</summary><ActionForm action={askReview} submit="Record the request" tone="plain" hidden={{ id }}><Area name="body" label="What they say" required /></ActionForm></details>}
          {waiting && (can(actor, "review.decide") ? <Card title="Decide the review"><ActionForm action={decideReview} submit="Record decision" hidden={{ id }}><Area name="body" label="Decision and reasons" required /></ActionForm></Card> : <Card><p>A review is waiting for the Director of Studies or the Principal.</p></Card>)}
        </div>
      </div>
    </Page>
  );
}
