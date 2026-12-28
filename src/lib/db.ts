import pg from "pg";
import { apiPool } from "./alffy-db";
import { env } from "./env";

pg.types.setTypeParser(1082, (v) => v); // keep a date as "2027-02-01", with no time zone attached
pg.types.setTypeParser(20, Number); // counts

const store = globalThis as unknown as { pool?: pg.Pool };
// Live, the database is behind the owner's database API, which knows this app by the identity Vercel signs for it. Anywhere else it is a plain connection.
export const pool = (store.pool ??= env.ALFFY_DB_URL ? apiPool({ url: env.ALFFY_DB_URL }) : new pg.Pool({ connectionString: env.DATABASE_URL, max: 10 }));

export type Db = { query: pg.Pool["query"] };

export async function rows<T>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}
export async function one<T>(db: Db, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(db, sql, params))[0];
}

/** Everything inside happens, or none of it does. */
export async function tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client as unknown as Db);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
