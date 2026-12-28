import Link from "next/link";
import { Badge, Card, className, deviceName, Facts, Page, Table, Tag } from "@/components/ui";
import { can } from "@/lib/permissions";
import { termName } from "@/lib/services/core";
import { lookup } from "@/lib/services/devices";
import { dashboard } from "@/lib/services/reports";
import { me } from "@/lib/session";
import { showDate, showDateTime } from "@/lib/time";

export default async function Today({ searchParams }: PageProps<"/">) {
  const actor = await me();
  const q = String((await searchParams).q ?? "");
  const [d, found] = await Promise.all([dashboard(actor), q ? lookup(actor, q) : undefined]);
  const all = can(actor, "register.view"), desk = can(actor, "storage.move");
  const todo: [number, string, string][] = [
    ...(can(actor, "device.decide") ? [[d.pending, d.pending === 1 ? "application to decide" : "applications to decide", "/devices?status=pending"] as [number, string, string]] : []),
    ...(can(actor, "request.decide") ? [[d.requests, d.requests === 1 ? "request to use devices elsewhere" : "requests to use devices elsewhere", "/requests"] as [number, string, string]] : []),
    ...(actor.role === "principal" ? [[d.waiting_release, "level 3 or 4 to allow back to a parent", "/held"] as [number, string, string], [d.serious, "level 3 or 4 still open under Cases", "/cases"] as [number, string, string]] : []),
    ...(all ? [[d.unconfirmed, "to re-confirm this term", "/devices?unconfirmed=1"] as [number, string, string], [d.faulty, "not working in School equipment", "/equipment"] as [number, string, string]] : []),
    ...(can(actor, "settings.edit") ? [[d.undecided, "still open in School decisions", "/settings"] as [number, string, string]] : []),
  ];
  const waiting = todo.filter(([n]) => n > 0);
  return (
    <Page title="Today" lead={<>{showDate(new Date())}{d.term ? `, ${termName(d.term)}` : ". No current term is set yet."}</>}>
      <form className="find" role="search">
        <label htmlFor="q">Find a device by its tag or serial number</label>
        <div><input id="q" name="q" defaultValue={q} placeholder="MSS-T0001" autoComplete="off" autoFocus /><button className="btn">Look up</button></div>
      </form>
      {q && !found && <p className="note bad">Nothing registered matches “{q}”. If a learner has this device at school, it is unregistered.</p>}
      {found && (
        <Card className="hit">
          <div className="hit-head"><Tag href={`/devices/${found.id}`}>{found.tag}</Tag><Badge is={found.status} />{found.kind === "learner" && found.status === "approved" && <Badge is={found.custody} />}</div>
          <Facts items={[["Device", `${found.type_label}, ${deviceName(found)}`], ["Belongs to", found.learner_name], ["Class", found.learner_name && className(found)], ["Place", found.location], ["Condition", found.kind === "equipment" && <Badge is={found.condition} />], ["Exception", found.exception_text]]} />
          <p className="actions"><Link className="btn plain" href={`/devices/${found.id}`}>Open</Link>{desk && found.kind === "learner" && <Link className="btn" href={`/desk?q=${found.tag}`}>Hand in or out</Link>}<Link className="btn plain" href={`/cases/new?tag=${found.tag ?? ""}`}>Report a problem</Link></p>
        </Card>
      )}
      <div className="split">
        <Card title="Waiting on you">
          {waiting.length ? <ul className="todo">{waiting.map(([n, label, href]) => <li key={href + label}><Link href={href}><b>{n}</b> {label}</Link></li>)}</ul> : <p className="empty">Nothing is waiting on you.</p>}
        </Card>
        {(all || desk) && (
          <Card title="Right now">
            <ul className="counts">
              <li><b>{d.approved}</b> learner devices registered</li><li><b>{d.storage}</b> in storage</li><li><b>{d.out}</b> out in use</li><li><b>{d.held}</b> held by the school</li><li><b>{d.open}</b> cases open</li>
            </ul>
          </Card>
        )}
      </div>
      {(all || desk) && (
        <Card title="Late coming back to storage">
          <Table head={["Tag", "Learner", "Class", "Place", "Out since"]} empty="No device is late.">
            {d.late.map((r) => <tr key={r.id}><td><Tag href={`/devices/${r.id}`}>{r.tag}</Tag></td><td>{r.learner_name}</td><td>{className(r)}</td><td>{r.place}</td><td className="when">{showDateTime(r.since)}</td></tr>)}
          </Table>
        </Card>
      )}
      {!all && !desk && <p className="actions"><Link className="btn" href="/devices/new">New application</Link><Link className="btn plain" href="/requests/new">Ask to use devices elsewhere</Link><Link className="btn plain" href="/held/new">Record an item you took</Link></p>}
    </Page>
  );
}
