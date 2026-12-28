import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "@/lib/db";
import type { Actor } from "@/lib/permissions";
import { applyForDevice, approveDevice, addEquipment, confirmForTerm, editDevice, getDevice, listDevices, lookup, rejectDevice, setDeviceStatus, setException, deviceHistory } from "@/lib/services/devices";
import { addTerm, startTerm } from "@/lib/services/admin";
import { application, audits, clearSettings, crew, device, learner, registered, set, term } from "./helpers";

let c: Record<"manager" | "principal" | "dos" | "storage" | "teacher", Actor>;
beforeAll(async () => { c = await crew(); await term(c.manager); });
beforeEach(clearSettings);
afterAll(() => pool.end());

describe("application and approval", () => {
  it("a teacher applies, the manager approves, and the device gets a tag", async () => {
    const id = await applyForDevice(c.teacher, application(await learner(c.manager)));
    expect(await device(id)).toMatchObject({ status: "pending", tag: null });
    const tag = await approveDevice(c.manager, id);
    expect(tag).toMatch(/^MSS-T\d{4}$/);
    expect(await audits(id)).toEqual(["device.applied", "device.approved"]);
  });
  it.each(["teacher", "storage", "dos"] as const)("a %s can't approve or reject", async (role) => {
    const id = await applyForDevice(c.teacher, application(await learner(c.manager)));
    await expect(approveDevice(c[role], id)).rejects.toThrow(/can't do this/);
    await expect(rejectDevice(c[role], id, { reason: "x" })).rejects.toThrow(/can't do this/);
  });
  it.each([
    ["no learner signature", { student_signed_on: undefined }, /learner hasn't signed/],
    ["no parent signature", { parent_signed_on: undefined }, /parent hasn't signed/],
    ["a SIM card not confirmed out", { takes_sim: true }, /SIM card/],
  ])("%s stops approval", async (_n, over, message) => {
    const id = await applyForDevice(c.manager, application(await learner(c.manager), over));
    await expect(approveDevice(c.manager, id)).rejects.toThrow(message);
    expect((await device(id))!.status).toBe("pending");
  });
  it("a class the school hasn't allowed stops approval", async () => {
    const id = await applyForDevice(c.manager, application(await learner(c.manager, { class_level: "S4" })));
    await expect(approveDevice(c.manager, id)).rejects.toThrow(/hasn't allowed a tablet for S4/);
  });
  it("phones and equipment can't be registered for a learner", async () => {
    const l = await learner(c.manager);
    await expect(applyForDevice(c.manager, application(l, { type_code: "projector" }))).rejects.toThrow(/tablet, laptop or smartwatch/);
    await expect(applyForDevice(c.manager, application(l, { type_code: "mobile_phone" }))).rejects.toThrow(/tablet, laptop or smartwatch/);
  });
  it("needs a serial number or an identifying mark", async () => {
    const l = await learner(c.manager);
    await expect(applyForDevice(c.manager, application(l, { serial: undefined }))).rejects.toThrow(/serial number, or an identifying mark/);
    await applyForDevice(c.manager, application(l, { serial: undefined, identifying_mark: "Blue sticker on the back" }));
  });
  it("the same serial can't be live twice, however it is typed, but can return after rejection", async () => {
    const l = await learner(c.manager);
    const id = await applyForDevice(c.manager, application(l, { serial: "R9X-88 71" }));
    await expect(applyForDevice(c.manager, application(l, { serial: "r9x8871" }))).rejects.toThrow(/already in the register/);
    await rejectDevice(c.manager, id, { reason: "Wrong form" });
    await applyForDevice(c.manager, application(l, { serial: "R9X8871" }));
  });
  it("the school can ask for a second person", async () => {
    const id = await applyForDevice(c.manager, application(await learner(c.manager)));
    await set(c.principal, "second_person", "yes");
    await expect(approveDevice(c.manager, id)).rejects.toThrow(/someone else must approve/);
    await approveDevice(c.principal, id);
  });
  it("two people approving at once give one tag, and ten at once give ten different tags", async () => {
    const id = await applyForDevice(c.manager, application(await learner(c.manager)));
    const both = await Promise.allSettled([approveDevice(c.manager, id), approveDevice(c.principal, id)]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const ids = [];
    for (let i = 0; i < 10; i++) ids.push(await applyForDevice(c.manager, application(await learner(c.manager))));
    expect(new Set(await Promise.all(ids.map((i) => approveDevice(c.manager, i)))).size).toBe(10);
  });
  it("the database itself refuses an approved device with no signatures", async () => {
    const id = await applyForDevice(c.manager, application(await learner(c.manager), { parent_signed_on: undefined }));
    await expect(pool.query("update device set status='approved', tag='MSS-T9999' where id=$1", [id])).rejects.toThrow(/check constraint/);
  });
});

describe("after approval", () => {
  it("is found by tag or serial however it is typed", async () => {
    const { id, tag } = await registered(c.manager, undefined, { serial: "ABC-123-zz" });
    const digits = tag.slice(-4);
    for (const q of [tag, tag.toLowerCase(), `mss t ${digits}`, `T${Number(digits)}`, "abc123ZZ", " ABC-123-ZZ "]) expect((await lookup(c.teacher, q))?.id).toBe(id);
    expect(await lookup(c.teacher, "MSS-T9998")).toBeUndefined();
    expect(await lookup(c.teacher, "' or 1=1 --")).toBeUndefined();
  });
  it("an approved device keeps its signatures and stays without a SIM card", async () => {
    const { id } = await registered(c.manager);
    const base = { make: "Samsung", model: "Tab", serial: `E${Date.now()}`, student_signed_on: "2026-12-01", parent_signed_on: "2026-12-01" };
    await expect(editDevice(c.manager, id, { ...base, parent_signed_on: undefined })).rejects.toThrow(/both signature dates/);
    await expect(editDevice(c.manager, id, { ...base, takes_sim: true })).rejects.toThrow(/SIM card/);
    await expect(editDevice(c.teacher, id, base)).rejects.toThrow(/can't do this/);
    await editDevice(c.manager, id, { ...base, model: "Tab S9" });
    expect(await device(id)).toMatchObject({ model: "Tab S9" });
  });
  it("the audit log names changed fields but never the values", async () => {
    const { id } = await registered(c.manager);
    await editDevice(c.manager, id, { make: "Lenovo", model: "SECRETMODEL", serial: "SECRETSERIAL", student_signed_on: "2026-12-01", parent_signed_on: "2026-12-01" });
    const { rows } = await pool.query("select * from audit_log where entity_id=$1", [id]);
    expect(rows.at(-1).fields).toEqual(expect.arrayContaining(["make", "model", "serial"]));
    expect(JSON.stringify(rows)).not.toMatch(/SECRET/);
  });
  it("a new term asks for re-confirmation", async () => {
    const { id } = await registered(c.manager);
    await expect(confirmForTerm(c.manager, id)).rejects.toThrow(/already confirmed/);
    await term(c.manager);
    expect((await listDevices(c.manager, { kind: "learner", unconfirmed: true })).map((d) => d.id)).toContain(id);
    await confirmForTerm(c.manager, id);
    expect((await listDevices(c.manager, { kind: "learner", unconfirmed: true })).map((d) => d.id)).not.toContain(id);
  });
  it("a term where the class isn't allowed blocks re-confirmation", async () => {
    const { id } = await registered(c.manager);
    const t = await addTerm(c.manager, { year: 2099, number: 3, starts_on: "2026-01-01", ends_on: "2027-12-31" });
    await startTerm(c.manager, t);
    await expect(confirmForTerm(c.manager, id)).rejects.toThrow(/hasn't allowed/);
    await term(c.manager);
  });
  it("suspends, restores and removes, each with a reason", async () => {
    const { id } = await registered(c.manager);
    await expect(setDeviceStatus(c.manager, id, "suspended", {})).rejects.toThrow(/reason/i);
    await setDeviceStatus(c.manager, id, "suspended", { reason: "Pending a case" });
    await setDeviceStatus(c.manager, id, "approved", { reason: "Case closed" });
    await setDeviceStatus(c.manager, id, "removed", { reason: "Sold" });
    await expect(setDeviceStatus(c.manager, id, "approved", { reason: "x" })).rejects.toThrow(/doesn't fit/);
  });
  it("only the Principal sets an exception", async () => {
    const { id } = await registered(c.manager, undefined, { type_code: "smartwatch" });
    await expect(setException(c.manager, id, "Stays with the learner")).rejects.toThrow(/can't do this/);
    await setException(c.principal, id, "Stays with the learner");
    expect(await device(id)).toMatchObject({ exception_text: "Stays with the learner" });
    await setException(c.principal, id, "");
    expect(await device(id)).toMatchObject({ exception_text: null });
  });
  it("a teacher can't list the register, or open someone else's application", async () => {
    await expect(listDevices(c.teacher, { kind: "learner" })).rejects.toThrow(/can't do this/);
    const id = await applyForDevice(c.manager, application(await learner(c.manager)));
    await expect(getDevice(c.teacher, id)).rejects.toThrow(/Only the person/);
    const { id: mine } = await registered(c.manager);
    expect((await getDevice(c.teacher, mine))?.id).toBe(mine);
    expect(await deviceHistory(c.teacher, mine)).toEqual([]);
    expect((await deviceHistory(c.manager, mine)).map((h) => h.what)).toEqual(["device.approved", "device.applied"]);
  });
});

describe("school equipment", () => {
  it("adds many at once from a list of serial numbers, and all or none", async () => {
    const tags = await addEquipment(c.manager, { type_code: "computer", make: "Dell", model: "OptiPlex", location: "Computer laboratory", serials: "PC-A1\nPC-A2\n\nPC-A3" });
    expect(tags).toHaveLength(3);
    const before = (await listDevices(c.manager, { kind: "equipment" })).length;
    await expect(addEquipment(c.manager, { type_code: "computer", make: "Dell", model: "OptiPlex", location: "Lab", serials: "PC-B1\nPC-A2" })).rejects.toThrow(/PC-A2 is already in the register.*Nothing was added/);
    expect((await listDevices(c.manager, { kind: "equipment" })).length).toBe(before);
  });
  it("adds a number without serials, and refuses mismatches and learner types", async () => {
    expect(await addEquipment(c.manager, { type_code: "camera", make: "Hikvision", model: "Dome", location: "Gate", quantity: "12" })).toHaveLength(12);
    await expect(addEquipment(c.manager, { type_code: "camera", make: "H", model: "D", location: "Gate", quantity: "3", serials: "Q1" })).rejects.toThrow(/Make them match/);
    await expect(addEquipment(c.manager, { type_code: "tablet", make: "H", model: "D", location: "Gate" })).rejects.toThrow(/school equipment/);
    await expect(addEquipment(c.teacher, { type_code: "camera", make: "H", model: "D", location: "Gate" })).rejects.toThrow(/can't do this/);
  });
});
