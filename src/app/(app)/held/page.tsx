import type { Metadata } from "next";
import Link from "next/link";
import { releaseItem, returnItem } from "../../actions";
import { ActionForm, Field, Select } from "@/components/form";
import { Card, Facts, Level, Page, Table, Tag } from "@/components/ui";
import { pool } from "@/lib/db";
import { can } from "@/lib/permissions";
import { ITEM_KINDS } from "@/lib/schemas";
import { listHeld, parentOnly } from "@/lib/services/cases";
import { getSettings } from "@/lib/settings";
import { me } from "@/lib/session";
import { showDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Held items" };
export default async function HeldItems() {
  const actor = await me();
  const [now, back, s] = await Promise.all([listHeld(actor), listHeld(actor, true), getSettings(pool)]);
  const mayRelease = actor.role === "principal" || (actor.role === "manager" && s.serious_release === "manager");
  return (
    <Page title="Held items" lead={can(actor, "held.view") ? "Everything the school has taken, and how it went back." : "The items you took."}
      actions={<><Link className="btn" href="/held/new">Record an item</Link>{can(actor, "export") && <a className="btn plain" href="/api/export/held">Excel</a>}</>}>
      {!now.length && <p className="empty">The school isn&apos;t holding anything.</p>}
      {now.map((h) => {
        const parent = parentOnly(h, s.minor_return), wait = h.level >= 3 && !h.released_at;
        return (
          <section className="card" key={h.id}>
            <div className="hit-head"><h2>{ITEM_KINDS[h.item_kind as keyof typeof ITEM_KINDS]}: {h.description}</h2><Level n={h.level} />{h.tag && <Tag href={`/devices/${h.device_id}`}>{h.tag}</Tag>}</div>
            <Facts items={[["Learner", `${h.learner_name}, ${h.class_level}`], ["Taken", `${showDateTime(h.held_at)}, by ${h.holder ?? "staff"}`], ["Why", h.reason], ["Kept at", h.kept_at], ["Case", h.case_number && <Link href={`/cases/${h.incident_id}`}>Case {h.case_number}</Link>], ["Goes back to", parent ? "A parent only" : "The learner or a parent"], ["Return allowed", h.released_at && `${showDateTime(h.released_at)}, by ${h.releaser}`]]} />
            {wait ? (mayRelease ? <ActionForm action={releaseItem} submit="Allow a parent to collect it" hidden={{ id: h.id }} /> : <p className="note warn">Waiting for {s.serious_release === "manager" ? "the Principal or the Digital Manager" : "the Principal"} to allow the return.</p>)
              : can(actor, "held.return") && <details className="row"><summary>Give it back</summary><ActionForm action={returnItem} submit="Record the return" hidden={{ id: h.id }}><Field name="returned_to" label="Collected by" required help="Their full name." /><Select name="returned_relation" label="They are" required empty={parent ? null : "Choose"} options={[{ value: "parent", label: "A parent or guardian" }, ...(parent ? [] : [{ value: "learner", label: "The learner" }])]} /></ActionForm></details>}
          </section>
        );
      })}
      <Card title="Returned"><Table head={["What", "Learner", "Level", "Returned", "Collected by"]} empty="Nothing has been returned yet.">
        {back.slice(0, 50).map((h) => <tr key={h.id}><td>{ITEM_KINDS[h.item_kind as keyof typeof ITEM_KINDS]}</td><td>{h.learner_name}</td><td><Level n={h.level} /></td><td className="when">{showDateTime(h.returned_at)}</td><td>{h.returned_to} ({h.returned_relation})</td></tr>)}
      </Table></Card>
    </Page>
  );
}
