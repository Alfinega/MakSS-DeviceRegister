import { audit } from "../audit";
import { one, pool, rows, tx, type Db } from "../db";
import { NotAllowed, RuleError } from "../errors";
import { can, need, type Actor } from "../permissions";
import { Application, DeviceEdit, EquipmentEdit, EquipmentInput, Reason } from "../schemas";
import { getSettings } from "../settings";
import { currentTerm, DEVICE_SQL, lockDevice, readTag, TAG_PREFIX, termName, unique, type DeviceRow } from "./core";

const SERIAL_TAKEN = { one_live_serial: ["This serial number is already in the register. Look it up before you add it again.", "serial"] as [string, string] };

async function nextTags(db: Db, typeCode: string, count: number): Promise<string[]> {
  const t = await one<{ tag_letters: string }>(db, "select tag_letters from device_type where code=$1", [typeCode]);
  const r = await one<{ last_number: number }>(db, `insert into tag_counter values ($1,$2)
    on conflict (letters) do update set last_number = tag_counter.last_number + $2 returning last_number`, [t!.tag_letters, count]);
  return Array.from({ length: count }, (_, i) => `${TAG_PREFIX}-${t!.tag_letters}${String(r!.last_number - count + 1 + i).padStart(4, "0")}`);
}

/** An application is entered from the signed paper agreement. It has no tag and can't be used until it is approved. */
export async function applyForDevice(actor: Actor, input: unknown) {
  need(actor, "device.apply");
  const v = Application.parse(input);
  return tx(async (db) => {
    const type = await one<{ kind: string }>(db, "select kind from device_type where code=$1 and active", [v.type_code]);
    if (type?.kind !== "learner") throw new RuleError("Choose tablet, laptop or smartwatch. Nothing else can be registered for a learner.", "type_code");
    const l = await one<{ status: string }>(db, "select status from learner where id=$1", [v.learner_id]);
    if (l?.status !== "active") throw new RuleError("Choose a learner who is at the school now.", "learner_id");
    if (v.replaces_id) {
      const old = await one<{ learner_id: string }>(db, "select learner_id from device where id=$1 and kind='learner'", [v.replaces_id]);
      if (!old) throw new RuleError("The device being replaced isn't in the register.");
    }
    const r = await unique(one<{ id: string }>(db, `insert into device
      (type_code, kind, owner, learner_id, make, model, serial, identifying_mark, mac_address, takes_sim, sim_removed, student_signed_on, parent_signed_on, replaces_id, applied_by)
      values ($1,'learner',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [v.type_code, v.owner, v.learner_id, v.make, v.model, v.serial, v.identifying_mark, v.mac_address, v.takes_sim, v.sim_removed, v.student_signed_on, v.parent_signed_on, v.replaces_id, actor.id]), SERIAL_TAKEN);
    await audit(db, actor, { action: "device.applied", entity: "device", id: r!.id, detail: v.type_code });
    return r!.id;
  });
}

/** Everything that stands between an application and approval, in words. An empty list means it can be approved. */
export async function approvalBlockers(db: Db, d: DeviceRow, actor: Actor): Promise<string[]> {
  const out: string[] = [];
  if (d.learner_status !== "active") out.push("The learner is no longer at the school.");
  if (!d.student_signed_on) out.push("The learner hasn't signed the agreement.");
  if (!d.parent_signed_on) out.push("The parent hasn't signed the agreement.");
  if (d.takes_sim && !d.sim_removed) out.push("The device takes a SIM card, and nobody has recorded that it is out.");
  const term = await currentTerm(db);
  if (!term) out.push("No current term is set. Add one in Settings.");
  else if (!(await one(db, "select 1 from class_permission where term_id=$1 and type_code=$2 and class_level=$3", [term.id, d.type_code, d.class_level])))
    out.push(`The school hasn't allowed a ${d.type_label.toLowerCase()} for ${d.class_level} in ${termName(term)}. Set this in Settings.`);
  if ((await getSettings(db)).second_person === "yes" && d.applied_by === actor.id) out.push("You entered this application, so someone else must approve it.");
  return out;
}

export async function approveDevice(actor: Actor, id: string) {
  need(actor, "device.decide");
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    if (d.status !== "pending") throw new RuleError("This application has already been decided.");
    const blockers = await approvalBlockers(db, d, actor);
    if (blockers.length) throw new RuleError(blockers.join(" "));
    const [tag] = await nextTags(db, d.type_code, 1);
    const term = await currentTerm(db);
    await db.query("update device set status='approved', tag=$2, decided_by=$3, decided_at=now(), confirmed_term_id=$4, updated_at=now() where id=$1", [id, tag, actor.id, term!.id]);
    await audit(db, actor, { action: "device.approved", entity: "device", id, detail: tag });
    return tag!;
  });
}

export async function rejectDevice(actor: Actor, id: string, input: unknown) {
  need(actor, "device.decide");
  const { reason } = Reason.parse(input);
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    if (d.status !== "pending") throw new RuleError("This application has already been decided.");
    await db.query("update device set status='rejected', status_reason=$2, decided_by=$3, decided_at=now(), updated_at=now() where id=$1", [id, reason, actor.id]);
    await audit(db, actor, { action: "device.rejected", entity: "device", id });
  });
}

/** Changes facts about a learner's device. Moving it to another learner is not an edit: that needs a new registration. */
export async function editDevice(actor: Actor, id: string, input: unknown) {
  need(actor, "device.edit");
  const v = DeviceEdit.parse(input);
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    if (d.kind !== "learner" || !["pending", "approved", "suspended"].includes(d.status)) throw new RuleError("This record can't be edited.");
    if (!v.serial && !v.identifying_mark) throw new RuleError("Enter the serial number, or an identifying mark if there is none.", "serial");
    if (d.status !== "pending" && (!v.student_signed_on || !v.parent_signed_on)) throw new RuleError("An approved device must keep both signature dates.", "student_signed_on");
    if (d.status !== "pending" && v.takes_sim && !v.sim_removed) throw new RuleError("An approved device can't hold a SIM card. Suspend it instead.", "sim_removed");
    const old = d as unknown as Record<string, unknown>;
    const fields = Object.keys(v).filter((k) => (old[k] ?? undefined) !== (v as Record<string, unknown>)[k]);
    await unique(db.query(`update device set make=$2, model=$3, serial=$4, identifying_mark=$5, mac_address=$6, takes_sim=$7, sim_removed=$8, student_signed_on=$9, parent_signed_on=$10, storage_slot=$11, updated_at=now() where id=$1`,
      [id, v.make, v.model, v.serial, v.identifying_mark, v.mac_address, v.takes_sim, v.sim_removed, v.student_signed_on, v.parent_signed_on, v.storage_slot]), SERIAL_TAKEN);
    if (fields.length) await audit(db, actor, { action: "device.edited", entity: "device", id, fields });
  });
}

export async function setDeviceStatus(actor: Actor, id: string, to: "suspended" | "approved" | "removed", input: unknown) {
  need(actor, "device.decide");
  const { reason } = Reason.parse(input);
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    const ok = to === "suspended" ? d.status === "approved" : to === "approved" ? d.status === "suspended" : ["approved", "suspended"].includes(d.status);
    if (!ok) throw new RuleError("That change doesn't fit the device's present status.");
    if (to === "removed" && ["storage", "in_use", "held"].includes(d.custody)) throw new RuleError("The school still has this device. Send it home or return it first.");
    await db.query("update device set status=$2, status_reason=$3, updated_at=now() where id=$1", [id, to, reason]);
    await audit(db, actor, { action: `device.${to === "approved" ? "restored" : to}`, entity: "device", id, detail: d.tag ?? undefined });
  });
}

/** Registered devices are re-confirmed at the start of each term. */
export async function confirmForTerm(actor: Actor, id: string) {
  need(actor, "device.decide");
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    const term = await currentTerm(db);
    if (!term) throw new RuleError("No current term is set. Add one in Settings.");
    if (d.status !== "approved" || d.kind !== "learner") throw new RuleError("Only an approved learner device can be re-confirmed.");
    if (d.confirmed_term_id === term.id) throw new RuleError("This device is already confirmed for this term.");
    if (!(await one(db, "select 1 from class_permission where term_id=$1 and type_code=$2 and class_level=$3", [term.id, d.type_code, d.class_level])))
      throw new RuleError(`The school hasn't allowed a ${d.type_label.toLowerCase()} for ${d.class_level} in ${termName(term)}. Set this in Settings.`);
    await db.query("update device set confirmed_term_id=$2, updated_at=now() where id=$1", [id, term.id]);
    await audit(db, actor, { action: "device.confirmed", entity: "device", id, detail: termName(term) });
  });
}

/** The Principal decides exceptions, such as a watch that stays with the learner. The medical reason is never recorded. */
export async function setException(actor: Actor, id: string, text: string | undefined) {
  need(actor, "device.exception");
  const value = text?.trim() || null;
  if (value && value.length > 200) throw new RuleError("Keep this under 200 characters.", "exception_text");
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    if (d.kind !== "learner" || d.status !== "approved") throw new RuleError("Only an approved learner device can have an exception.");
    await db.query("update device set exception_text=$2, exception_by=$3, updated_at=now() where id=$1", [id, value, value ? actor.id : null]);
    await audit(db, actor, { action: value ? "device.exception_set" : "device.exception_ended", entity: "device", id });
  });
}

export async function addEquipment(actor: Actor, input: unknown) {
  need(actor, "equipment.edit");
  const v = EquipmentInput.parse(input);
  const count = v.serials.length || v.quantity || 1;
  if (count > 200) throw new RuleError("Add at most 200 at once.", "serials");
  if (v.serials.length && v.quantity && v.quantity !== v.serials.length) throw new RuleError(`You listed ${v.serials.length} serial numbers but asked for ${v.quantity}. Make them match, or leave the number empty.`, "quantity");
  return tx(async (db) => {
    const type = await one<{ kind: string }>(db, "select kind from device_type where code=$1 and active", [v.type_code]);
    if (type?.kind !== "equipment") throw new RuleError("Choose a type of school equipment.", "type_code");
    const tags = await nextTags(db, v.type_code, count);
    for (const [i, tag] of tags.entries()) {
      const r = await unique(one<{ id: string }>(db, `insert into device (tag,type_code,kind,owner,make,model,serial,location,responsible,condition,status,custody,applied_by,decided_by,decided_at)
        values ($1,$2,'equipment','school',$3,$4,$5,$6,$7,$8,'approved','on_site',$9,$9,now()) returning id`,
        [tag, v.type_code, v.make, v.model, v.serials[i], v.location, v.responsible, v.condition, actor.id]),
        { one_live_serial: [`Serial number ${v.serials[i]} is already in the register, or is listed twice. Nothing was added.`, "serials"] });
      await audit(db, actor, { action: "equipment.added", entity: "device", id: r!.id, detail: tag });
    }
    return tags;
  });
}

export async function editEquipment(actor: Actor, id: string, input: unknown) {
  need(actor, "equipment.edit");
  const v = EquipmentEdit.parse(input);
  return tx(async (db) => {
    const d = await lockDevice(db, id);
    if (d.kind !== "equipment" || d.status === "removed") throw new RuleError("This record can't be edited.");
    const old = d as unknown as Record<string, unknown>;
    const fields = Object.keys(v).filter((k) => (old[k] ?? undefined) !== (v as Record<string, unknown>)[k]);
    await unique(db.query("update device set make=$2, model=$3, serial=$4, location=$5, responsible=$6, condition=$7, updated_at=now() where id=$1",
      [id, v.make, v.model, v.serial, v.location, v.responsible, v.condition]), SERIAL_TAKEN);
    if (fields.length) await audit(db, actor, { action: "equipment.edited", entity: "device", id, fields, detail: fields.includes("condition") ? `${d.condition} to ${v.condition}` : undefined });
  });
}

/** Finds one device by its tag or its serial number, however either was typed. */
export async function lookup(actor: Actor, text: string): Promise<DeviceRow | undefined> {
  need(actor, "device.lookup");
  const bare = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!bare) return;
  return one<DeviceRow>(pool, `${DEVICE_SQL} where d.tag = $1 or (d.serial_key = $2 and d.status <> 'rejected')
    order by (d.tag = $1) desc nulls last, (d.status in ('approved','suspended','pending')) desc, d.applied_at desc limit 1`, [readTag(text), bare]);
}

export async function getDevice(actor: Actor, id: string) {
  need(actor, "device.lookup");
  const d = await one<DeviceRow>(pool, `${DEVICE_SQL} where d.id=$1`, [id]);
  if (d && !d.tag && !can(actor, "register.view") && d.applied_by !== actor.id) throw new NotAllowed("Only the person who entered this application and the office can open it.");
  return d;
}

export type DeviceFilter = { kind: "learner" | "equipment"; q?: string; type?: string; status?: string; class_level?: string; custody?: string; condition?: string; unconfirmed?: boolean };
export async function listDevices(actor: Actor, f: DeviceFilter, limit = 300) {
  need(actor, "register.view");
  const like = f.q ? `%${f.q.trim().replace(/[%_\\]/g, "\\$&")}%` : null;
  return rows<DeviceRow>(pool, `${DEVICE_SQL} where d.kind=$1
    and ($2::text is null or d.tag ilike $2 or d.serial ilike $2 or d.make ilike $2 or d.model ilike $2 or l.full_name ilike $2 or d.location ilike $2)
    and ($3::text is null or d.type_code=$3) and (case when $4::text is null then d.status in ('pending','approved','suspended') else d.status=$4 end)
    and ($5::text is null or l.class_level=$5) and ($6::text is null or d.custody=$6) and ($7::text is null or d.condition=$7)
    and (not $8::boolean or (d.status='approved' and d.confirmed_term_id is distinct from (select id from term where is_current)))
    order by (d.status='pending') desc, d.tag nulls first, d.applied_at limit $9`,
    [f.kind, like, f.type ?? null, f.status ?? null, f.class_level ?? null, f.custody ?? null, f.condition ?? null, f.unconfirmed ?? false, limit]);
}

export type HistoryLine = { at: Date; what: string; who: string | null; note: string | null };
export async function deviceHistory(actor: Actor, id: string): Promise<HistoryLine[]> {
  if (!can(actor, "register.view") && !can(actor, "storage.move")) return [];
  return rows<HistoryLine>(pool, `
    select a.at, a.action as what, u.name as who, concat_ws(', ', a.detail, array_to_string(a.fields, ', ')) as note
      from audit_log a left join "user" u on u.id=a.actor_id where a.entity='device' and a.entity_id=$1::text and a.action not like 'storage.%'
    union all
    select m.at, 'storage.' || m.reason, u.name, concat_ws(', ', p.name, 'request ' || r.number, m.note)
      from movement m left join "user" u on u.id=m.staff_id left join place p on p.id=m.place_id left join use_request r on r.id=m.request_id where m.device_id=$1::uuid
    order by 1 desc limit 100`, [id]);
}

export const learnerTypes = () => rows<{ code: string; label: string }>(pool, "select code,label from device_type where kind='learner' and active order by sort");
export const equipmentTypes = () => rows<{ code: string; label: string }>(pool, "select code,label from device_type where kind='equipment' and active order by sort");
