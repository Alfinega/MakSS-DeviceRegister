import { beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/lib/db";
import { env } from "@/lib/env";
import { firstManager, setupOpen } from "@/lib/services/setup";
import { owner, staff } from "./helpers";

const good = { code: "a-set-up-code-only-for-tests", name: "First Person", email: "First@Example.test", password: "three unrelated words", again: "three unrelated words" };
const people = async () => Number((await pool.query('select count(*) n from "user"')).rows[0].n);

describe("the first account", () => {
  beforeAll(async () => { await owner.query('delete from "user"'); });
  it("needs the set-up code, and says nothing more to a stranger", async () => {
    expect(await setupOpen()).toBe(true);
    await expect(firstManager({ ...good, code: "a-set-up-code-only-for-test" }, "9.9.9.1")).rejects.toThrow(/set-up code isn't right/);
    await expect(firstManager({ ...good, code: "" }, "9.9.9.1")).rejects.toThrow(/Enter the set-up code/);
    expect(await people()).toBe(0);
  });
  it("a stranger who keeps guessing is stopped, and the owner isn't", async () => {
    for (let i = 0; i < 5; i++) await firstManager({ ...good, code: `guess number ${i} of many guesses` }, "9.9.9.2").catch(() => {});
    await expect(firstManager(good, "9.9.9.2")).rejects.toThrow(/Too many tries/);
    expect(await people()).toBe(0);
  });
  it("refuses a short password, or two that differ", async () => {
    await expect(firstManager({ ...good, password: "short", again: "short" }, "9.9.9.3")).rejects.toThrow(/at least 12/);
    await expect(firstManager({ ...good, again: "three unrelated wards" }, "9.9.9.3")).rejects.toThrow(/don't match/);
  });
  it("two people at the same moment make one account", async () => {
    const r = await Promise.allSettled([firstManager(good, "9.9.9.4"), firstManager({ ...good, email: "second@example.test" }, "9.9.9.5")]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const list = (await pool.query('select role, "mustChangePassword" m from "user"')).rows;
    expect(list).toEqual([{ role: "manager", m: false }]);
  });
  it("stays shut afterwards, even with the right code and even if that account is switched off", async () => {
    await pool.query('update "user" set banned=true');
    expect(await setupOpen()).toBe(false);
    await expect(firstManager({ ...good, email: "third@example.test" }, "9.9.9.6")).rejects.toThrow(/already made/);
  });
  it("doesn't exist where no code is set", async () => {
    await owner.query('delete from "user"');
    const code = env.SETUP_CODE;
    env.SETUP_CODE = undefined;
    try { expect(await setupOpen()).toBe(false); await expect(firstManager(good, "9.9.9.7")).rejects.toThrow(/already made/); } finally { env.SETUP_CODE = code; }
    await staff("manager");
  });
});
