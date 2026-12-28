import pg from "pg";
import { pool, one } from "@/lib/db";
import type { Actor, Role } from "@/lib/permissions";
import { createStaff, addTerm, startTerm, setClassPermissions, decide } from "@/lib/services/admin";
import { addLearner } from "@/lib/services/learners";
import { applyForDevice, approveDevice } from "@/lib/services/devices";
import type { SettingKey } from "@/lib/settings";

/** The login that owns the tables. The code under test never uses it. */
export const owner = new pg.Pool({ connectionString: process.env.OWNER_URL, max: 2 });

let n = 0;
const run = Math.random().toString(36).slice(2, 7); // test files share one database
let year = 2027;
export async function staff(role: Role): Promise<Actor> {
  const { id } = await createStaff(null, { email: `${role}${++n}-${run}@example.test`, name: `Test ${role} ${n}`, role });
  return { id, name: `Test ${role} ${n}`, role };
}
export async function crew() {
  const [manager, principal, dos, storage, teacher] = await Promise.all((["manager", "principal", "dos", "storage", "teacher"] as Role[]).map(staff));
  return { manager: manager!, principal: principal!, dos: dos!, storage: storage!, teacher: teacher! };
}
export async function term(actor: Actor, classes = ["S1", "S2", "S5"]) {
  const last = await one<{ y: number }>(pool, "select coalesce(max(year), 2027) y from term where year < 2090");
  year = last!.y + 1;
  const id = await addTerm(actor, { year, number: 1, starts_on: "2026-01-01", ends_on: "2027-12-31" });
  await startTerm(actor, id);
  await setClassPermissions(actor, id, ["tablet", "laptop", "smartwatch"].flatMap((t) => classes.map((c) => `${t}:${c}`)));
  return id;
}
export const learner = (actor: Actor, over: Record<string, unknown> = {}) => addLearner(actor, {
  admission_no: `T${run}${++n}`, full_name: `Learner ${n}`, class_level: "S2", stream: "Blue", residence: "day", guardian_name: `Parent ${n}`, guardian_phone: "0700 000 000", ...over });
export const application = (learner_id: string, over: Record<string, unknown> = {}) => ({
  learner_id, type_code: "tablet", owner: "family", make: "Samsung", model: "Tab A9", serial: `SN-${run}-${++n}-x`, student_signed_on: "2026-12-01", parent_signed_on: "2026-12-01", ...over });
export async function registered(actor: Actor, learnerId?: string, over: Record<string, unknown> = {}) {
  const id = await applyForDevice(actor, application(learnerId ?? (await learner(actor)), over));
  return { id, tag: await approveDevice(actor, id) };
}
export const set = (actor: Actor, key: SettingKey, value: string) => decide(actor, key, { value, decided_by: "The Principal", decided_on: "2026-12-01" });
export const clearSettings = () => pool.query("delete from setting");
export const device = (id: string) => one<Record<string, unknown>>(pool, "select * from device where id=$1", [id]);
export const audits = async (id: string) => (await pool.query("select action from audit_log where entity_id=$1 order by id", [id])).rows.map((r) => r.action as string);
export const placeId = async (name: string) => (await one<{ id: string }>(pool, "select id from place where name=$1", [name]))!.id;
