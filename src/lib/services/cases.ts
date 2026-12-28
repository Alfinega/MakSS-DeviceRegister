import { audit } from "../audit";
import { one, pool, rows, tx, type Db } from "../db";
import { NotAllowed, RuleError } from "../errors";
import { can, need, type Actor } from "../permissions";
import { Close, HoldInput, IncidentInput, LevelChange, Note, ReturnInput } from "../schemas";
import { getSettings } from "../settings";
import { today } from "../time";
import { DEVICE_SQL, lockDevice, readTag, type DeviceRow } from "./core";

export type IncidentType = { code: string; label: string; default_level: number | null; min_level: number | null; applies_to: "learner" | "equipment" | "both" };
export const incidentTypes = () => rows<IncidentType>(pool, "select * from incident_type order by sort");

export type Incident = {
  id: string; number: number; type_code: string; type_label: string; min_level: number | null; level: number | null; device_id: string | null; learner_id: string | null; place: string | null;
  occurred_at: Date; description: string; status: "open" | "closed"; outcome: string | null; reported_by: string; reporter: string | null; created_at: Date; closed_at: Date | null; closer: string | null;
  tag: string | null; device_kind: string | null; device_label: string | null; learner_name: string | null; class_level: string | null; condition: string | null;
};
const INCIDENT_SQL = `select i.*, t.label type_label, t.min_level, u.name reporter, c.name closer, d.tag, d.kind device_kind, d.condition,
  concat_ws(' ', d.make, d.model) device_label, l.full_name learner_name, l.class_level
  from incident i join incident_type t on t.code=i.type_code left join "user" u on u.id=i.reported_by left join "user" c on c.id=i.closed_by
  left join device d on d.id=i.device_id left join learner l on l.id=i.learner_id`;

async function deviceByTag(db: Db, tag: string): Promise<DeviceRow> {
  const found = await one<{ id: string }>(db, "select id from device where tag=$1", [readTag(tag)]);
  if (!found) throw new RuleError("No device has that tag.", "tag");
  return lockDevice(db, found.id);
}

export async function reportIncident(actor: Actor, input: unknown) {
  need(actor, "incident.create");
  const v = IncidentInput.parse(input);
  return tx(async (db) => {
    const t = await one<IncidentType>(db, "select * from incident_type where code=$1", [v.type_code]);
    if (!t) throw new RuleError("Choose what happened.", "type_code");
    const d = v.tag ? await deviceByTag(db, v.tag) : undefined;
    const learner = d?.kind === "learner" ? d.learner_id : (v.learner_id ?? null);
    if (d?.kind === "learner" && v.learner_id && v.learner_id !== d.learner_id) throw new RuleError("That tag belongs to another learner. Enter one or the other.", "learner_id");
    const about = d?.kind === "equipment" ? "equipment" : "learner";
    if (t.applies_to !== "both" && t.applies_to !== about) throw new RuleError(about === "equipment" ? "School equipment can be lost, stolen, damaged or faulty. Choose one of those." : "Choose what happened.", "type_code");
    if (["lost", "stolen", "damaged", "fault"].includes(t.code) && !d) throw new RuleError("Enter the tag of the device.", "tag");
    const r = await one<{ id: string; number: number }>(db, `insert into incident (type_code,level,device_id,learner_id,place,occurred_at,description,reported_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, number`, [t.code, about === "learner" ? t.default_level : null, d?.id ?? null, learner, v.place, v.occurred_at, v.description, actor.id]);
    if (d && (t.code === "lost" || t.code === "stolen")) await db.query("update device set custody='missing', updated_at=now() where id=$1", [d.id]);
    if (d?.kind === "equipment" && (t.code === "fault" || t.code === "damaged")) await db.query("update device set condition='faulty', updated_at=now() where id=$1", [d.id]);
    await audit(db, actor, { action: "incident.reported", entity: "incident", id: r!.id, detail: `Case ${r!.number}, ${t.code}` });
    if (d) await audit(db, actor, { action: "device.incident", entity: "device", id: d.id, detail: `Case ${r!.number}, ${t.label.toLowerCase()}` });
    return r!;
  });
}

async function lockIncident(db: Db, id: string) {
  await db.query("select 1 from incident where id=$1 for update", [id]);
  const i = await one<Incident>(db, `${INCIDENT_SQL} where i.id=$1`, [id]);
  if (!i) throw new RuleError("That case doesn't exist.");
  return i;
}
const mayOpen = (actor: Actor, i: Incident) => can(actor, "incident.viewAll") || i.reported_by === actor.id;
const addNote = (db: Db, actor: Actor, id: string, kind: string, body: string, from: number | null = null, to: number | null = null) =>
  db.query("insert into incident_note (incident_id,kind,body,old_level,new_level,by_id) values ($1,$2,$3,$4,$5,$6)", [id, kind, body, from, to, actor.id]);

export async function getIncident(actor: Actor, id: string) {
  const i = await one<Incident>(pool, `${INCIDENT_SQL} where i.id=$1`, [id]);
  if (!i) return;
  if (!mayOpen(actor, i)) throw new NotAllowed("You can open the cases you reported. The office sees the rest.");
  const notes = await rows<{ kind: string; body: string; old_level: number | null; new_level: number | null; at: Date; who: string | null }>(pool,
    `select n.*, u.name who from incident_note n left join "user" u on u.id=n.by_id where incident_id=$1 order by n.id`, [id]);
  return { ...i, notes };
}
export async function listIncidents(actor: Actor, status?: string) {
  need(actor, "incident.create");
  return rows<Incident>(pool, `${INCIDENT_SQL} where ($1 or i.reported_by=$2) and ($3::text is null or i.status=$3) order by (i.status='open') desc, i.level desc nulls last, i.created_at desc limit 300`,
    [can(actor, "incident.viewAll"), actor.id, status ?? null]);
}

export async function noteIncident(actor: Actor, id: string, input: unknown) {
  const { body } = Note.parse(input);
  return tx(async (db) => {
    const i = await lockIncident(db, id);
    if (!mayOpen(actor, i)) throw new NotAllowed();
    if (i.status === "closed") throw new RuleError("This case is closed.");
    await addNote(db, actor, id, "note", body);
    await audit(db, actor, { action: "incident.note", entity: "incident", id, detail: `Case ${i.number}` });
  });
}

/** The Principal may move a case up or down, with the reason recorded. An item held for the case follows it. */
export async function moveLevel(actor: Actor, id: string, input: unknown) {
  need(actor, "incident.level");
  const v = LevelChange.parse(input);
  return tx(async (db) => {
    const i = await lockIncident(db, id);
    if (i.status === "closed") throw new RuleError("This case is closed.");
    if (i.device_kind === "equipment") throw new RuleError("A case about school equipment has no level.");
    if (i.level === v.level) throw new RuleError(`This case is already level ${v.level}.`, "level");
    if (i.min_level && v.level < i.min_level) throw new RuleError(`${i.type_label} is always level ${i.min_level} or higher.`, "level");
    await db.query("update incident set level=$2 where id=$1", [id, v.level]);
    await db.query("update held_item set level=$2 where incident_id=$1 and returned_at is null", [id, v.level]);
    await addNote(db, actor, id, "level_change", v.reason, i.level, v.level);
    await audit(db, actor, { action: "incident.level", entity: "incident", id, detail: `Case ${i.number}, level ${i.level ?? "none"} to ${v.level}` });
  });
}

export async function closeIncident(actor: Actor, id: string, input: unknown) {
  need(actor, "incident.close");
  const v = Close.parse(input);
  return tx(async (db) => {
    const i = await lockIncident(db, id);
    if (i.status === "closed") throw new RuleError("This case is already closed.");
    if ((i.level ?? 0) >= 3) { if (!can(actor, "incident.closeSerious")) throw new NotAllowed("Only the Principal can close a level 3 or 4 case."); }
    await db.query("update incident set status='closed', outcome=$2, closed_by=$3, closed_at=now() where id=$1", [id, v.outcome, actor.id]);
    if (i.device_kind === "equipment" && v.condition) await db.query("update device set condition=$2, updated_at=now() where id=$1", [i.device_id, v.condition]);
    await addNote(db, actor, id, "closed", v.outcome);
    await audit(db, actor, { action: "incident.closed", entity: "incident", id, detail: `Case ${i.number}${v.condition ? `, now ${v.condition}` : ""}` });
  });
}

/** Weekdays between two dates, as a stand-in for school days: the system doesn't know the school's holidays. */
export function weekdaysBetween(from: Date, to: Date): number {
  let n = 0;
  const end = Date.parse(today(to));
  for (let t = Date.parse(today(from)) + 86400_000; t <= end; t += 86400_000) if (![0, 6].includes(new Date(t).getUTCDay())) n++;
  return n;
}

/** A learner or parent asks for a review. A late one is still recorded, and marked late for the reviewer to weigh. */
export async function askReview(actor: Actor, id: string, input: unknown, now = new Date()) {
  need(actor, "incident.viewAll");
  const { body } = Note.parse(input);
  return tx(async (db) => {
    const i = await lockIncident(db, id);
    const last = await one<{ kind: string; at: Date }>(db, "select kind, at from incident_note where incident_id=$1 and kind in ('review_request','review_decision') order by id desc limit 1", [id]);
    if (last?.kind === "review_request") throw new RuleError("A review is already waiting for a decision.");
    const days = Number((await getSettings(db)).review_days ?? 5);
    const late = weekdaysBetween(i.closed_at ?? i.created_at, now) > days;
    await addNote(db, actor, id, "review_request", late ? `${body} (Asked after the ${days} school days allowed.)` : body);
    await audit(db, actor, { action: "review.asked", entity: "incident", id, detail: `Case ${i.number}${late ? ", late" : ""}` });
  });
}
export async function decideReview(actor: Actor, id: string, input: unknown) {
  need(actor, "review.decide");
  const { body } = Note.parse(input);
  return tx(async (db) => {
    const i = await lockIncident(db, id);
    const last = await one<{ kind: string }>(db, "select kind from incident_note where incident_id=$1 and kind in ('review_request','review_decision') order by id desc limit 1", [id]);
    if (last?.kind !== "review_request") throw new RuleError("No review is waiting for a decision.");
    if (i.reported_by === actor.id) throw new RuleError("You reported this case, so someone else must decide the review.");
    await addNote(db, actor, id, "review_decision", body);
    await audit(db, actor, { action: "review.decided", entity: "incident", id, detail: `Case ${i.number}` });
  });
}

// ---- Items the school is holding ----

export type Held = {
  id: string; number: number; item_kind: string; device_id: string | null; learner_id: string; incident_id: string | null; description: string; reason: string; level: number; kept_at: string | null;
  held_by: string; holder: string | null; held_at: Date; released_at: Date | null; releaser: string | null; returned_at: Date | null; returned_to: string | null; returned_relation: string | null; returner: string | null;
  learner_name: string; class_level: string; tag: string | null; case_number: number | null;
};
const HELD_SQL = `select h.*, l.full_name learner_name, l.class_level, d.tag, i.number case_number, a.name holder, b.name releaser, c.name returner from held_item h
  join learner l on l.id=h.learner_id left join device d on d.id=h.device_id left join incident i on i.id=h.incident_id
  left join "user" a on a.id=h.held_by left join "user" b on b.id=h.released_by left join "user" c on c.id=h.returned_by`;

export async function holdItem(actor: Actor, input: unknown) {
  need(actor, "held.create");
  const v = HoldInput.parse(input);
  return tx(async (db) => {
    const d = v.item_kind === "registered_device" ? await deviceByTag(db, v.tag!) : undefined;
    if (d && (d.kind !== "learner" || !["approved", "suspended"].includes(d.status))) throw new RuleError("That tag isn't a registered learner device.", "tag");
    if (d?.custody === "held") throw new RuleError("The school is already holding this device.", "tag");
    if (["mobile_phone", "sim_or_router"].includes(v.item_kind) && v.level < 3) throw new RuleError("Phones, SIM cards and routers are level 3.", "level");
    let level = v.level;
    if (v.incident_id) {
      const i = await one<Incident>(db, "select * from incident where id=$1", [v.incident_id]);
      if (!i || i.learner_id !== (d?.learner_id ?? v.learner_id)) throw new RuleError("That case is about another learner.", "incident_id");
      if (!mayOpen(actor, i)) throw new NotAllowed();
      level = Math.max(level, i.level ?? 1);
    }
    const r = await one<{ id: string; number: number }>(db, `insert into held_item (item_kind,device_id,learner_id,incident_id,description,reason,level,kept_at,held_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, number`, [v.item_kind, d?.id ?? null, d?.learner_id ?? v.learner_id, v.incident_id, v.description, v.reason, level, v.kept_at, actor.id]);
    if (d) {
      await db.query("update device set custody='held', updated_at=now() where id=$1", [d.id]);
      await audit(db, actor, { action: "device.held", entity: "device", id: d.id, detail: `Held item ${r!.number}` });
    }
    await audit(db, actor, { action: "held.taken", entity: "held_item", id: r!.id, detail: `Held item ${r!.number}, ${v.item_kind}, level ${level}` });
    return r!;
  });
}

const lockHeld = async (db: Db, id: string) => {
  const h = await one<Held>(db, "select * from held_item where id=$1 for update", [id]);
  if (!h) throw new RuleError("That item isn't on the list.");
  if (h.returned_at) throw new RuleError("This item has already been returned.");
  return h;
};

export async function releaseItem(actor: Actor, id: string) {
  need(actor, "held.release");
  return tx(async (db) => {
    const h = await lockHeld(db, id);
    if (h.level < 3) throw new RuleError("Only a level 3 or 4 item needs this step.");
    if (h.released_at) throw new RuleError("The return is already allowed.");
    if (actor.role === "manager" && (await getSettings(db)).serious_release !== "manager") throw new NotAllowed("Only the Principal can allow the return of a level 3 or 4 item.");
    await db.query("update held_item set released_by=$2, released_at=now() where id=$1", [id, actor.id]);
    await audit(db, actor, { action: "held.released", entity: "held_item", id, detail: `Held item ${h.number}` });
  });
}

/** Who may collect: a parent for level 3 and 4 and for any phone; otherwise what the school has set. */
export const parentOnly = (h: Pick<Held, "level" | "item_kind">, minorReturn: unknown) => h.level >= 3 || h.item_kind === "mobile_phone" || minorReturn === "parent";

export async function returnItem(actor: Actor, id: string, input: unknown) {
  need(actor, "held.return");
  const v = ReturnInput.parse(input);
  return tx(async (db) => {
    const h = await lockHeld(db, id);
    if (h.level >= 3 && !h.released_at) throw new RuleError("The Principal hasn't allowed this return yet.");
    if (v.returned_relation !== "parent" && parentOnly(h, (await getSettings(db)).minor_return)) throw new RuleError("This item can go to a parent only.", "returned_relation");
    await db.query("update held_item set returned_at=now(), returned_to=$2, returned_relation=$3, returned_by=$4 where id=$1", [id, v.returned_to, v.returned_relation, actor.id]);
    if (h.device_id) {
      await db.query("update device set custody='home', updated_at=now() where id=$1", [h.device_id]);
      await audit(db, actor, { action: "device.returned", entity: "device", id: h.device_id, detail: `Held item ${h.number}` });
    }
    await audit(db, actor, { action: "held.returned", entity: "held_item", id, detail: `Held item ${h.number}, to ${v.returned_relation}` });
  });
}

export async function listHeld(actor: Actor, returned = false) {
  need(actor, "held.create");
  return rows<Held>(pool, `${HELD_SQL} where ($1 or h.held_by=$2) and (h.returned_at is not null)=$3 order by ${returned ? "h.returned_at desc" : "h.held_at"} limit 300`, [can(actor, "held.view"), actor.id, returned]);
}
export const deviceFor = (id: string) => one<DeviceRow>(pool, `${DEVICE_SQL} where d.id=$1`, [id]);
