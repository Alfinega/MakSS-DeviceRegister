import type { Metadata } from "next";
import Link from "next/link";
import { approveUse, cancelUse, declineUse } from "../../actions";
import { ActionForm, Field } from "@/components/form";
import { Badge, Facts, Page } from "@/components/ui";
import { can } from "@/lib/permissions";
import { listRequests } from "@/lib/services/storage";
import { me } from "@/lib/session";
import { showDate, showDateTime, showTime } from "@/lib/time";

export const metadata: Metadata = { title: "Use elsewhere" };
export default async function Requests() {
  const actor = await me();
  const list = await listRequests(actor);
  const decide = can(actor, "request.decide");
  return (
    <Page title="Use elsewhere" lead="Using devices outside the permitted places needs a member of staff to ask first, and the Digital Manager or the Principal to approve."
      actions={<><Link className="btn" href="/requests/new">Ask</Link>{can(actor, "export") && <a className="btn plain" href="/api/export/requests">Excel</a>}</>}>
      {!list.length && <p className="empty">No requests yet.</p>}
      {list.map((r) => (
        <section className="card" key={r.id}>
          <div className="hit-head"><h2>Request {r.number}: {r.place}</h2><Badge is={r.status} /></div>
          <Facts items={[["When", `${showDateTime(r.starts_at)} to ${showDate(r.starts_at) === showDate(r.ends_at) ? showTime(r.ends_at) : showDateTime(r.ends_at)}`], ["Purpose", r.purpose], ["Class or group", r.group_name], ["Staff staying with them", r.supervisor], ["Devices", r.tags.join(", ")], ["Asked by", r.requester], ["Decided by", r.decider && `${r.decider}, ${showDate(r.decided_at)}`], ["Reason", r.decision_reason]]} />
          {r.status === "pending" && decide && <div className="split"><ActionForm action={approveUse} submit="Approve" hidden={{ id: r.id }} /><ActionForm action={declineUse} submit="Decline" tone="danger" hidden={{ id: r.id }}><Field name="reason" label="Reason for declining" required /></ActionForm></div>}
          {["pending", "approved"].includes(r.status) && r.ends_at > new Date() && (r.requested_by === actor.id || (decide && r.status === "approved")) && <ActionForm action={cancelUse} submit="Cancel this request" tone="plain" hidden={{ id: r.id }} />}
        </section>
      ))}
    </Page>
  );
}
