import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "@/lib/db";
import type { Actor } from "@/lib/permissions";
import { applyForDevice, setDeviceStatus, setException } from "@/lib/services/devices";
import { askForUse, cancelUse, decideUse, devicesOut, handIn, handOut, isLate, listRequests, requestsFor } from "@/lib/services/storage";
import { savePlace } from "@/lib/services/admin";
import { fromLocal, today, toLocal } from "@/lib/time";
import { application, clearSettings, crew, device, learner, placeId, registered, set, term, owner } from "./helpers";

let c: Record<"manager" | "principal" | "dos" | "storage" | "teacher", Actor>;
let library: string, classroom: string, dorm: string;
beforeAll(async () => {
  c = await crew(); await term(c.manager);
  [library, classroom, dorm] = await Promise.all([placeId("Library"), placeId("Classroom"), placeId("Dormitory")]);
});
beforeEach(clearSettings);
afterAll(() => pool.end());
const inHours = (h: number) => toLocal(new Date(Date.now() + h * 3600_000));
const stored = async (over = {}, l?: string) => { const d = await registered(c.manager, l, over); await handIn(c.storage, d.id); return d; };

describe("handing in and giving out", () => {
  it("goes in, out to the library, and back, and is recorded each time", async () => {
    const { id } = await registered(c.manager);
    await handIn(c.storage, id, { storage_slot: "B12" });
    expect(await device(id)).toMatchObject({ custody: "storage", storage_slot: "B12" });
    await handOut(c.storage, id, { reason: "permitted_place", place_id: library });
    expect(await device(id)).toMatchObject({ custody: "in_use" });
    expect((await devicesOut(c.storage)).find((d) => d.id === id)).toMatchObject({ place: "Library", late: false });
    await handIn(c.storage, id);
    expect(await device(id)).toMatchObject({ custody: "storage", storage_slot: "B12" });
    expect((await pool.query("select direction from movement where device_id=$1 order by id", [id])).rows.map((r) => r.direction)).toEqual(["in", "out", "in"]);
  });
  it("can't go in twice, or out when it isn't in", async () => {
    const { id } = await stored();
    await expect(handIn(c.storage, id)).rejects.toThrow(/already in storage/);
    await handOut(c.storage, id, { reason: "going_home" });
    await expect(handOut(c.storage, id, { reason: "going_home" })).rejects.toThrow(/isn't in storage/);
  });
  it("two desks giving out the same device at once: one succeeds", async () => {
    const { id } = await stored();
    const r = await Promise.allSettled([1, 2, 3].map(() => handOut(c.storage, id, { reason: "permitted_place", place_id: library })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
  it("a teacher and the Principal can't run the desk", async () => {
    const { id } = await registered(c.manager);
    await expect(handIn(c.teacher, id)).rejects.toThrow(/can't do this/);
    await expect(handIn(c.principal, id)).rejects.toThrow(/can't do this/);
  });
  it("an unapproved or removed device is refused", async () => {
    const id = await applyForDevice(c.manager, application(await learner(c.manager)));
    await expect(handIn(c.storage, id)).rejects.toThrow(/isn't approved yet/);
    const d = await registered(c.manager);
    await setDeviceStatus(c.manager, d.id, "removed", { reason: "Sold" });
    await expect(handIn(c.storage, d.id)).rejects.toThrow(/isn't registered now/);
  });
  it("a suspended device can come in and go home, but not out for use", async () => {
    const { id } = await stored();
    await setDeviceStatus(c.manager, id, "suspended", { reason: "Case" });
    await expect(handOut(c.storage, id, { reason: "permitted_place", place_id: library })).rejects.toThrow(/suspended/);
    await handOut(c.storage, id, { reason: "going_home" });
  });
  it("places outside the four need a request, and dormitories are never allowed", async () => {
    const { id } = await stored();
    await expect(handOut(c.storage, id, { reason: "permitted_place", place_id: classroom })).rejects.toThrow(/needs an approved request/);
    await expect(handOut(c.storage, id, { reason: "permitted_place", place_id: dorm })).rejects.toThrow(/never allowed/);
    await expect(handOut(c.storage, id, { reason: "permitted_place" })).rejects.toThrow(/Choose the place/);
  });
  it("the record of movements can't be changed or deleted, even in the database", async () => {
    await expect(pool.query("update movement set note='x'")).rejects.toThrow(/permission denied/);
    await expect(owner.query("update movement set note='x'")).rejects.toThrow(/append-only/);
    await expect(pool.query("delete from movement")).rejects.toThrow(/permission denied/);
    await expect(owner.query("delete from movement")).rejects.toThrow(/append-only/);
    await expect(pool.query("truncate movement")).rejects.toThrow(/permission denied|not allowed/);
    await expect(owner.query("truncate movement")).rejects.toThrow(/append-only/);
    await expect(pool.query("delete from audit_log")).rejects.toThrow(/permission denied/);
    await expect(owner.query("delete from audit_log")).rejects.toThrow(/append-only/);
  });
});

describe("the school's open decisions change what the desk does", () => {
  it("who may take a device home", async () => {
    const boarder = await learner(c.manager, { residence: "boarding" });
    const { id } = await stored({}, boarder);
    await expect(handOut(c.storage, id, { reason: "going_home" })).rejects.toThrow(/boards/);
    await set(c.principal, "take_home", "all");
    await handOut(c.storage, id, { reason: "going_home" });
    await handIn(c.storage, id);
    await set(c.principal, "take_home", "none");
    await expect(handOut(c.storage, id, { reason: "going_home" })).rejects.toThrow(/until the term ends/);
    await handOut(c.manager, id, { reason: "going_home" });
  });
  it("the time collection opens", async () => {
    const { id } = await stored();
    await set(c.principal, "collect_from", "16:30");
    const at = (t: string) => fromLocal(`${today()}T${t}`);
    await expect(handOut(c.storage, id, { reason: "going_home" }, at("16:29"))).rejects.toThrow(/opens at 16:30/);
    await handOut(c.storage, id, { reason: "going_home" }, at("16:30"));
  });
  it("a device not re-confirmed: warned by default, blocked if the school says so", async () => {
    const { id } = await stored();
    await term(c.manager);
    await handOut(c.storage, id, { reason: "permitted_place", place_id: library });
    await handIn(c.storage, id);
    await set(c.principal, "unconfirmed", "block");
    await expect(handOut(c.storage, id, { reason: "permitted_place", place_id: library })).rejects.toThrow(/re-confirmed/);
  });
  it("the upper campus: strict until the school says otherwise", async () => {
    await savePlace(c.manager, null, { name: "Upper campus garden", zone: "upper", rule: "needs_approval" });
    const garden = await placeId("Upper campus garden");
    const { id } = await stored();
    await expect(handOut(c.storage, id, { reason: "permitted_place", place_id: garden })).rejects.toThrow(/needs an approved request/);
    await set(c.principal, "upper_campus_use", "allowed");
    await handOut(c.storage, id, { reason: "permitted_place", place_id: garden });
  });
  it("when a device counts as late", () => {
    const at = (d: string, t: string) => fromLocal(`${d}T${t}`);
    const out = { since: at("2027-02-10", "14:00"), until: null };
    expect(isLate(out, {}, at("2027-02-10", "23:00"))).toBe(false);
    expect(isLate(out, {}, at("2027-02-11", "00:01"))).toBe(true);
    expect(isLate(out, { due_back_by: "17:00" }, at("2027-02-10", "17:00"))).toBe(false);
    expect(isLate(out, { due_back_by: "17:00" }, at("2027-02-10", "17:01"))).toBe(true);
    expect(isLate({ ...out, until: at("2027-02-12", "18:00") }, { due_back_by: "17:00" }, at("2027-02-11", "20:00"))).toBe(false);
  });
  it("a device with the Principal's exception isn't chased", async () => {
    const { id } = await stored({ type_code: "smartwatch" });
    await handOut(c.storage, id, { reason: "permitted_place", place_id: library });
    expect((await devicesOut(c.storage)).some((d) => d.id === id)).toBe(true);
    await setException(c.principal, id, "Stays with the learner");
    expect((await devicesOut(c.storage)).some((d) => d.id === id)).toBe(false);
  });
});

describe("requests to use devices elsewhere", () => {
  const ask = (tags: string, over = {}) => askForUse(c.teacher, { purpose: "Geography fieldwork", place_id: classroom, starts_at: inHours(0.5), ends_at: inHours(3), group_name: "S2 Blue", supervisor: "Test teacher", tags, ...over });
  const byNumber = async (n: number) => (await listRequests(c.manager)).find((r) => r.number === n)!;

  it("a teacher asks, the manager approves, and the desk can then give the device out", async () => {
    const a = await stored(), b = await stored();
    const r = await byNumber(await ask(`${a.tag}, ${a.tag.toLowerCase()}`));
    expect(r.tags).toEqual([a.tag]);
    const go = (id: string) => handOut(c.storage, id, { reason: "approved_use", request_id: r.id });
    await expect(go(a.id)).rejects.toThrow(/No approved request/);
    await decideUse(c.manager, r.id, "approved", {});
    await expect(go(b.id)).rejects.toThrow(/No approved request/);
    expect((await requestsFor(a.id)).map((x) => x.number)).toEqual([r.number]);
    await go(a.id);
    const out = (await devicesOut(c.storage)).find((d) => d.id === a.id)!;
    expect(out.place).toBe("Classroom");
    expect(out.until).toBeInstanceOf(Date);
  });
  it("an approval doesn't work before or after its time, or once cancelled", async () => {
    const a = await stored();
    const r = await byNumber(await ask(a.tag, { starts_at: inHours(48), ends_at: inHours(50) }));
    await decideUse(c.principal, r.id, "approved", {});
    const go = (h: number) => handOut(c.storage, a.id, { reason: "approved_use", request_id: r.id }, new Date(Date.now() + h * 3600_000));
    await expect(go(0)).rejects.toThrow(/No approved request/);
    await expect(go(51)).rejects.toThrow(/No approved request/);
    await cancelUse(c.teacher, r.id);
    await expect(go(49)).rejects.toThrow(/No approved request/);
  });
  it("teachers and storage staff can't approve, and a refusal needs a reason", async () => {
    const a = await registered(c.manager);
    const r = await byNumber(await ask(a.tag));
    await expect(decideUse(c.teacher, r.id, "approved", {})).rejects.toThrow(/can't do this/);
    await expect(decideUse(c.storage, r.id, "approved", {})).rejects.toThrow(/can't do this/);
    await expect(decideUse(c.manager, r.id, "declined", {})).rejects.toThrow(/reason/i);
    await decideUse(c.manager, r.id, "declined", { reason: "No supervisor" });
    await expect(decideUse(c.manager, r.id, "approved", {})).rejects.toThrow(/already been decided/);
  });
  it("dormitories can't even be asked for, and permitted places need no request", async () => {
    const a = await registered(c.manager);
    await expect(ask(a.tag, { place_id: dorm })).rejects.toThrow(/never be approved/);
    await expect(ask(a.tag, { place_id: library })).rejects.toThrow(/doesn't need a request/);
  });
  it("refuses unknown tags, the past, and an end before the start", async () => {
    const a = await registered(c.manager);
    await expect(ask(`${a.tag} MSS-T9797`)).rejects.toThrow(/MSS-T9797/);
    await expect(ask(a.tag, { starts_at: inHours(-2) })).rejects.toThrow(/before the activity/);
    await expect(ask(a.tag, { ends_at: inHours(0.1) })).rejects.toThrow(/after the start/);
  });
  it("a teacher sees only their own requests", async () => {
    const a = await registered(c.manager);
    const n = await ask(a.tag);
    expect((await listRequests(c.dos)).some((r) => r.number === n)).toBe(true);
    const other = { ...c.teacher, id: "someone-else" };
    expect((await listRequests(other)).length).toBe(0);
  });
});
