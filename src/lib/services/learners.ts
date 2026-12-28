import { readSheet } from "read-excel-file/node";
import { audit } from "../audit";
import { one, pool, rows, tx, type Db } from "../db";
import { RuleError } from "../errors";
import { need, type Actor } from "../permissions";
import { LearnerInput } from "../schemas";
import { getSettings } from "../settings";
import { unique } from "./core";
import type { z } from "zod";

export type Learner = {
  id: string; admission_no: string | null; full_name: string; class_level: string; stream: string | null; residence: "day" | "boarding";
  guardian_name: string | null; guardian_phone: string | null; status: "active" | "left" | "erased"; left_on: string | null;
};
const TAKEN = { learner_admission_no_key: ["Another learner already has this admission number.", "admission_no"] as [string, string] };

const insert = (db: Db, v: z.infer<typeof LearnerInput>) => unique(
  one<{ id: string }>(db, `insert into learner (admission_no,full_name,class_level,stream,residence,guardian_name,guardian_phone)
    values ($1,$2,$3,$4,$5,$6,$7) returning id`, [v.admission_no, v.full_name, v.class_level, v.stream, v.residence, v.guardian_name, v.guardian_phone]), TAKEN);

export async function addLearner(actor: Actor, input: unknown) {
  need(actor, "learner.edit");
  const v = LearnerInput.parse(input);
  return tx(async (db) => {
    const r = await insert(db, v);
    await audit(db, actor, { action: "learner.added", entity: "learner", id: r!.id });
    return r!.id;
  });
}

export async function editLearner(actor: Actor, id: string, input: unknown) {
  need(actor, "learner.edit");
  const v = LearnerInput.parse(input);
  return tx(async (db) => {
    const old = await one<Record<string, unknown>>(db, "select * from learner where id = $1 and status <> 'erased' for update", [id]);
    if (!old) throw new RuleError("That learner isn't in the register.");
    const fields = (Object.keys(LearnerInput.shape) as (keyof typeof v)[]).filter((k) => (old[k] ?? undefined) !== v[k]);
    await unique(db.query(`update learner set admission_no=$2, full_name=$3, class_level=$4, stream=$5, residence=$6, guardian_name=$7, guardian_phone=$8, updated_at=now() where id=$1`,
      [id, v.admission_no, v.full_name, v.class_level, v.stream, v.residence, v.guardian_name, v.guardian_phone]), TAKEN);
    if (fields.length) await audit(db, actor, { action: "learner.edited", entity: "learner", id, fields });
  });
}

/** The records of learners who have left are removed. Their devices leave the register now; their details follow with eraseLearner. */
export async function learnerLeft(actor: Actor, id: string) {
  need(actor, "learner.edit");
  return tx(async (db) => {
    const l = await one<Learner>(db, "select * from learner where id = $1 for update", [id]);
    if (l?.status !== "active") throw new RuleError("That learner isn't active.");
    const stuck = await one<{ n: number }>(db, "select count(*) n from device where learner_id=$1 and status in ('approved','suspended') and custody in ('storage','held','in_use')", [id]);
    if (stuck!.n > 0) throw new RuleError("The school still has a device of this learner. Send it home or return it first.");
    await db.query("update learner set status='left', left_on=current_date, updated_at=now() where id=$1", [id]);
    const gone = await rows<{ id: string }>(db, "update device set status='removed', status_reason='The learner left the school', updated_at=now() where learner_id=$1 and status in ('pending','approved','suspended') returning id", [id]);
    await audit(db, actor, { action: "learner.left", entity: "learner", id, detail: `${gone.length} device(s) removed from the register` });
  });
}

/** Removes every personal detail of a learner who has left. What stays is counts: a tag, a type, a date, a level. */
export async function eraseLearner(actor: Actor, id: string) {
  need(actor, "learner.erase");
  return tx(async (db) => {
    const l = await one<Learner>(db, "select * from learner where id = $1 for update", [id]);
    if (l?.status !== "left") throw new RuleError("Only the details of a learner who has left can be erased.");
    const open = await one<{ i: number; h: number }>(db, `select
      (select count(*) from incident where status='open' and (learner_id=$1 or device_id in (select id from device where learner_id=$1))) i,
      (select count(*) from held_item where returned_at is null and learner_id=$1) h`, [id]);
    if (open!.i + open!.h > 0) throw new RuleError("This learner has an open case or an item the school still holds. Finish that first.");
    const gone = "Erased with the learner's details";
    await db.query(`update learner set status='erased', admission_no=null, full_name='Erased learner', stream=null, guardian_name=null, guardian_phone=null, biodata_ref=null, updated_at=now() where id=$1`, [id]);
    await db.query(`update device set make='Erased', model='Erased', serial=null, identifying_mark='Erased', mac_address=null, exception_text=null, exception_by=null, status_reason=null, storage_slot=null, updated_at=now() where learner_id=$1`, [id]);
    await db.query(`update incident_note set body=$2 where incident_id in (select id from incident where learner_id=$1 or device_id in (select id from device where learner_id=$1))`, [id, gone]);
    await db.query(`update incident set description=$2, outcome=case when outcome is null then null else $2 end, place=null where learner_id=$1 or device_id in (select id from device where learner_id=$1)`, [id, gone]);
    await db.query(`update held_item set description=$2, reason=$2, returned_to='Erased' where learner_id=$1`, [id, gone]);
    await audit(db, actor, { action: "learner.erased", entity: "learner", id });
  });
}

export async function readyToErase(actor: Actor) {
  need(actor, "learner.erase");
  const days = Number((await getSettings(pool)).keep_days ?? 0);
  return rows<Learner>(pool, "select * from learner where status='left' and left_on <= current_date - $1::int order by left_on", [days]);
}

export async function listLearners(actor: Actor, f: { q?: string; class_level?: string }) {
  need(actor, "register.view");
  return rows<Learner & { devices: number }>(pool, `select l.*, (select count(*) from device d where d.learner_id=l.id and d.status='approved') devices
    from learner l where l.status <> 'erased' and ($1::text is null or l.full_name ilike $1 or l.admission_no ilike $1) and ($2::text is null or l.class_level=$2)
    order by l.status, l.class_level, l.full_name limit 500`, [f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null, f.class_level ?? null]);
}

/** Enough to pick the right learner in a form: name, class and admission number, and nothing else. */
export async function pickLearners(actor: Actor) {
  need(actor, "device.apply");
  return rows<{ id: string; full_name: string; class_level: string; stream: string | null; admission_no: string }>(pool,
    "select id, full_name, class_level, stream, admission_no from learner where status='active' order by full_name");
}

export async function getLearner(actor: Actor, id: string) {
  need(actor, "register.view");
  return one<Learner>(pool, "select * from learner where id=$1", [id]);
}

export const IMPORT_COLUMNS = ["Admission no", "Full name", "Class", "Stream", "Day or boarding", "Parent name", "Parent phone"] as const;

/** All or nothing: one bad row and nobody is added, so a file is never half in. */
export async function importLearners(actor: Actor, file: ArrayBuffer) {
  need(actor, "learner.edit");
  let sheet: unknown[][];
  try {
    sheet = (await readSheet(Buffer.from(file))) as unknown[][];
  } catch {
    throw new RuleError("That file couldn't be read. Save it as an Excel workbook (.xlsx) and try again.", "file");
  }
  const cell = (v: unknown) => (v == null ? "" : String(v).trim());
  const head = (sheet[0] ?? []).map((v) => cell(v).toLowerCase());
  const at = IMPORT_COLUMNS.map((c) => head.indexOf(c.toLowerCase()));
  const missing = IMPORT_COLUMNS.filter((_, i) => at[i] === -1);
  if (missing.length) throw new RuleError(`The first row must hold these headings: ${missing.join(", ")}.`, "file");
  const body = sheet.slice(1).map((r, i) => ({ row: i + 2, v: at.map((c) => cell(r[c])) })).filter((r) => r.v.some(Boolean));
  if (!body.length) throw new RuleError("The file has no learners in it.", "file");
  if (body.length > 3000) throw new RuleError("Import at most 3,000 learners at once.", "file");

  const problems: string[] = [];
  const seen = new Set<string>();
  const good = body.flatMap(({ row, v }) => {
    // Excel drops the first 0 of a phone number typed as a number
    const phone = /^[347]\d{8}$/.test(v[6]!) ? `0${v[6]}` : v[6];
    const parsed = LearnerInput.safeParse({
      admission_no: v[0], full_name: v[1], class_level: v[2]!.toUpperCase().replace(/^S(ENIOR)?[ .]*/, "S"), stream: v[3] || undefined,
      residence: v[4]!.toLowerCase().startsWith("b") ? "boarding" : v[4]!.toLowerCase().startsWith("d") ? "day" : v[4], guardian_name: v[5], guardian_phone: phone,
    });
    if (!parsed.success) { problems.push(`Row ${row}: ${parsed.error.issues.map((x) => `${String(x.path[0]).replaceAll("_", " ")}, ${x.message.toLowerCase()}`).join("; ")}`); return []; }
    if (seen.has(parsed.data.admission_no)) { problems.push(`Row ${row}: this admission number is in the file twice`); return []; }
    seen.add(parsed.data.admission_no);
    return [{ row, data: parsed.data }];
  });
  return tx(async (db) => {
    const taken = new Set((await rows<{ admission_no: string }>(db, "select admission_no from learner where admission_no = any($1)", [[...seen]])).map((r) => r.admission_no));
    for (const g of good) if (taken.has(g.data.admission_no)) problems.push(`Row ${g.row}: this admission number is already in the register`);
    if (problems.length) throw new RuleError(`Nobody was added. ${problems.slice(0, 8).join(". ")}${problems.length > 8 ? `. And ${problems.length - 8} more` : ""}.`, "file");
    for (const g of good) await insert(db, g.data);
    await audit(db, actor, { action: "learner.imported", entity: "learner", detail: `${good.length} learners` });
    return good.length;
  });
}

/** Forms ask for an admission number, because it can be typed, picked or scanned. */
export async function learnerByAdmission(text: string | undefined): Promise<string | undefined> {
  if (!text?.trim()) return;
  const l = await one<{ id: string }>(pool, "select id from learner where admission_no=$1 and status='active'", [text.trim().toUpperCase()]);
  if (!l) throw new RuleError("No learner at the school has this admission number.", "admission_no");
  return l.id;
}
