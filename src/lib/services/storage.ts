import { audit } from "../audit";
import { one, pool, rows, tx, type Db } from "../db";
import { RuleError } from "../errors";
import { can, need, type Actor } from "../permissions";
import { MoveIn, MoveOut, RequestInput, Reason } from "../schemas";
import { getSettings, type Settings } from "../settings";
import { atTime, showTime, today } from "../time";
import { currentTerm, DEVICE_SQL, lockDevice, placeRule, type DeviceRow, type Place } from "./core";

const usable = (d: DeviceRow) => {
  if (d.kind !== "learner") throw new RuleError("School equipment stays where it is. Only learner devices go in and out of storage.");
  if (d.status === "pending") throw new RuleError("This device isn't approved yet, so it can't be used at school.");
  if (d.status === "rejected" || d.status === "removed") throw new RuleError("This device isn't registered now, so it can't be used at school.");
  if (d.custody === "held") throw new RuleError("The school is holding this device. Return it from Held items.");
};

/** A device is handed in. A suspended or missing device is accepted, because it is safer in storage than out. */
export async function handIn(actor: Actor, id: string, input: unknown = {}) {
  need(actor, "storage.move");
  const v = MoveIn.parse(input);
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    usable(d);
    if (d.custody === "storage") throw new RuleError(`${d.tag} is already in storage.`);
    await db.query("update device set custody='storage', storage_slot=coalesce($2, storage_slot), updated_at=now() where id=$1", [id, v.storage_slot]);
    await db.query("insert into movement (device_id,direction,reason,staff_id,note) values ($1,'in','hand_in',$2,$3)", [id, actor.id, v.note]);
    await audit(db, actor, { action: "storage.in", entity: "device", id, detail: d.tag! });
    return d.tag!;
  });
}

export async function handOut(actor: Actor, id: string, input: unknown, now = new Date()) {
  need(actor, "storage.move");
  const v = MoveOut.parse(input);
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    usable(d);
    const s = await getSettings(db);
    const manager = can(actor, "storage.override");
    if (d.custody !== "storage") throw new RuleError(`${d.tag} isn't in storage, so it can't be given out.`);

    if (v.reason === "going_home") {
      const who = s.take_home ?? "day";
      if (!manager && (who === "none" || (who === "day" && d.residence !== "day")))
        throw new RuleError(who === "none" ? "Devices stay at school until the term ends. Ask the Digital Manager." : "This learner boards, so the device stays in storage. Ask the Digital Manager.");
      if (!manager && s.collect_from && now < atTime(String(s.collect_from), now)) throw new RuleError(`Collection to go home opens at ${s.collect_from}. Before that, ask the Digital Manager.`);
    } else {
      if (d.status === "suspended") throw new RuleError("This device is suspended, so it can only go home.");
      if (s.unconfirmed === "block" && d.confirmed_term_id !== (await currentTerm(db))?.id) throw new RuleError("This device hasn't been re-confirmed this term, so it can't be used yet.");
    }
    let place: string | undefined, request: string | undefined;
    if (v.reason === "permitted_place") {
      const p = v.place_id && (await one<Place>(db, "select * from place where id=$1 and active", [v.place_id]));
      if (!p) throw new RuleError("Choose the place.", "place_id");
      const rule = placeRule(p, s);
      if (rule === "never") throw new RuleError(`Devices are never allowed in: ${p.name}.`, "place_id");
      if (rule === "needs_approval") throw new RuleError(`${p.name} needs an approved request. Choose "Approved request".`, "place_id");
      place = p.id;
    }
    if (v.reason === "approved_use") {
      const r = v.request_id && (await one<{ id: string; place_id: string }>(db, `select r.id, r.place_id from use_request r join use_request_device x on x.request_id=r.id
        where r.id=$1 and x.device_id=$2 and r.status='approved' and $3 between r.starts_at - interval '1 hour' and r.ends_at`, [v.request_id, id, now]));
      if (!r) throw new RuleError("No approved request covers this device at this time.", "request_id");
      request = r.id; place = r.place_id;
    }
    await db.query("update device set custody=$2, updated_at=now() where id=$1", [id, v.reason === "going_home" ? "home" : "in_use"]);
    await db.query("insert into movement (device_id,direction,reason,place_id,request_id,staff_id,note) values ($1,'out',$2,$3,$4,$5,$6)", [id, v.reason, place, request, actor.id, v.note]);
    await audit(db, actor, { action: "storage.out", entity: "device", id, detail: `${d.tag}, ${v.reason.replaceAll("_", " ")}` });
    return d.tag!;
  });
}

export type OutRow = DeviceRow & { since: Date; place: string | null; until: Date | null; late: boolean };
/** Late means past the school's time, past the end of an approved request, or still out from an earlier day. */
export function isLate(r: { since: Date; until: Date | null }, s: Settings, now: Date): boolean {
  if (r.until) return now > r.until;
  if (today(r.since) !== today(now)) return true;
  return s.due_back_by ? now > atTime(String(s.due_back_by), now) : false;
}
export async function devicesOut(actor: Actor, now = new Date()): Promise<OutRow[]> {
  if (!can(actor, "storage.move")) need(actor, "register.view");
  const s = await getSettings(pool);
  const list = await rows<Omit<OutRow, "late">>(pool, `select q.*, m.at as since, p.name as place, r.ends_at as until from (${DEVICE_SQL}) q
    join lateral (select * from movement where device_id=q.id order by id desc limit 1) m on true
    left join place p on p.id=m.place_id left join use_request r on r.id=m.request_id
    where q.custody='in_use' and q.exception_text is null order by m.at`);
  return list.map((r) => ({ ...r, late: isLate(r, s, now) }));
}

export async function movementsToday(actor: Actor) {
  need(actor, "storage.move");
  return rows<{ at: Date; direction: string; reason: string; tag: string; device_id: string; learner_name: string; place: string | null; staff: string | null }>(pool,
    `select m.at, m.direction, m.reason, d.tag, d.id device_id, l.full_name learner_name, p.name place, u.name staff from movement m join device d on d.id=m.device_id
     join learner l on l.id=d.learner_id left join place p on p.id=m.place_id left join "user" u on u.id=m.staff_id
     where (m.at at time zone 'Africa/Kampala')::date = (now() at time zone 'Africa/Kampala')::date order by m.id desc limit 60`);
}

export const listPlaces = (db: Db = pool) => rows<Place>(db, "select * from place where active order by array_position(array['permitted','needs_approval','never'], rule), name");

// ---- Requests to use devices somewhere else ----

export type UseRequest = {
  id: string; number: number; requested_by: string; requester: string | null; purpose: string; place: string; starts_at: Date; ends_at: Date; group_name: string; supervisor: string;
  status: "pending" | "approved" | "declined" | "cancelled"; decided_by: string | null; decider: string | null; decided_at: Date | null; decision_reason: string | null; tags: string[]; device_ids: string[];
};

export async function askForUse(actor: Actor, input: unknown) {
  need(actor, "request.create");
  const v = RequestInput.parse(input);
  if (v.starts_at.getTime() < Date.now() - 5 * 60_000) throw new RuleError("Ask before the activity starts.", "starts_at");
  return tx(async (db) => {
    const s = await getSettings(db);
    const p = await one<Place>(db, "select * from place where id=$1 and active", [v.place_id]);
    if (!p) throw new RuleError("Choose the place.", "place_id");
    const rule = placeRule(p, s);
    if (rule === "never") throw new RuleError(`${p.name} can never be approved.`, "place_id");
    if (rule === "permitted") throw new RuleError(`${p.name} doesn't need a request.`, "place_id");
    const found = await rows<{ id: string; tag: string }>(db, "select id, tag from device where tag = any($1) and kind='learner' and status='approved'", [v.tags]);
    const missing = v.tags.filter((t) => !found.some((f) => f.tag === t));
    if (missing.length) throw new RuleError(`Not registered, or not approved: ${missing.join(", ")}.`, "tags");
    const r = await one<{ id: string; number: number }>(db, `insert into use_request (requested_by,purpose,place_id,starts_at,ends_at,group_name,supervisor) values ($1,$2,$3,$4,$5,$6,$7) returning id, number`,
      [actor.id, v.purpose, v.place_id, v.starts_at, v.ends_at, v.group_name, v.supervisor]);
    await db.query("insert into use_request_device select $1, unnest($2::uuid[])", [r!.id, found.map((f) => f.id)]);
    await audit(db, actor, { action: "request.made", entity: "use_request", id: r!.id, detail: `Request ${r!.number}, ${found.length} device(s)` });
    return r!.number;
  });
}

export async function decideUse(actor: Actor, id: string, to: "approved" | "declined", input: unknown) {
  need(actor, "request.decide");
  const reason = to === "declined" ? Reason.parse(input).reason : null;
  return tx(async (db) => {
    const r = await one<{ status: string; ends_at: Date; number: number }>(db, "select status, ends_at, number from use_request where id=$1 for update", [id]);
    if (r?.status !== "pending") throw new RuleError("This request has already been decided.");
    if (to === "approved" && r.ends_at < new Date()) throw new RuleError("The time asked for has already passed.");
    await db.query("update use_request set status=$2, decided_by=$3, decided_at=now(), decision_reason=$4 where id=$1", [id, to, actor.id, reason]);
    await audit(db, actor, { action: `request.${to}`, entity: "use_request", id, detail: `Request ${r.number}` });
  });
}
export async function cancelUse(actor: Actor, id: string) {
  return tx(async (db) => {
    const r = await one<{ status: string; requested_by: string; number: number }>(db, "select status, requested_by, number from use_request where id=$1 for update", [id]);
    if (!r || !["pending", "approved"].includes(r.status)) throw new RuleError("This request can't be cancelled.");
    if (r.requested_by !== actor.id) need(actor, "request.decide");
    await db.query("update use_request set status='cancelled' where id=$1", [id]);
    await audit(db, actor, { action: "request.cancelled", entity: "use_request", id, detail: `Request ${r.number}` });
  });
}

const REQUEST_SQL = `select r.*, p.name place, u.name requester, v.name decider,
  (select coalesce(array_agg(d.tag order by d.tag), '{}') from use_request_device x join device d on d.id=x.device_id where x.request_id=r.id) tags,
  (select coalesce(array_agg(x.device_id), '{}') from use_request_device x where x.request_id=r.id) device_ids
  from use_request r join place p on p.id=r.place_id left join "user" u on u.id=r.requested_by left join "user" v on v.id=r.decided_by`;
export async function listRequests(actor: Actor): Promise<UseRequest[]> {
  need(actor, "request.create");
  const all = can(actor, "request.decide") || can(actor, "storage.move") || can(actor, "register.view");
  return rows<UseRequest>(pool, `${REQUEST_SQL} where $1 or r.requested_by=$2 order by (r.status='pending') desc, r.starts_at desc limit 200`, [all, actor.id]);
}
/** Approved requests that cover this device now, for the storage desk. */
export const requestsFor = (deviceId: string, now = new Date()) => rows<UseRequest>(pool, `${REQUEST_SQL} where r.status='approved'
  and exists (select 1 from use_request_device x where x.request_id=r.id and x.device_id=$1) and $2 between r.starts_at - interval '1 hour' and r.ends_at order by r.starts_at`, [deviceId, now]);

export const lateNote = (r: OutRow) => (r.until ? `due ${showTime(r.until)}` : "");
