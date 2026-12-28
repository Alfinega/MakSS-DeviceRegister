import writeExcelFile from "write-excel-file/node";
import { audit } from "../audit";
import { one, pool, rows } from "../db";
import { can, need, type Actor } from "../permissions";
import { CONDITIONS, ITEM_KINDS, OWNERS } from "../schemas";
import { getSettings, SETTINGS } from "../settings";
import { showDate, showDateTime } from "../time";
import { listDevices } from "./devices";
import { devicesOut } from "./storage";
import { listHeld, listIncidents } from "./cases";
import { listRequests } from "./storage";
import { currentTerm, termName, type Term } from "./core";

/** The numbers on the first page. Each one is limited to what the person may see. */
export async function dashboard(actor: Actor) {
  const out = can(actor, "storage.move") || can(actor, "register.view") ? await devicesOut(actor) : [];
  const n = await one<{ pending: number; approved: number; storage: number; unconfirmed: number; held: number; waiting_release: number; open: number; serious: number; requests: number; faulty: number; equipment: number }>(pool, `select
    (select count(*) from device where status='pending') pending,
    (select count(*) from device where status='approved' and kind='learner') approved,
    (select count(*) from device where custody='storage') as storage,
    (select count(*) from device where status='approved' and kind='learner' and confirmed_term_id is distinct from (select id from term where is_current)) unconfirmed,
    (select count(*) from held_item where returned_at is null) held,
    (select count(*) from held_item where returned_at is null and level>=3 and released_at is null) waiting_release,
    (select count(*) from incident where status='open') open,
    (select count(*) from incident where status='open' and level>=3) serious,
    (select count(*) from use_request where status='pending') requests,
    (select count(*) from device where kind='equipment' and status='approved' and condition<>'working') faulty,
    (select count(*) from device where kind='equipment' and status='approved') equipment`);
  const decided = Object.keys(await getSettings(pool)).length;
  return { ...n!, out: out.length, late: out.filter((r) => r.late), undecided: Object.keys(SETTINGS).length - decided, term: await currentTerm(pool) };
}

/** The Principal's termly picture. Counts only: no names. */
export async function termReport(actor: Actor, term: Term) {
  need(actor, "report.view");
  const range = [term.starts_on, term.ends_on];
  const inTerm = (col: string) => `(${col} at time zone 'Africa/Kampala')::date between $1 and $2`;
  const [byClass, incidents, held, requests, moves, equipment] = await Promise.all([
    rows<{ class_level: string; type: string; approved: number; confirmed: number }>(pool, `select l.class_level, t.label as type, count(*) approved, count(*) filter (where d.confirmed_term_id=$1) confirmed
      from device d join learner l on l.id=d.learner_id join device_type t on t.code=d.type_code where d.status='approved' and d.kind='learner' group by 1,2,t.sort order by 1,t.sort`, [term.id]),
    rows<{ label: string; level: number | null; total: number; open: number }>(pool, `select t.label, i.level, count(*) total, count(*) filter (where i.status='open') open
      from incident i join incident_type t on t.code=i.type_code where ${inTerm("i.occurred_at")} group by 1,2 order by i.level desc nulls last, 1`, range),
    one<{ taken: number; returned: number; waiting: number; oldest: Date | null }>(pool, `select count(*) taken, count(returned_at) returned, count(*) filter (where returned_at is null) waiting,
      min(held_at) filter (where returned_at is null) oldest from held_item where ${inTerm("held_at")}`, range),
    one<{ total: number; approved: number; declined: number }>(pool, `select count(*) total, count(*) filter (where status='approved') approved, count(*) filter (where status='declined') declined from use_request where ${inTerm("created_at")}`, range),
    one<{ ins: number; outs: number; days: number }>(pool, `select count(*) filter (where direction='in') ins, count(*) filter (where direction='out') outs, count(distinct (at at time zone 'Africa/Kampala')::date) days from movement where ${inTerm("at")}`, range),
    rows<{ type: string; total: number; working: number; faulty: number; repair: number; unusable: number }>(pool, `select t.label as type, count(*) total, count(*) filter (where condition='working') working,
      count(*) filter (where condition='faulty') faulty, count(*) filter (where condition='under_repair') repair, count(*) filter (where condition='unusable') unusable
      from device d join device_type t on t.code=d.type_code where d.kind='equipment' and d.status='approved' group by 1,t.sort order by t.sort`),
  ]);
  return { byClass, incidents, held: held!, requests: requests!, moves: moves!, equipment };
}

export async function auditTrail(actor: Actor, f: { entity?: string; before?: number }) {
  need(actor, "audit.view");
  return rows<{ id: number; at: Date; who: string | null; actor_role: string | null; action: string; entity: string; entity_id: string | null; detail: string | null; fields: string[] | null }>(pool,
    `select a.*, u.name who from audit_log a left join "user" u on u.id=a.actor_id where ($1::text is null or a.entity=$1) and ($2::bigint is null or a.id < $2) order by a.id desc limit 100`, [f.entity ?? null, f.before ?? null]);
}

type Cell = string | number | null | undefined;
type Table = { name: string; head: string[]; body: Cell[][] };
/** Every cell is written as text or a number, never as a formula, so a typed "=..." stays plain text. */
async function workbook(t: Table): Promise<Buffer> {
  const width = t.head.map((h, i) => ({ width: Math.min(44, Math.max(h.length, ...t.body.map((r) => String(r[i] ?? "").length)) + 3) }));
  const sheet = [
    t.head.map((value) => ({ value, type: String, fontWeight: "bold" as const, backgroundColor: "#F4ECD2" })),
    ...t.body.map((r) => r.map((v) => (v == null || v === "" ? null : typeof v === "number" ? { value: v, type: Number } : { value: v, type: String }))),
  ];
  return writeExcelFile(sheet, { columns: width, stickyRowsCount: 1, sheet: t.name }).toBuffer();
}

export const EXPORTS = {
  register: "Learner devices",
  equipment: "School equipment",
  incidents: "Cases",
  held: "Held items",
  requests: "Approvals log",
  storage: "Storage record",
} as const;
export type ExportName = keyof typeof EXPORTS;

export async function exportTable(actor: Actor, name: ExportName): Promise<{ file: string; data: Buffer; count: number }> {
  need(actor, "export");
  const term = await currentTerm(pool);
  const t: Table = { name: EXPORTS[name], head: [], body: [] };
  if (name === "register") {
    t.head = ["Tag", "Status", "Type", "Make", "Model", "Serial number", "Identifying mark", "Network address", "Owner", "Learner", "Admission no", "Class", "Stream", "Day or boarding", "Parent", "Parent phone", "Registered on", "Confirmed this term", "Where it is now"];
    const contacts = new Map((await rows<{ id: string; guardian_name: string; guardian_phone: string }>(pool, "select id, guardian_name, guardian_phone from learner")).map((l) => [l.id, l]));
    t.body = (await listDevices(actor, { kind: "learner" }, 20_000)).map((d) => [d.tag, d.status, d.type_label, d.make, d.model, d.serial, d.identifying_mark, d.mac_address, OWNERS[d.owner], d.learner_name, d.admission_no, d.class_level, d.stream, d.residence,
      contacts.get(d.learner_id!)?.guardian_name, contacts.get(d.learner_id!)?.guardian_phone, showDate(d.decided_at), d.status !== "approved" ? "" : term && d.confirmed_term_id === term.id ? "Yes" : "No", d.custody.replaceAll("_", " ")]);
  } else if (name === "equipment") {
    t.head = ["Tag", "Type", "Make", "Model", "Serial number", "Place", "Responsible", "Condition", "Added on"];
    t.body = (await listDevices(actor, { kind: "equipment" }, 20_000)).map((d) => [d.tag, d.type_label, d.make, d.model, d.serial, d.location, d.responsible, CONDITIONS[d.condition], showDate(d.applied_at)]);
  } else if (name === "incidents") {
    t.head = ["Case", "Happened", "What", "Level", "Tag", "Learner", "Class", "Place", "Description", "Status", "Outcome", "Reported by", "Closed on"];
    t.body = (await listIncidents(actor)).map((i) => [i.number, showDateTime(i.occurred_at), i.type_label, i.level, i.tag, i.learner_name, i.class_level, i.place, i.description, i.status, i.outcome, i.reporter, showDate(i.closed_at)]);
  } else if (name === "held") {
    t.head = ["No", "Taken", "What", "Description", "Tag", "Learner", "Class", "Level", "Reason", "Kept at", "Taken by", "Return allowed", "Returned", "Collected by", "Learner or parent"];
    t.body = [...(await listHeld(actor)), ...(await listHeld(actor, true))].map((h) => [h.number, showDateTime(h.held_at), ITEM_KINDS[h.item_kind as keyof typeof ITEM_KINDS], h.description, h.tag, h.learner_name, h.class_level, h.level, h.reason, h.kept_at, h.holder, showDate(h.released_at), showDateTime(h.returned_at), h.returned_to, h.returned_relation]);
  } else if (name === "requests") {
    t.head = ["Request", "Place", "From", "To", "Purpose", "Class or group", "Supervisor", "Devices", "Asked by", "Status", "Decided by", "Decided on", "Reason"];
    t.body = (await listRequests(actor)).map((r) => [r.number, r.place, showDateTime(r.starts_at), showDateTime(r.ends_at), r.purpose, r.group_name, r.supervisor, r.tags.join(", "), r.requester, r.status, r.decider, showDate(r.decided_at), r.decision_reason]);
  } else {
    t.head = ["When", "In or out", "Why", "Place", "Tag", "Learner", "Class", "Staff"];
    t.body = (await rows<{ at: Date; direction: string; reason: string; place: string; tag: string; learner: string; class_level: string; staff: string }>(pool, `select m.at, m.direction, m.reason, p.name place, d.tag, l.full_name learner, l.class_level, u.name staff
      from movement m join device d on d.id=m.device_id join learner l on l.id=d.learner_id left join place p on p.id=m.place_id left join "user" u on u.id=m.staff_id order by m.id desc limit 20000`))
      .map((m) => [showDateTime(m.at), m.direction, m.reason.replaceAll("_", " "), m.place, m.tag, m.learner, m.class_level, m.staff]);
  }
  await audit(pool, actor, { action: "export.made", entity: "export", id: name, detail: `${t.body.length} rows` });
  return { file: `makss-${name}-${new Date().toISOString().slice(0, 10)}.xlsx`, data: await workbook(t), count: t.body.length };
}
export { termName };
