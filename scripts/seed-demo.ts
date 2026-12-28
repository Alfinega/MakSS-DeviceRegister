// Fills an EMPTY database with invented people and devices, to try the system out. Nobody here is real.
import { pool } from "../src/lib/db";
import type { Actor, Role } from "../src/lib/permissions";
import { addTerm, createStaff, decide, setClassPermissions, startTerm, changeOwnPassword } from "../src/lib/services/admin";
import { closeIncident, holdItem, moveLevel, reportIncident } from "../src/lib/services/cases";
import { addEquipment, applyForDevice, approveDevice } from "../src/lib/services/devices";
import { addLearner } from "../src/lib/services/learners";
import { askForUse, decideUse, handIn, handOut, listPlaces, listRequests } from "../src/lib/services/storage";
import { today, toLocal } from "../src/lib/time";

if (process.env.ALFFY_DB_URL) { console.error("The demo is never added to the live database."); process.exit(1); }
const { rows } = await pool.query(`select (select count(*) from learner) + (select count(*) from "user") n`);
if (Number(rows[0].n) > 0) { console.error("This database already holds people, so the demo wasn't added. Use an empty one."); process.exit(1); }

const password = process.env.DEMO_PASSWORD ?? "invented-people-only";
const crew = {} as Record<Role, Actor>;
for (const [role, name] of [["manager", "Demo Manager"], ["principal", "Demo Principal"], ["dos", "Demo Director"], ["storage", "Demo Storekeeper"], ["teacher", "Demo Teacher"]] as [Role, string][]) {
  const made = await createStaff(null, { name, email: `${role}@demo.invalid`, role });
  crew[role] = { id: made.id, name, role };
  await changeOwnPassword(crew[role], made.password, password);
}
const { manager, principal, dos, storage, teacher } = crew;
const term = await addTerm(manager, { year: 2026, number: 3, starts_on: "2026-09-07", ends_on: "2026-12-31" });
await startTerm(manager, term);
await setClassPermissions(manager, term, ["S1", "S2", "S3", "S5", "S6"].flatMap((c) => [`tablet:${c}`, `laptop:${c}`]).concat(["smartwatch:S5", "smartwatch:S6"]));
await decide(principal, "storage_area", { value: "ICT store, ground floor", decided_by: "Demo Principal", decided_on: today() });
await decide(principal, "due_back_by", { value: "17:00", decided_by: "Demo Principal", decided_on: today() });

const people: [string, string, string, "day" | "boarding", string][] = [
  ["Akello Sampleton", "S2", "Blue", "day", "tablet"], ["Birungi Madeup", "S2", "Red", "boarding", "tablet"], ["Counting Testa", "S5", "Sciences", "day", "laptop"], ["Dembe Placeholder", "S1", "Blue", "day", "tablet"],
  ["Esther Invented", "S6", "Arts", "boarding", "laptop"], ["Fictional Okoth", "S3", "Red", "day", "tablet"], ["Grace Nobody", "S5", "Arts", "day", "smartwatch"], ["Henry Example", "S1", "Red", "boarding", "tablet"],
  ["Irene Pretend", "S6", "Sciences", "day", "laptop"], ["Joel Imaginary", "S2", "Blue", "day", "tablet"], ["Kato Specimen", "S3", "Blue", "boarding", "laptop"], ["Lydia Dummy", "S5", "Sciences", "day", "laptop"],
];
const kit: Record<string, [string, string][]> = { tablet: [["Samsung", "Galaxy Tab A9"], ["Lenovo", "Tab M10"], ["Huawei", "MatePad SE"]], laptop: [["HP", "250 G9"], ["Dell", "Latitude 3420"], ["Lenovo", "V15"]], smartwatch: [["Amazfit", "Bip 5"]] };
const devices: { id: string; tag: string; adm: string }[] = [];
for (const [i, [full_name, class_level, stream, residence, type]] of people.entries()) {
  const adm = `DEMO-${String(i + 1).padStart(3, "0")}`;
  const l = await addLearner(manager, { admission_no: adm, full_name, class_level, stream, residence, guardian_name: `Parent of ${full_name.split(" ")[0]}`, guardian_phone: `0700 000 0${String(i + 10)}` });
  const [make, model] = kit[type]![i % kit[type]!.length]!;
  const id = await applyForDevice(i % 3 ? teacher : manager, { learner_id: l, type_code: type, owner: i % 4 ? "family" : "learner", make, model, serial: `DEMO${1000 + i * 37}X`, takes_sim: type === "tablet" && i % 2 === 0, sim_removed: true, student_signed_on: "2026-12-01", parent_signed_on: i === 9 ? undefined : "2026-12-02" });
  if (i < 9) devices.push({ id, tag: await approveDevice(manager, id), adm });
}
const places = await listPlaces();
const at = (n: string) => places.find((p) => p.name === n)!.id;
for (const d of devices.slice(0, 7)) await handIn(storage, d.id, { storage_slot: `A${devices.indexOf(d) + 1}` });
await handOut(storage, devices[0]!.id, { reason: "permitted_place", place_id: at("Library") });
await handOut(storage, devices[2]!.id, { reason: "permitted_place", place_id: at("Computer laboratory") });
await handOut(storage, devices[5]!.id, { reason: "going_home" });

const soon = (h: number) => toLocal(new Date(Date.now() + h * 3600_000));
await askForUse(teacher, { purpose: "Record plant measurements for a biology project", place_id: at("Sports field"), starts_at: soon(20), ends_at: soon(22), group_name: "S2 Blue", supervisor: "Demo Teacher", tags: `${devices[0]!.tag} ${devices[1]!.tag}` });
await askForUse(teacher, { purpose: "Group presentation in class", place_id: at("Classroom"), starts_at: soon(0.2), ends_at: soon(3), group_name: "S6 Arts", supervisor: "Demo Teacher", tags: devices[4]!.tag });
await decideUse(manager, (await listRequests(manager)).find((r) => r.place === "Classroom")!.id, "approved", {});

const before = toLocal(new Date(Date.now() - 3600_000));
const minor = await reportIncident(teacher, { type_code: "minor_misuse", tag: devices[3]!.tag, occurred_at: before, place: "Library", description: "Playing a game during a reading period." });
await closeIncident(dos, minor.id, { outcome: "Reminder given." });
const dorm = await reportIncident(teacher, { type_code: "outside_place", tag: devices[7]!.tag, occurred_at: before, place: "Classroom", description: "Tablet in use during prep, second time this week." });
await holdItem(teacher, { item_kind: "registered_device", tag: devices[7]!.tag, description: "Black tablet in a blue case", reason: "Used in class twice", level: "2", kept_at: "Principal's office", incident_id: dorm.id });
await moveLevel(principal, dorm.id, { level: "3", reason: "Repeated within a week." });
const phone = (await pool.query("select id from learner where admission_no='DEMO-010'")).rows[0].id;
await holdItem(teacher, { item_kind: "mobile_phone", learner_id: phone, description: "Small black phone", reason: "Found during assembly", level: "3", kept_at: "Principal's office" });

await addEquipment(manager, { type_code: "computer", make: "Dell", model: "OptiPlex 3020", location: "Computer laboratory", responsible: "Demo Manager", serials: Array.from({ length: 8 }, (_, i) => `DEMOPC${i + 1}`).join("\n") });
const [projector] = await addEquipment(manager, { type_code: "projector", make: "Epson", model: "EB-X06", location: "DIT room", serials: "DEMOPJ1\nDEMOPJ2" });
await addEquipment(manager, { type_code: "camera", make: "Hikvision", model: "Dome", location: "Main gate", quantity: "4" });
await reportIncident(teacher, { type_code: "fault", tag: projector, occurred_at: before, place: "DIT room", description: "No picture. The lamp light is red." });
console.log(`Demo ready. Sign in as manager@demo.invalid, principal@demo.invalid, dos@demo.invalid, storage@demo.invalid or teacher@demo.invalid.\nPassword for all five: ${password}`);
await pool.end();
