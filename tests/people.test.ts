import writeExcelFile from "write-excel-file/node";
import { readSheet } from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "@/lib/db";
import { CAN, ROLES, type Actor, type Role } from "@/lib/permissions";
import { changeOwnPassword, checkSignInLimit, clearFailedSignIns, createStaff, decide, listStaff, noteFailedSignIn, resetPassword, savePlace, setActive, setRole, temporaryPassword, undecide } from "@/lib/services/admin";
import { holdItem, reportIncident } from "@/lib/services/cases";
import { handIn, handOut } from "@/lib/services/storage";
import { editLearner, eraseLearner, IMPORT_COLUMNS, importLearners, learnerLeft, listLearners, pickLearners, readyToErase } from "@/lib/services/learners";
import { auditTrail, dashboard, exportTable, EXPORTS, termReport, type ExportName } from "@/lib/services/reports";
import { auth } from "@/lib/auth";
import { getSettings, SETTINGS } from "@/lib/settings";
import { toLocal } from "@/lib/time";
import { currentTerm } from "@/lib/services/core";
import { clearSettings, crew, device, learner, registered, set, staff, term } from "./helpers";

let c: Record<Role, Actor>;
beforeAll(async () => { c = await crew(); await term(c.manager); });
beforeEach(clearSettings);
afterAll(() => pool.end());

describe("learners", () => {
  const file = async (rows: (string | number | null)[][]) => {
    const b = await writeExcelFile([[...IMPORT_COLUMNS], ...rows].map((r) => r.map((v) => (v == null ? null : { value: v, type: typeof v === "number" ? Number : String }))) as never).toBuffer();
    return new Uint8Array(b).buffer as ArrayBuffer;
  };
  it("imports a workbook, repairing phone numbers that lost their 0", async () => {
    expect(await importLearners(c.manager, await file([["IMP1", "Import One", "S1", "Red", "Day", "Parent A", 700000001], ["IMP2", "Import Two", "Senior 2", null, "Boarding", "Parent B", "+256700000002"]]))).toBe(2);
    const l = (await listLearners(c.manager, { q: "IMP" }));
    expect(l.map((x) => [x.class_level, x.residence, x.guardian_phone])).toEqual([["S1", "day", "0700000001"], ["S2", "boarding", "+256700000002"]]);
  });
  it("adds nobody if any row is wrong, and says which", async () => {
    const f = await file([["IMP3", "Good Row", "S1", null, "Day", "P", "0700000003"], ["IMP4", "Bad Class", "S9", null, "Day", "P", "0700000003"], ["IMP1", "Taken", "S1", null, "Day", "P", "0700000003"]]);
    await expect(importLearners(c.manager, f)).rejects.toThrow(/Nobody was added.*Row 3.*Row 4/);
    expect(await listLearners(c.manager, { q: "IMP3" })).toEqual([]);
  });
  it("refuses a file that isn't a workbook, or lacks headings", async () => {
    await expect(importLearners(c.manager, new TextEncoder().encode("hello").buffer as ArrayBuffer)).rejects.toThrow(/couldn't be read/);
    const b = await writeExcelFile([[{ value: "Name", type: String }]] as never).toBuffer();
    await expect(importLearners(c.manager, new Uint8Array(b).buffer as ArrayBuffer)).rejects.toThrow(/headings/);
  });
  it("a teacher can pick a learner, but gets no parent details and no list", async () => {
    await learner(c.manager);
    expect(Object.keys((await pickLearners(c.teacher))[0]!).sort()).toEqual(["admission_no", "class_level", "full_name", "id", "stream"]);
    await expect(listLearners(c.teacher, {})).rejects.toThrow(/can't do this/);
  });
  it("searching for % doesn't match everybody", async () => {
    expect(await listLearners(c.manager, { q: "%" })).toEqual([]);
  });
  it("the log of an edit names the fields only", async () => {
    const id = await learner(c.manager, { full_name: "Before Name" });
    await editLearner(c.manager, id, { admission_no: `Z${Date.now()}`, full_name: "PRIVATE NAME", class_level: "S2", stream: "Blue", residence: "day", guardian_name: "PRIVATE PARENT", guardian_phone: "0711111111" });
    const { rows } = await pool.query("select * from audit_log where entity_id=$1", [id]);
    expect(rows.at(-1).fields).toEqual(expect.arrayContaining(["full_name", "guardian_name", "guardian_phone"]));
    expect(JSON.stringify(rows)).not.toMatch(/PRIVATE|0711111111/);
  });
  it("a learner who leaves: devices come off the register, then every personal detail can be erased", async () => {
    const l = await learner(c.manager, { full_name: "Zebra Quagga", guardian_name: "Okapi Quagga", guardian_phone: "0799999991" });
    const d = await registered(c.manager, l, { serial: "ERASEME1", identifying_mark: "Quagga initials" });
    await handIn(c.storage, d.id, { note: "left with cable" });
    await expect(learnerLeft(c.manager, l)).rejects.toThrow(/still has a device/);
    await handOut(c.storage, d.id, { reason: "going_home" });
    const i = await reportIncident(c.teacher, { type_code: "minor_misuse", tag: d.tag, occurred_at: toLocal(new Date(Date.now() - 60000)), description: "Quagga was playing a game" });
    const h = await holdItem(c.teacher, { item_kind: "accessory", learner_id: l, description: "Quagga earphones", reason: "Quagga had them on", level: "2" });
    await expect(eraseLearner(c.manager, l)).rejects.toThrow(/has left/);
    await learnerLeft(c.manager, l);
    expect(await device(d.id)).toMatchObject({ status: "removed" });
    await set(c.principal, "keep_days", "30");
    expect((await readyToErase(c.manager)).some((x) => x.id === l)).toBe(false);
    await set(c.principal, "keep_days", "0");
    expect((await readyToErase(c.manager)).some((x) => x.id === l)).toBe(true);
    await expect(eraseLearner(c.manager, l)).rejects.toThrow(/open case or an item/);
    const { closeIncident, returnItem } = await import("@/lib/services/cases");
    await closeIncident(c.dos, i.id, { outcome: "Spoke to Quagga" });
    await returnItem(c.storage, h.id, { returned_to: "Okapi Quagga", returned_relation: "parent" });
    await eraseLearner(c.manager, l);
    // Nothing personal is left in any table
    const tables = (await pool.query("select table_name from information_schema.tables where table_schema='public'")).rows.map((r) => r.table_name as string);
    for (const t of tables) {
      const { rows } = await pool.query(`select count(*)::int n from "${t}" x where x::text ~* 'quagga|zebra|0799999991|ERASEME1'`);
      expect([t, rows[0].n]).toEqual([t, 0]);
    }
    expect((await pool.query("select level, status from incident where id=$1", [i.id])).rows[0]).toEqual({ level: 1, status: "closed" });
  });
});

describe("staff accounts", () => {
  it("nobody can sign up, and a new account must change its password", async () => {
    await expect(auth.api.signUpEmail({ body: { email: "x@example.test", password: "a-long-password-1", name: "X" } })).rejects.toThrow();
    const s = await createStaff(c.manager, { name: "New Person", email: "New.Person@Example.test", role: "teacher" });
    expect(s.password).toMatch(/^([a-z2-9]{4}-){3}[a-z2-9]{4}$/);
    expect((await listStaff(c.manager)).find((x) => x.id === s.id)).toMatchObject({ email: "new.person@example.test", mustChangePassword: true, role: "teacher" });
    const actor: Actor = { id: s.id, name: "New Person", role: "teacher" };
    await expect(changeOwnPassword(actor, "wrong", "a-new-long-password")).rejects.toThrow(/isn't right/);
    await expect(changeOwnPassword(actor, s.password, "short")).rejects.toThrow(/12 characters/);
    await expect(changeOwnPassword(actor, s.password, s.password)).rejects.toThrow(/different/);
    await changeOwnPassword(actor, s.password, "a-new-long-password");
    expect((await auth.api.signInEmail({ body: { email: "new.person@example.test", password: "a-new-long-password" } })).user.id).toBe(s.id);
    await expect(auth.api.signInEmail({ body: { email: "new.person@example.test", password: s.password } })).rejects.toThrow();
  });
  it("switching an account off ends its sessions and stops sign-in", async () => {
    const s = await createStaff(c.manager, { name: "Leaver", email: "leaver@example.test", role: "storage" });
    await auth.api.signInEmail({ body: { email: "leaver@example.test", password: s.password } });
    await setActive(c.manager, s.id, false);
    expect((await pool.query(`select 1 from session where "userId"=$1`, [s.id])).rowCount).toBe(0);
    await expect(auth.api.signInEmail({ body: { email: "leaver@example.test", password: s.password } })).rejects.toThrow(/switched off/);
    await setActive(c.manager, s.id, true);
    const next = await resetPassword(c.manager, s.id);
    await auth.api.signInEmail({ body: { email: "leaver@example.test", password: next } });
  });
  it("only the manager touches accounts, and never their own role", async () => {
    const t = await staff("teacher");
    await expect(setRole(c.principal, t.id, "manager")).rejects.toThrow(/can't do this/);
    await expect(createStaff(c.teacher, { name: "a", email: "a@b.test", role: "manager" })).rejects.toThrow(/can't do this/);
    await expect(setRole(c.manager, c.manager.id, "teacher")).rejects.toThrow(/your own role/);
    await expect(setRole(c.manager, t.id, "admin")).rejects.toThrow(/Choose a role/);
    await setRole(c.manager, t.id, "storage");
  });
  it("five wrong tries lock that email, and forty lock the address", async () => {
    for (let i = 0; i < 5; i++) { await checkSignInLimit("a@x.test", "1.1.1.1"); await noteFailedSignIn("a@x.test", "1.1.1.1"); }
    await expect(checkSignInLimit("A@x.test ", "2.2.2.2")).rejects.toThrow(/Too many tries/);
    await checkSignInLimit("b@x.test", "1.1.1.1");
    await clearFailedSignIns("a@x.test");
    await checkSignInLimit("a@x.test", "2.2.2.2");
    for (let i = 0; i < 35; i++) await noteFailedSignIn(`n${i}@x.test`, "1.1.1.1");
    await expect(checkSignInLimit("fresh@x.test", "1.1.1.1")).rejects.toThrow(/Too many tries/);
    expect(JSON.stringify((await pool.query("select * from login_attempt")).rows)).not.toMatch(/x\.test|1\.1\.1\.1/);
  });
  it("temporary passwords don't repeat", () => {
    expect(new Set(Array.from({ length: 2000 }, temporaryPassword)).size).toBe(2000);
  });
});

describe("the school's decisions", () => {
  it("every decision starts as not decided, and says what happens meanwhile", async () => {
    expect(await getSettings(pool)).toEqual({});
    for (const s of Object.values(SETTINGS)) expect(s.meanwhile.length).toBeGreaterThan(10);
  });
  it("records who decided and when, checks the value, and can be withdrawn", async () => {
    await expect(decide(c.manager, "hand_in_by", { value: "7am", decided_by: "P", decided_on: "2026-12-01" })).rejects.toThrow(/16:30/);
    await expect(decide(c.manager, "liability", { value: "nobody", decided_by: "P", decided_on: "2026-12-01" })).rejects.toThrow();
    await expect(decide(c.manager, "hand_in_by", { value: "07:30", decided_on: "2026-12-01" })).rejects.toThrow(/who decided/);
    await expect(decide(c.teacher, "hand_in_by", { value: "07:30", decided_by: "P", decided_on: "2026-12-01" })).rejects.toThrow(/can't do this/);
    await set(c.principal, "hand_in_by", "07:30");
    expect(await getSettings(pool)).toEqual({ hand_in_by: "07:30" });
    await undecide(c.manager, "hand_in_by");
    expect(await getSettings(pool)).toEqual({});
  });
  it("a dormitory can't be turned into a permitted place", async () => {
    await expect(savePlace(c.manager, null, { name: "Girls' dormitory", zone: "lower", rule: "needs_approval" })).rejects.toThrow(/never be approved/);
  });
});

describe("reports and exports", () => {
  it("every export opens as a workbook with its headings, and is logged", async () => {
    await registered(c.manager, await learner(c.manager, { full_name: '=HYPERLINK("http://x","y")' }));
    for (const name of Object.keys(EXPORTS) as ExportName[]) {
      const { data, count } = await exportTable(c.principal, name);
      const sheet = await readSheet(data);
      expect([name, sheet.length]).toEqual([name, count + 1]);
      expect(String(sheet[0]![0]).length).toBeGreaterThan(1);
    }
    const log = await auditTrail(c.principal, { entity: "export" });
    expect(log.length).toBeGreaterThanOrEqual(6);
  });
  it("a typed formula stays text in the workbook", async () => {
    const { data } = await exportTable(c.manager, "register");
    const { unzipSync, strFromU8 } = await import("fflate");
    const files = unzipSync(new Uint8Array(data));
    const xml = Object.entries(files).filter(([n]) => n.includes("worksheets/")).map(([, v]) => strFromU8(v)).join("");
    expect(xml).not.toMatch(/<f[ >]/);
  });
  it("teachers, storage staff and the Director of Studies can't export", async () => {
    for (const r of ["teacher", "storage", "dos"] as const) await expect(exportTable(c[r], "register")).rejects.toThrow(/can't do this/);
    await expect(auditTrail(c.dos, {})).rejects.toThrow(/can't do this/);
  });
  it("the term report counts without names", async () => {
    const r = await termReport(c.principal, (await currentTerm(pool))!);
    expect(r.byClass.length).toBeGreaterThan(0);
    expect(JSON.stringify(r)).not.toMatch(/Learner \d|Parent \d/);
    expect(await dashboard(c.teacher)).toMatchObject({ out: 0 });
    await expect(termReport(c.teacher, (await currentTerm(pool))!)).rejects.toThrow(/can't do this/);
  });
  it("every permission names real roles", () => {
    for (const roles of Object.values(CAN)) for (const r of roles) expect(Object.keys(ROLES)).toContain(r);
  });
});
