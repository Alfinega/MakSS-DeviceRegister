import type { Db } from "./db";
import type { Actor } from "./permissions";

type Entry = { action: string; entity: string; id?: string | number | null; detail?: string; fields?: string[] };

/** Never put a person's details in `detail`: this log can't be edited, so they could never be erased (D-007). */
export async function audit(db: Db, actor: Actor | null, e: Entry) {
  await db.query(
    "insert into audit_log (actor_id, actor_role, action, entity, entity_id, detail, fields) values ($1,$2,$3,$4,$5,$6,$7)",
    [actor?.id ?? null, actor?.role ?? null, e.action, e.entity, e.id == null ? null : String(e.id), e.detail ?? null, e.fields ?? null],
  );
}
