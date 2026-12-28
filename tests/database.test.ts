import { getMigrations } from "better-auth/db/migration";
import { describe, expect, it } from "vitest";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { owner } from "./helpers";

const version = Number((await owner.query("show server_version_num")).rows[0].server_version_num);

describe("the database", () => {
  it.skipIf(version < 110000)("has the tables Better Auth expects (its tool can't read version 10)", async () => {
    const { toBeCreated, toBeAdded } = await getMigrations({ ...auth.options, database: owner });
    expect([toBeCreated, toBeAdded]).toEqual([[], []]);
  });
  it("the app's login can't make, change, empty or drop a table, or read how the tables were made", async () => {
    for (const sql of ["create table x (a int)", "alter table device add x int", "drop table setting", "truncate device", "drop trigger audit_append_only on audit_log", "alter table audit_log disable trigger all", "select * from schema_step", 'delete from "user"', "delete from device", "delete from learner", "update audit_log set action='x'"])
      await expect(pool.query(sql), sql).rejects.toThrow(/permission denied|must be owner|not allowed/);
  });
});
