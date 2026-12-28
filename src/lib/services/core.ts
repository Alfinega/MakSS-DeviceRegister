import { one, type Db } from "../db";
import { RuleError } from "../errors";
import type { Settings } from "../settings";

export type DeviceRow = {
  id: string; tag: string | null; type_code: string; type_label: string; kind: "learner" | "equipment"; owner: "learner" | "family" | "school";
  learner_id: string | null; make: string; model: string; serial: string | null; identifying_mark: string | null; mac_address: string | null;
  takes_sim: boolean; sim_removed: boolean; student_signed_on: string | null; parent_signed_on: string | null;
  status: "pending" | "approved" | "rejected" | "suspended" | "removed"; status_reason: string | null;
  condition: "working" | "faulty" | "under_repair" | "unusable";
  custody: "home" | "storage" | "in_use" | "held" | "missing" | "on_site";
  location: string | null; responsible: string | null; storage_slot: string | null; exception_text: string | null; exception_by: string | null;
  confirmed_term_id: string | null; replaces_id: string | null; applied_by: string; applied_at: Date; decided_by: string | null; decided_at: Date | null;
  learner_name: string | null; class_level: string | null; stream: string | null; residence: "day" | "boarding" | null; learner_status: string | null; admission_no: string | null;
};
export const DEVICE_SQL = `
  select d.*, t.label as type_label, l.full_name as learner_name, l.class_level, l.stream, l.residence, l.status as learner_status, l.admission_no
  from device d join device_type t on t.code = d.type_code left join learner l on l.id = d.learner_id`;

/** Reads one device and holds it, so two people can't change it at the same moment. */
export async function lockDevice(db: Db, id: string): Promise<DeviceRow> {
  await db.query("select 1 from device where id = $1 for update", [id]);
  const d = await one<DeviceRow>(db, `${DEVICE_SQL} where d.id = $1`, [id]);
  if (!d) throw new RuleError("That device isn't in the register.");
  return d;
}

export type Term = { id: string; year: number; number: number; starts_on: string; ends_on: string; is_current: boolean };
export const currentTerm = (db: Db) => one<Term>(db, "select * from term where is_current");
export const termName = (t: Pick<Term, "year" | "number">) => `Term ${t.number}, ${t.year}`;

export type Place = { id: string; name: string; zone: "undecided" | "upper" | "lower" | "off_site"; rule: "permitted" | "needs_approval" | "never"; active: boolean };
/** What applies at a place once the school's decision on the upper campus is taken into account. */
export function placeRule(p: Pick<Place, "zone" | "rule">, s: Settings): Place["rule"] {
  return p.rule === "needs_approval" && p.zone === "upper" && s.upper_campus_use === "allowed" ? "permitted" : p.rule;
}

const PG_UNIQUE = "23505";
/** Turns a database "already exists" into words for the person at the desk. */
export async function unique<T>(work: Promise<T>, messages: Record<string, [string, string?]>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    const err = e as { code?: string; constraint?: string };
    const found = err.code === PG_UNIQUE && err.constraint ? messages[err.constraint] : undefined;
    if (found) throw new RuleError(found[0], found[1]);
    throw e;
  }
}

export const TAG_PREFIX = "MSS";
/** Reads a tag however it was typed or scanned: "mss-t0004", "T4" and "MSS T 0004" are all MSS-T0004. */
export function readTag(text: string): string {
  const q = text.trim().toUpperCase();
  const m = /^(?:MSS)?([A-Z]{1,3})0*(\d{1,6})$/.exec(q.replace(/[^A-Z0-9]/g, ""));
  return m ? `${TAG_PREFIX}-${m[1]}${m[2]!.padStart(4, "0")}` : q;
}
