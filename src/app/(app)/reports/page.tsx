import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/nav";
import { Card, Facts, Level, Page, Table } from "@/components/ui";
import { can } from "@/lib/permissions";
import { termName } from "@/lib/services/core";
import { listTerms } from "@/lib/services/admin";
import { EXPORTS, termReport } from "@/lib/services/reports";
import { me } from "@/lib/session";
import { showDate } from "@/lib/time";

export const metadata: Metadata = { title: "Reports" };
export default async function Reports({ searchParams }: PageProps<"/reports">) {
  const actor = await me("report.view");
  const [terms, s] = [await listTerms(), await searchParams];
  const term = terms.find((t) => t.id === s.term) ?? terms.find((t) => t.is_current);
  if (!term) return <Page title="Reports"><p className="empty">Set the current term under School decisions first.</p></Page>;
  const r = await termReport(actor, term);
  const sum = (k: "approved" | "confirmed") => r.byClass.reduce((n, x) => n + x[k], 0);
  return (
    <Page title={`Report for ${termName(term)}`} lead={`${showDate(term.starts_on)} to ${showDate(term.ends_on)}. Counts only, with no names.`} actions={<><PrintButton /><Link className="btn plain no-print" href="/reports/register" prefetch={false}>Printed register</Link></>}>
      {terms.length > 1 && <form className="filters no-print"><label>Term<select name="term" defaultValue={term.id}>{terms.map((t) => <option key={t.id} value={t.id}>{termName(t)}</option>)}</select></label><button className="btn plain">Show</button></form>}
      <Card title="Registered learner devices">
        <Table head={["Class", "Device", "Registered", "Confirmed this term", "Still to confirm"]} empty="No learner device is registered yet.">
          {r.byClass.length ? [...r.byClass.map((x) => <tr key={x.class_level + x.type}><td>{x.class_level}</td><td>{x.type}</td><td className="num">{x.approved}</td><td className="num">{x.confirmed}</td><td className="num">{x.approved - x.confirmed}</td></tr>), <tr key="all" className="total"><td>All classes</td><td></td><td className="num">{sum("approved")}</td><td className="num">{sum("confirmed")}</td><td className="num">{sum("approved") - sum("confirmed")}</td></tr>] : []}
        </Table>
      </Card>
      <Card title="Cases this term"><Table head={["What happened", "Level", "Cases", "Still open"]} empty="No cases this term.">
        {r.incidents.map((x) => <tr key={x.label + x.level}><td>{x.label}</td><td><Level n={x.level} /></td><td className="num">{x.total}</td><td className="num">{x.open}</td></tr>)}</Table></Card>
      <div className="split">
        <Card title="Held items"><Facts items={[["Taken this term", r.held.taken], ["Returned", r.held.returned], ["Still held", r.held.waiting], ["Oldest still held", r.held.oldest ? `since ${showDate(r.held.oldest)}` : "none"]]} /></Card>
        <Card title="Storage and approvals"><Facts items={[["Hand-ins", r.moves.ins], ["Given out", r.moves.outs], ["Days the desk ran", r.moves.days], ["Requests to use elsewhere", `${r.requests.total}: ${r.requests.approved} approved, ${r.requests.declined} declined`]]} /></Card>
      </div>
      <Card title="School equipment now"><Table head={["Type", "Total", "Working", "Faulty", "Being repaired", "Can't be used"]} empty="No school equipment is recorded yet.">
        {r.equipment.map((e) => <tr key={e.type}><td>{e.type}</td><td className="num">{e.total}</td><td className="num">{e.working}</td><td className="num">{e.faulty}</td><td className="num">{e.repair}</td><td className="num">{e.unusable}</td></tr>)}</Table></Card>
      {can(actor, "export") && <Card title="Excel workbooks" className="no-print"><p>These hold names and phone numbers. Each download is recorded in the activity log.</p><p className="actions">{Object.entries(EXPORTS).map(([k, v]) => <a key={k} className="btn plain" href={`/api/export/${k}`}>{v}</a>)}</p></Card>}
    </Page>
  );
}
