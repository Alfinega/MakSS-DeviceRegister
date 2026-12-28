import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "@/lib/db";
import type { Actor } from "@/lib/permissions";
import { askReview, closeIncident, decideReview, getIncident, holdItem, listHeld, listIncidents, moveLevel, noteIncident, releaseItem, reportIncident, returnItem, weekdaysBetween } from "@/lib/services/cases";
import { addEquipment, lookup } from "@/lib/services/devices";
import { handIn, handOut } from "@/lib/services/storage";
import { toLocal } from "@/lib/time";
import { clearSettings, crew, device, learner, placeId, registered, set, term } from "./helpers";

let c: Record<"manager" | "principal" | "dos" | "storage" | "teacher", Actor>;
beforeAll(async () => { c = await crew(); await term(c.manager); });
beforeEach(clearSettings);
afterAll(() => pool.end());
const at = () => toLocal(new Date(Date.now() - 60_000));
const report = (over: Record<string, unknown>, who = c.teacher) => reportIncident(who, { type_code: "outside_place", occurred_at: at(), description: "Seen in class", ...over });

describe("cases (11)", () => {
  it("a teacher reports; the level comes from the kind of case; other teachers can't open it", async () => {
    const { tag } = await registered(c.manager);
    const { id } = await report({ tag });
    expect(await getIncident(c.teacher, id)).toMatchObject({ level: 2, status: "open" });
    await expect(getIncident({ ...c.teacher, id: "other" }, id)).rejects.toThrow(/cases you reported/);
    expect((await listIncidents({ ...c.teacher, id: "other" })).length).toBe(0);
    expect((await listIncidents(c.dos)).some((i) => i.id === id)).toBe(true);
  });
  it("only the Principal moves a level, with a reason, and cyber crime never drops below 3", async () => {
    const l = await learner(c.manager);
    const { id } = await report({ type_code: "cyber_crime", learner_id: l });
    await expect(moveLevel(c.manager, id, { level: "3", reason: "x" })).rejects.toThrow(/can't do this/);
    await expect(moveLevel(c.principal, id, { level: "3" })).rejects.toThrow(/reason/i);
    await expect(moveLevel(c.principal, id, { level: "2", reason: "x" })).rejects.toThrow(/always level 3 or higher/);
    await moveLevel(c.principal, id, { level: "3", reason: "First time" });
    expect((await getIncident(c.principal, id))!.notes.at(-1)).toMatchObject({ kind: "level_change", old_level: 4, new_level: 3 });
  });
  it("only the Principal closes a level 3 or 4 case", async () => {
    const l = await learner(c.manager);
    const serious = await report({ type_code: "dormitory", learner_id: l });
    await expect(closeIncident(c.manager, serious.id, { outcome: "Done" })).rejects.toThrow(/Only the Principal/);
    await closeIncident(c.principal, serious.id, { outcome: "Parent met" });
    await expect(noteIncident(c.principal, serious.id, { body: "more" })).rejects.toThrow(/closed/);
    const minor = await report({ type_code: "minor_misuse", learner_id: l });
    await expect(closeIncident(c.teacher, minor.id, { outcome: "x" })).rejects.toThrow(/can't do this/);
    await closeIncident(c.dos, minor.id, { outcome: "Reminder" });
  });
  it("a lost device is marked missing, and is found when it is handed in", async () => {
    const { id, tag } = await registered(c.manager);
    await report({ type_code: "stolen", tag });
    expect(await device(id)).toMatchObject({ custody: "missing" });
    await handIn(c.storage, id);
    expect(await device(id)).toMatchObject({ custody: "storage" });
  });
  it("a fault on school equipment marks it faulty until the case is closed", async () => {
    const [tag] = await addEquipment(c.manager, { type_code: "projector", make: "Epson", model: "EB", location: "DIT room" });
    const { id } = await report({ type_code: "fault", tag });
    expect((await lookup(c.manager, tag!))?.condition).toBe("faulty");
    expect((await getIncident(c.manager, id))!.level).toBeNull();
    await closeIncident(c.manager, id, { outcome: "New lamp", condition: "working" });
    expect((await lookup(c.manager, tag!))?.condition).toBe("working");
    await expect(report({ type_code: "dormitory", tag })).rejects.toThrow(/School equipment can be/);
  });
  it("needs a device or a learner, and nothing in the future", async () => {
    await expect(report({})).rejects.toThrow(/device tag, or choose a learner/);
    await expect(report({ learner_id: await learner(c.manager), occurred_at: toLocal(new Date(Date.now() + 86400_000)) })).rejects.toThrow(/future/);
    const { tag } = await registered(c.manager);
    await expect(report({ tag, learner_id: await learner(c.manager) })).rejects.toThrow(/another learner/);
  });
});

describe("reviews", () => {
  it("the Director of Studies decides, but never on a case they reported", async () => {
    const l = await learner(c.manager);
    const { id } = await report({ learner_id: l }, c.dos);
    await askReview(c.manager, id, { body: "Parent asks for a review" });
    await expect(askReview(c.manager, id, { body: "again" })).rejects.toThrow(/already waiting/);
    await expect(decideReview(c.manager, id, { body: "x" })).rejects.toThrow(/can't do this/);
    await expect(decideReview(c.dos, id, { body: "x" })).rejects.toThrow(/someone else/);
    await decideReview(c.principal, id, { body: "Stands" });
    await expect(decideReview(c.principal, id, { body: "x" })).rejects.toThrow(/No review/);
  });
  it("a late request is kept and marked", async () => {
    const { id } = await report({ learner_id: await learner(c.manager) });
    await askReview(c.manager, id, { body: "Asks" }, new Date(Date.now() + 20 * 86400_000));
    expect((await getIncident(c.manager, id))!.notes.at(-1)!.body).toMatch(/after the 5 school days/);
  });
  it("counts weekdays", () => {
    expect(weekdaysBetween(new Date("2027-02-05T10:00Z"), new Date("2027-02-08T10:00Z"))).toBe(1); // Friday to Monday
    expect(weekdaysBetween(new Date("2027-02-01T10:00Z"), new Date("2027-02-08T10:00Z"))).toBe(5);
  });
});

describe("held items", () => {
  const hold = (over: Record<string, unknown>, who = c.teacher) => holdItem(who, { item_kind: "registered_device", description: "Black tablet", reason: "Used in class", level: "2", ...over });

  it("a held device can't go in or out of storage until it is returned", async () => {
    const { id, tag } = await registered(c.manager);
    await handIn(c.storage, id);
    const h = await hold({ tag });
    await expect(handOut(c.storage, id, { reason: "permitted_place", place_id: await placeId("Library") })).rejects.toThrow(/holding this device/);
    await expect(hold({ tag })).rejects.toThrow(/already holding/);
    await returnItem(c.storage, h.id, { returned_to: "The learner", returned_relation: "learner" });
    expect(await device(id)).toMatchObject({ custody: "home" });
    await expect(returnItem(c.storage, h.id, { returned_to: "x", returned_relation: "parent" })).rejects.toThrow(/already been returned/);
  });
  it("level 3: the Principal allows it, then a parent collects it", async () => {
    const { tag } = await registered(c.manager);
    const h = await hold({ tag, level: "3" });
    const back = (rel: string) => returnItem(c.storage, h.id, { returned_to: "Someone", returned_relation: rel });
    await expect(back("parent")).rejects.toThrow(/hasn't allowed/);
    await expect(releaseItem(c.manager, h.id)).rejects.toThrow(/Only the Principal/);
    await expect(releaseItem(c.storage, h.id)).rejects.toThrow(/can't do this/);
    await releaseItem(c.principal, h.id);
    await expect(back("learner")).rejects.toThrow(/parent only/);
    await back("parent");
  });
  it("the school can let the manager allow it, and send every item to a parent", async () => {
    await set(c.principal, "serious_release", "manager");
    await set(c.principal, "minor_return", "parent");
    const a = await registered(c.manager), b = await registered(c.manager);
    await releaseItem(c.manager, (await hold({ tag: a.tag, level: "4" })).id);
    const h = await hold({ tag: b.tag, level: "1" });
    await expect(returnItem(c.storage, h.id, { returned_to: "x", returned_relation: "learner" })).rejects.toThrow(/parent only/);
  });
  it("a phone is logged without being registered, at level 3 and for a parent only", async () => {
    const l = await learner(c.manager);
    await expect(hold({ item_kind: "mobile_phone", learner_id: l, level: "2" })).rejects.toThrow(/level 3/);
    const h = await hold({ item_kind: "mobile_phone", learner_id: l, level: "3" });
    await releaseItem(c.principal, h.id);
    await expect(returnItem(c.storage, h.id, { returned_to: "x", returned_relation: "learner" })).rejects.toThrow(/parent only/);
    await expect(pool.query("update held_item set returned_at=now(), returned_to='x', returned_relation='learner', returned_by='x' where id=$1", [h.id])).rejects.toThrow(/check constraint/);
  });
  it("an item held for a case follows its level", async () => {
    const { tag } = await registered(c.manager);
    const i = await report({ tag });
    const h = await hold({ tag, incident_id: i.id });
    await moveLevel(c.principal, i.id, { level: "3", reason: "Repeated" });
    expect((await listHeld(c.manager)).find((x) => x.id === h.id)!.level).toBe(3);
    const other = await learner(c.manager);
    await expect(hold({ item_kind: "accessory", learner_id: other, incident_id: i.id })).rejects.toThrow(/another learner/);
  });
  it("a teacher sees only what they took", async () => {
    const mine = await hold({ item_kind: "accessory", learner_id: await learner(c.manager), description: "Earphones" });
    expect((await listHeld(c.teacher)).some((h) => h.id === mine.id)).toBe(true);
    expect((await listHeld({ ...c.teacher, id: "other" })).length).toBe(0);
  });
});
