import type { Metadata } from "next";
import { handIn, handOut } from "../../actions";
import { ActionForm, Field, Select } from "@/components/form";
import { Badge, Card, className, deviceName, Facts, Page, Table, Tag } from "@/components/ui";
import { pool } from "@/lib/db";
import { currentTerm, placeRule } from "@/lib/services/core";
import { lookup } from "@/lib/services/devices";
import { devicesOut, listPlaces, movementsToday, requestsFor } from "@/lib/services/storage";
import { getSettings } from "@/lib/settings";
import { me } from "@/lib/session";
import { showDateTime, showTime } from "@/lib/time";

export const metadata: Metadata = { title: "Storage desk" };
const WHY: Record<string, string> = { hand_in: "Handed in", permitted_place: "For use", approved_use: "Approved request", going_home: "Going home" };

export default async function Desk({ searchParams }: PageProps<"/desk">) {
  const actor = await me("storage.move");
  const q = String((await searchParams).q ?? "");
  const d = q ? await lookup(actor, q) : undefined;
  const [settings, places, out, today, requests, term] = await Promise.all([getSettings(pool), listPlaces(), devicesOut(actor), movementsToday(actor), d ? requestsFor(d.id) : [], currentTerm(pool)]);
  const allowed = places.filter((p) => placeRule(p, settings) === "permitted");
  const unconfirmed = d?.status === "approved" && term && d.confirmed_term_id !== term.id;
  return (
    <Page title="Storage desk" lead={settings.storage_area ? `Devices are kept in: ${settings.storage_area}` : "Scan or type a tag, then hand the device in or give it out."}>
      <form className="find" role="search">
        <label htmlFor="q">Scan or type a tag</label>
        <div><input id="q" name="q" defaultValue={d ? "" : q} placeholder="MSS-T0001" autoComplete="off" autoFocus /><button className="btn">Find</button></div>
      </form>
      {q && !d && <p className="note bad">“{q}” isn&apos;t in the register. An unregistered device can&apos;t be stored or used. Record it under Held items if a member of staff took it.</p>}
      {d && (
        <Card className="hit">
          <div className="hit-head"><Tag href={`/devices/${d.id}`}>{d.tag}</Tag><Badge is={d.status} />{d.kind === "learner" && <Badge is={d.custody} />}</div>
          {unconfirmed && <p className="note warn">Not re-confirmed this term. Send the learner to the Digital Manager.</p>}
          {d.exception_text && <p className="note warn">Principal&apos;s exception: {d.exception_text}</p>}
          <Facts items={[["Learner", d.learner_name], ["Class", className(d)], ["Boards", d.residence === "boarding" ? "Yes" : "No, a day scholar"], ["Device", `${d.type_label}, ${deviceName(d)}`], ["Slot", d.storage_slot]]} />
          {d.kind === "learner" && d.custody !== "held" && ["approved", "suspended"].includes(d.status) && (d.custody === "storage" ? (
            <div className="split">
              <div><h3>Give it out for use</h3>
                <ActionForm action={handOut} submit="Give out" hidden={{ id: d.id, reason: "permitted_place" }}>
                  <Select name="place_id" label="Where to" required options={allowed.map((p) => ({ value: p.id, label: p.name }))} />
                </ActionForm>
                {requests.length > 0 && <><h3>Or for an approved request</h3><ActionForm action={handOut} submit="Give out for this request" hidden={{ id: d.id, reason: "approved_use" }}>
                  <Select name="request_id" label="Request" required empty={null} options={requests.map((r) => ({ value: r.id, label: `Request ${r.number}: ${r.place}, until ${showTime(r.ends_at)}, with ${r.supervisor}` }))} /></ActionForm></>}
              </div>
              <div><h3>Send it home</h3>
                <ActionForm action={handOut} submit="Going home" tone="plain" hidden={{ id: d.id, reason: "going_home" }}><Field name="note" label="Note" /></ActionForm>
              </div>
            </div>
          ) : (
            <ActionForm action={handIn} submit="Hand in" hidden={{ id: d.id }}><Field name="storage_slot" label="Shelf or slot" value={d.storage_slot} /></ActionForm>
          ))}
          {d.custody === "held" && <p className="note bad">The school is holding this device. Return it from Held items.</p>}
          {d.kind === "equipment" && <p className="note warn">This is school equipment, which doesn&apos;t go in and out of storage.</p>}
        </Card>
      )}
      <Card title={`Out in use now: ${out.length}`}>
        <Table head={["Tag", "Learner", "Class", "Place", "Out since", ""]} empty="Every device in use has come back.">
          {out.map((r) => <tr key={r.id} className={r.late ? "late" : ""}><td><Tag href={`/desk?q=${r.tag}`}>{r.tag}</Tag></td><td>{r.learner_name}</td><td>{className(r)}</td><td>{r.place}</td><td className="when">{showDateTime(r.since)}</td><td>{r.late && <span className="badge bad">Late</span>}</td></tr>)}
        </Table>
      </Card>
      <Card title="Today at the desk">
        <Table head={["Time", "Tag", "Learner", "What", "Place", "By"]} empty="Nothing has gone in or out today.">
          {today.map((m, i) => <tr key={i}><td>{showTime(m.at)}</td><td><Tag href={`/devices/${m.device_id}`}>{m.tag}</Tag></td><td>{m.learner_name}</td><td>{WHY[m.reason]}</td><td>{m.place}</td><td>{m.staff}</td></tr>)}
        </Table>
      </Card>
    </Page>
  );
}
