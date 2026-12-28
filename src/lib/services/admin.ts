import { createHash, randomInt } from "node:crypto";
import { audit } from "../audit";
import { auth, PASSWORD_MIN } from "../auth";
import { one, pool, rows, tx } from "../db";
import { RuleError } from "../errors";
import { need, ROLES, type Actor, type Role } from "../permissions";
import { CLASSES, DecisionInput, PlaceInput, StaffInput, TermInput } from "../schemas";
import { SETTINGS, type SettingKey } from "../settings";
import { unique, type Term } from "./core";

// ---- the school's decisions ----

export async function decide(actor: Actor, key: string, input: unknown) {
  need(actor, "settings.edit");
  if (!(key in SETTINGS)) throw new RuleError("There is no such decision.");
  const def = SETTINGS[key as SettingKey];
  const v = DecisionInput.parse(input);
  const value = def.schema.safeParse(v.value);
  if (!value.success) throw new RuleError(value.error.issues[0]!.message, "value");
  return tx(async (db) => {
    await db.query(`insert into setting (key,value,decided_by,decided_on,updated_by) values ($1,$2,$3,$4,$5)
      on conflict (key) do update set value=$2, decided_by=$3, decided_on=$4, updated_by=$5, updated_at=now()`, [key, JSON.stringify(value.data), v.decided_by, v.decided_on, actor.id]);
    await audit(db, actor, { action: "decision.recorded", entity: "setting", id: key, detail: `${String(value.data).slice(0, 200)}` });
  });
}
export async function undecide(actor: Actor, key: string) {
  need(actor, "settings.edit");
  return tx(async (db) => {
    const r = await rows(db, "delete from setting where key=$1 returning key", [key]);
    if (r.length) await audit(db, actor, { action: "decision.withdrawn", entity: "setting", id: key });
  });
}
export const decisionRecords = () => rows<{ key: SettingKey; value: string | number; decided_by: string; decided_on: string }>(pool, "select key,value,decided_by,decided_on from setting");

export async function addTerm(actor: Actor, input: unknown) {
  need(actor, "settings.edit");
  const v = TermInput.parse(input);
  return tx(async (db) => {
    const r = await unique(one<{ id: string }>(db, "insert into term (year,number,starts_on,ends_on) values ($1,$2,$3,$4) returning id", [v.year, v.number, v.starts_on, v.ends_on]), { term_year_number_key: ["That term is already there."] });
    await audit(db, actor, { action: "term.added", entity: "term", id: r!.id, detail: `Term ${v.number}, ${v.year}` });
    return r!.id;
  });
}
export async function startTerm(actor: Actor, id: string) {
  need(actor, "settings.edit");
  return tx(async (db) => {
    const t = await one<Term>(db, "select * from term where id=$1", [id]);
    if (!t) throw new RuleError("That term doesn't exist.");
    await db.query("update term set is_current=false where is_current");
    await db.query("update term set is_current=true where id=$1", [id]);
    await audit(db, actor, { action: "term.started", entity: "term", id, detail: `Term ${t.number}, ${t.year}` });
  });
}
export const listTerms = () => rows<Term>(pool, "select * from term order by year desc, number desc");

/** The whole table for one term is saved at once. */
export async function setClassPermissions(actor: Actor, termId: string, allowed: string[]) {
  need(actor, "settings.edit");
  return tx(async (db) => {
    const types = new Set((await rows<{ code: string }>(db, "select code from device_type where kind='learner'")).map((t) => t.code));
    const pairs = [...new Set(allowed)].map((a) => a.split(":") as [string, string]);
    if (pairs.some(([t, c]) => !types.has(t) || !(CLASSES as readonly string[]).includes(c))) throw new RuleError("That isn't a device type and class.");
    if (!(await one(db, "select 1 from term where id=$1 for update", [termId]))) throw new RuleError("That term doesn't exist.");
    await db.query("delete from class_permission where term_id=$1", [termId]);
    for (const [t, c] of pairs) await db.query("insert into class_permission values ($1,$2,$3)", [termId, t, c]);
    await audit(db, actor, { action: "classes.allowed", entity: "term", id: termId, detail: pairs.map((p) => p.join(" ")).join(", ") || "none" });
  });
}
export const classPermissions = async (termId: string) => new Set((await rows<{ k: string }>(pool, "select type_code||':'||class_level k from class_permission where term_id=$1", [termId])).map((r) => r.k));

export async function savePlace(actor: Actor, id: string | null, input: unknown) {
  need(actor, "settings.edit");
  const v = PlaceInput.parse(input);
  return tx(async (db) => {
    if (/dorm|toilet|bathroom|changing/i.test(v.name) && v.rule !== "never") throw new RuleError("Dormitories, bathrooms, toilets and changing rooms can never be approved.", "rule");
    const taken = { place_name_key: ["There is already a place with this name.", "name"] as [string, string] };
    if (id) await unique(db.query("update place set name=$2, zone=$3, rule=$4 where id=$1", [id, v.name, v.zone, v.rule]), taken);
    else await unique(db.query("insert into place (name,zone,rule) values ($1,$2,$3)", [v.name, v.zone, v.rule]), taken);
    await audit(db, actor, { action: id ? "place.changed" : "place.added", entity: "place", id, detail: `${v.name}: ${v.zone.replace("_", " ")}, ${v.rule.replace("_", " ")}` });
  });
}

// ---- staff accounts ----

export type Staff = { id: string; name: string; email: string; role: Role; banned: boolean | null; mustChangePassword: boolean; last_seen: Date | null };
export async function listStaff(actor: Actor) {
  need(actor, "staff.edit");
  return rows<Staff>(pool, `select u.id,u.name,u.email,u.role,u.banned,u."mustChangePassword",(select max(s."updatedAt") from session s where s."userId"=u.id) last_seen from "user" u order by u.banned nulls first, u.name`);
}
/** Easy to read aloud and copy by hand: no 0, O, 1, l or I. */
export function temporaryPassword() {
  const set = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => set[randomInt(set.length)]).join("")).join("-");
}
export async function createStaff(actor: Actor | null, input: unknown) {
  if (actor) need(actor, "staff.edit");
  const v = StaffInput.parse(input);
  const password = temporaryPassword();
  if (await one(pool, `select 1 from "user" where email=$1`, [v.email])) throw new RuleError("Someone already has an account with this email.", "email");
  const { user } = await auth.api.createUser({ body: { email: v.email, name: v.name, password, role: v.role as never, data: { mustChangePassword: true } } });
  await audit(pool, actor, { action: "staff.added", entity: "staff", id: user.id, detail: ROLES[v.role] });
  return { id: user.id, password };
}
const signOutEverywhere = (id: string) => pool.query(`delete from session where "userId"=$1`, [id]);

async function target(actor: Actor, id: string) {
  need(actor, "staff.edit");
  if (id === actor.id) throw new RuleError("You can't change your own role or switch off your own account.");
  const s = await one<Staff>(pool, `select * from "user" where id=$1`, [id]);
  if (!s) throw new RuleError("That account doesn't exist.");
  return s;
}
export async function setRole(actor: Actor, id: string, role: string) {
  await target(actor, id);
  if (!(role in ROLES)) throw new RuleError("Choose a role.", "role");
  await pool.query(`update "user" set role=$2, "updatedAt"=now() where id=$1`, [id, role]);
  await signOutEverywhere(id);
  await audit(pool, actor, { action: "staff.role", entity: "staff", id, detail: ROLES[role as Role] });
}
export async function setActive(actor: Actor, id: string, active: boolean) {
  await target(actor, id);
  await pool.query(`update "user" set banned=$2, "updatedAt"=now() where id=$1`, [id, !active]);
  await signOutEverywhere(id);
  await audit(pool, actor, { action: active ? "staff.switched_on" : "staff.switched_off", entity: "staff", id });
}
async function storePassword(id: string, password: string, mustChange: boolean) {
  const hash = await (await auth.$context).password.hash(password);
  await pool.query(`update account set password=$2, "updatedAt"=now() where "userId"=$1 and "providerId"='credential'`, [id, hash]);
  await pool.query(`update "user" set "mustChangePassword"=$2 where id=$1`, [id, mustChange]);
}
export async function resetPassword(actor: Actor, id: string) {
  await target(actor, id);
  const password = temporaryPassword();
  await storePassword(id, password, true);
  await signOutEverywhere(id);
  await audit(pool, actor, { action: "staff.password_reset", entity: "staff", id });
  return password;
}
export async function changeOwnPassword(actor: Actor, current: string, next: string) {
  if (next.length < PASSWORD_MIN) throw new RuleError(`Use at least ${PASSWORD_MIN} characters.`, "next");
  if (next.length > 128) throw new RuleError("Use at most 128 characters.", "next");
  if (next === current) throw new RuleError("Choose a password that is different from the present one.", "next");
  const a = await one<{ password: string }>(pool, `select password from account where "userId"=$1 and "providerId"='credential'`, [actor.id]);
  if (!a || !(await (await auth.$context).password.verify({ hash: a.password, password: current }))) throw new RuleError("The present password isn't right.", "current");
  await storePassword(actor.id, next, false);
  await signOutEverywhere(actor.id);
  await audit(pool, actor, { action: "staff.password_changed", entity: "staff", id: actor.id });
}

// ---- sign-in limits (D-010) ----

const hash = (s: string) => createHash("sha256").update(s.trim().toLowerCase()).digest("hex");
export const LIMITS = { email: 5, address: 40, minutes: 15 };
export async function checkSignInLimit(email: string, address: string) {
  const n = await one<{ e: number; a: number }>(pool, `select count(*) filter (where who=$1) e, count(*) filter (where who=$2) a from login_attempt where who in ($1,$2) and at > now() - make_interval(mins => $3)`, [hash(`e:${email}`), hash(`a:${address}`), LIMITS.minutes]);
  if (n!.e >= LIMITS.email || n!.a >= LIMITS.address) throw new RuleError(`Too many tries. Wait ${LIMITS.minutes} minutes, or ask the Digital Manager to reset the password.`);
}
export async function noteFailedSignIn(email: string, address: string) {
  await pool.query("insert into login_attempt (who) values ($1),($2)", [hash(`e:${email}`), hash(`a:${address}`)]);
  await pool.query("delete from login_attempt where at < now() - interval '1 day'");
}
export const clearFailedSignIns = (email: string) => pool.query("delete from login_attempt where who=$1", [hash(`e:${email}`)]);
