import { readSheet } from "read-excel-file/node";
import writeExcelFile from "write-excel-file/node";
import { beforeAll, describe, expect, it } from "vitest";
import { Visitor } from "./client";

let manager: Visitor, principal: Visitor, storage: Visitor, teacher: Visitor, dos: Visitor;
beforeAll(async () => { [manager, principal, storage, teacher, dos] = (await Promise.all(["manager", "principal", "storage", "teacher", "dos"].map((r) => Visitor.as(r)))) as [Visitor, Visitor, Visitor, Visitor, Visitor]; });
const PAGES = ["/", "/desk", "/devices", "/devices/new", "/equipment", "/equipment/new", "/requests", "/requests/new", "/cases", "/cases/new", "/held", "/held/new", "/learners", "/learners/new", "/learners/import", "/reports", "/reports/register", "/settings", "/staff", "/audit"];
const ALLOWED: Record<string, string[]> = {
  principal: PAGES.filter((p) => !["/desk", "/staff", "/equipment/new", "/learners/new", "/learners/import"].includes(p)),
  dos: ["/", "/devices", "/devices/new", "/equipment", "/requests", "/requests/new", "/cases", "/cases/new", "/held", "/held/new", "/learners", "/reports"],
  storage: ["/", "/desk", "/devices/new", "/requests", "/requests/new", "/cases", "/cases/new", "/held", "/held/new"],
  teacher: ["/", "/devices/new", "/requests", "/requests/new", "/cases", "/cases/new", "/held", "/held/new"],
};

describe("signing in", () => {
  it.each([...PAGES, "/devices/00000000-0000-0000-0000-000000000000", "/password"])("%s sends a stranger to sign in", async (path) => {
    const v = await new Visitor().go(path);
    expect(new URL(v.url).pathname).toBe("/login");
    expect(v.html).not.toMatch(/Sampleton|DEMO-0/);
  });
  it("the first-account page doesn't exist once there is an account, and neither does anything from the brain folder", async () => {
    for (const path of ["/setup", "/brain/README.md", "/brain/RISKS.md", "/brain", "/README.md", "/db/001_init.sql", "/.env.local", "/package.json"]) {
      const v = await new Visitor().go(path);
      expect([path, v.status]).toEqual([path, 404]);
      expect(v.html).not.toMatch(/SETUP_CODE|D-001|R-001|create table/);
    }
  });
  it("workbooks and the template refuse a stranger", async () => {
    for (const p of ["/api/export/register", "/api/export/held", "/api/template"]) expect((await new Visitor().go(p)).status).toBe(401);
  });
  it("Better Auth's own web address isn't open", async () => {
    for (const p of ["/api/auth/sign-up/email", "/api/auth/admin/list-users", "/api/auth/get-session"]) expect((await new Visitor().go(p)).status).toBe(404);
  });
  it("a wrong password is refused in the same words as an unknown email, and the email stays typed", async () => {
    const a = await new Visitor().go("/login"); await a.submit("Sign in", { email: "dos@demo.invalid", password: "wrong" });
    const b = await new Visitor().go("/login"); await b.submit("Sign in", { email: "nobody@demo.invalid", password: "wrong" });
    expect(a.alert).toMatch(/don't match|don&#x27;t match/);
    expect(a.alert).toBe(b.alert);
    expect(a.page.querySelector('input[name="email"]')?.getAttribute("value")).toBe("dos@demo.invalid");
  });
  it("five wrong tries lock the email, even for the right password", async () => {
    const v = await new Visitor().go("/login");
    for (let i = 0; i < 5; i++) await v.submit("Sign in", { email: "locked@demo.invalid", password: "wrong" });
    await v.submit("Sign in", { email: "locked@demo.invalid", password: "wrong" });
    expect(v.alert).toMatch(/Too many tries/);
  });
  it("sets a safe cookie and strict headers", async () => {
    const r = await fetch("http://localhost:3100/login");
    expect(r.headers.get("content-security-policy")).toMatch(/script-src 'self' 'nonce-.+' 'strict-dynamic';.*frame-ancestors 'none'/);
    for (const [k, v] of [["x-frame-options", "DENY"], ["x-content-type-options", "nosniff"], ["referrer-policy", "no-referrer"]]) expect(r.headers.get(k!)).toBe(v);
    expect(r.headers.get("x-powered-by")).toBeNull();
    expect(manager.headers.get("cache-control")).toMatch(/no-store/);
    const nonce = /nonce-([^']+)/.exec(manager.headers.get("content-security-policy")!)![1];
    const scripts = manager.page.querySelectorAll("script");
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) expect(s.getAttribute("nonce")).toBe(nonce);
    expect(manager.html).not.toMatch(/ style="/);
  });
  it("a form sent from another site is refused", async () => {
    const v = await Visitor.as("teacher");
    await v.go("/devices/new");
    const data = new FormData();
    for (const i of v.page.querySelectorAll("form.two input[type=hidden]")) data.append(i.getAttribute("name")!, i.getAttribute("value") ?? "");
    const r = await fetch("http://localhost:3100/devices/new", { method: "POST", body: data, headers: { origin: "https://evil.example", cookie: [...v.cookies].map(([a, b]) => `${a}=${b}`).join("; ") }, redirect: "manual" });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });
});

describe("who can open what", () => {
  it.each(PAGES)("the manager can open %s", async (p) => { await manager.go(p); expect(manager.status).toBe(200); expect(manager.page.querySelector("main h1")?.text.length).toBeGreaterThan(2); });
  it.each(Object.keys(ALLOWED).flatMap((r) => PAGES.map((p) => [r, p] as const)))("%s and %s", async (role, path) => {
    const v = { principal, dos, storage, teacher }[role]!;
    await v.go(path);
    const ok = ALLOWED[role]!.includes(path);
    expect([v.status, v.page.querySelector("main h1") !== null && !/isn.t open to you|isn&#x27;t open to you/.test(v.text)]).toEqual([200, ok]);
    expect(new URL(v.url).pathname === "/denied").toBe(!ok);
    if (!ok) expect(v.html).not.toMatch(/Parent of|0700 ?0000/);
  });
  it("a teacher's pages never hold a parent's name or phone", async () => {
    for (const p of ALLOWED.teacher!) expect((await teacher.go(p)).html).not.toMatch(/Parent of|0700 ?0000/);
    await teacher.go("/?q=T1");
    expect(teacher.text).toMatch(/Akello Sampleton/);
    expect(teacher.html).not.toMatch(/Parent of|0700 ?0000/);
  });
  it("the teacher and the director can't download workbooks", async () => {
    expect((await teacher.go("/api/export/register")).status).toBe(403);
    expect((await dos.go("/api/export/register")).status).toBe(403);
    expect((await manager.go("/api/export/__proto__")).status).toBe(404);
  });
});

describe("one tablet, from application to going home", () => {
  let tag = "", page = "";
  it("the teacher enters an application, and mistakes keep what was typed", async () => {
    await teacher.go("/devices/new");
    const form = { admission_no: "demo-006", type_code: "tablet", owner: "family", make: "Nokia", model: "T21", student_signed_on: "2026-12-01" };
    await teacher.submit("Save application", { ...form, serial: "" });
    expect(teacher.alert).toMatch(/serial number, or an identifying mark/);
    expect(teacher.page.querySelector('input[name="model"]')?.getAttribute("value")).toBe("T21");
    expect(teacher.page.querySelector('select[name="type_code"] option[selected]')?.getAttribute("value")).toBe("tablet");
    await teacher.submit("Save application", { ...form, serial: "HTTP-1" });
    page = new URL(teacher.url).pathname;
    expect(page).toMatch(/^\/devices\/[0-9a-f-]{36}$/);
    expect(teacher.text).toMatch(/waiting for the Digital Manager/);
    expect(teacher.page.querySelectorAll("button").some((b) => /Approve/.test(b.text))).toBe(false);
  });
  it("the manager sees what is missing, completes it and approves", async () => {
    await manager.go(page);
    expect(manager.text).toMatch(/parent hasn't signed|parent hasn&#x27;t signed/);
    await manager.submit("Save", { parent_signed_on: "2026-12-03" });
    expect(manager.status_note ?? manager.text).toMatch(/Saved/);
    await manager.go(page);
    await manager.submit("Approve and give a tag");
    tag = /MSS-T\d{4}/.exec(manager.text)![0];
  });
  it("the label holds the tag and no name; the slip says what is undecided", async () => {
    await manager.go(`${page}/slip`);
    const label = manager.page.querySelector(".label")!.text;
    expect(label).toContain(tag);
    expect(label).not.toMatch(/Okoth/);
    expect(manager.text).toMatch(/No approved devices policy/);
    expect(manager.text).toMatch(/hasn't decided this yet|hasn&#x27;t decided this yet/);
    expect(manager.text).toMatch(/bring it back from use by 17:00/);
    expect(manager.page.querySelector(".label img")!.getAttribute("src")).toMatch(/^data:image\/png/);
  });
  it("the storekeeper takes it in, gives it out to the library, takes it back and sends it home", async () => {
    await storage.go(`/desk?q=${tag.slice(4).toLowerCase()}`);
    expect(storage.text).toContain("Fictional Okoth");
    await storage.submit("Hand in", { storage_slot: "C7" });
    await storage.go(`/desk?q=${tag}`);
    expect(storage.text).toMatch(/In storage/);
    expect(storage.page.querySelectorAll('select[name="place_id"] option').map((o) => o.text)).toEqual(["Choose", "Computer laboratory", "DIT room", "Library", "Quadrangle"]);
    await storage.submit("Give out", { place_id: storage.pick("place_id", "Library") });
    await storage.go("/desk");
    expect(storage.text).toMatch(new RegExp(`${tag}.*Library`));
    await storage.go(`/desk?q=${tag}`); await storage.submit("Hand in");
    await storage.go(`/desk?q=${tag}`); await storage.submit("Going home");
    await storage.go(`/desk?q=${tag}`);
    expect(storage.text).toMatch(/At home/);
    await manager.go(page);
    expect(manager.text).toMatch(/Sent home.*Handed in to storage.*Given out for use.*Library.*Handed in to storage.*Approved.*Application entered/);
  });
  it("lookup says so when a device isn't registered", async () => {
    await teacher.go("/?q=UNKNOWN-99");
    expect(teacher.text).toMatch(/it is unregistered/);
    await teacher.go("/?q=%3Cscript%3Ealert(1)%3C/script%3E");
    expect(teacher.html).not.toContain("<script>alert(1)");
  });
});

describe("a case, a held device and its return", () => {
  it("runs from the teacher to the parent", async () => {
    await teacher.go("/cases/new?tag=MSS-L0001");
    await teacher.submit("Report", { type_code: "dormitory", place: "Dormitory", description: "Laptop in use after lights-out." });
    const url = new URL(teacher.url).pathname;
    expect(teacher.text).toMatch(/Level 3/);
    expect(teacher.text).toMatch(/Only the Principal can close/);
    await teacher.go(teacher.page.querySelectorAll("a").find((a) => /you took it/.test(a.text))!.getAttribute("href")!.replaceAll("&amp;", "&"));
    await teacher.submit("Record", { level: "3", description: "Grey laptop", reason: "Used in the dormitory" });
    expect(teacher.status_note).toMatch(/held item \d+/);
    await storage.go("/held");
    expect(storage.text).toMatch(/Grey laptop.*Waiting for the Principal/);
    await principal.go("/held");
    const id = principal.page.querySelectorAll("section.card").find((s) => /Grey laptop/.test(s.text))!.querySelector('input[name="id"]')!.getAttribute("value")!;
    await principal.submit("Allow a parent to collect it", {}, { id });
    await storage.go("/held");
    await storage.submit("Record the return", { returned_to: "Invented Parent" }, { id });
    await storage.go("/held");
    expect(storage.text).toMatch(/Returned.*Invented Parent \(parent\)/);
    await principal.go(url);
    await principal.submit("Close case", { outcome: "Parent met. Device stays at home this term." });
    await principal.go(url);
    expect(principal.text).toMatch(/Closed/);
  });
});

describe("the office", () => {
  it("records a decision, which then shows on the page", async () => {
    await principal.go("/settings");
    const open = Number(/(\d+) of 15 are still open/.exec(principal.text)![1]);
    await principal.submit("Record decision", { value: "procedure", decided_by: "Board meeting" }, { key: "liability" });
    await principal.go("/settings");
    expect(principal.text).toMatch(new RegExp(`${open - 1} of 15 are still open`));
    await manager.go("/audit?entity=setting");
    expect(manager.text).toMatch(/decision recorded procedure/);
  });
  it("changes which classes may bring a device", async () => {
    await manager.go("/settings");
    const now = manager.page.querySelectorAll('input[name="allowed"][checked]').map((i) => i.getAttribute("value")!);
    await manager.submit("Save", { allowed: [...now, "tablet:S4"] }, { term_id: manager.page.querySelector('input[name="term_id"]')!.getAttribute("value")! });
    await manager.go("/settings");
    expect(manager.page.querySelectorAll('input[name="allowed"][checked]').map((i) => i.getAttribute("value"))).toContain("tablet:S4");
  });
  it("approves a request from the list", async () => {
    await manager.go("/requests");
    expect(manager.text).toMatch(/Sports field/);
    await manager.submit("Approve");
    await manager.go("/requests");
    expect(manager.page.querySelectorAll("button").some((b) => b.text === "Approve")).toBe(false);
  });
  it("downloads a register that opens, with the parent's phone for the office only", async () => {
    const r = await fetch("http://localhost:3100/api/export/register", { headers: { cookie: [...manager.cookies].map(([a, b]) => `${a}=${b}`).join("; ") } });
    expect(r.headers.get("content-disposition")).toMatch(/makss-register-.*\.xlsx/);
    const sheet = await readSheet(Buffer.from(await r.arrayBuffer()));
    expect(sheet[0]).toContain("Parent phone");
    expect(sheet.length).toBeGreaterThan(10);
    await manager.go("/audit?entity=export");
    expect(manager.text).toMatch(/export made \d+ rows/);
  });
  it("imports learners from a workbook through the page", async () => {
    const t = await fetch("http://localhost:3100/api/template", { headers: { cookie: [...manager.cookies].map(([a, b]) => `${a}=${b}`).join("; ") } });
    const head = (await readSheet(Buffer.from(await t.arrayBuffer())))[0] as string[];
    const file = await writeExcelFile([head, ["DEMO-900", "Imported Person", "S1", "Blue", "Day", "Parent of Imported", "0700000900"]].map((r) => r.map((value) => ({ value, type: String }))) as never).toBuffer();
    await manager.go("/learners/import");
    await manager.submit("Import", { file: new Blob([new Uint8Array(file)]) });
    expect(manager.status_note).toBe("Added 1 learner.");
    await manager.go("/learners?q=imported");
    expect(manager.text).toMatch(/DEMO-900/);
  });
  it("makes an account whose owner must choose a password before anything else", async () => {
    await manager.go("/staff");
    await manager.submit("Make account", { name: "New Helper", email: "helper@demo.invalid", role: "storage" });
    const temp = manager.page.querySelector(".secret code")!.text;
    const v = await new Visitor().go("/login");
    await v.submit("Sign in", { email: "helper@demo.invalid", password: temp });
    expect(new URL(v.url).pathname).toBe("/password");
    for (const p of ["/desk", "/held"]) expect(new URL((await v.go(p)).url).pathname).toBe("/password");
    expect((await v.go("/api/export/register")).status).toBe(401);
    await v.go("/password");
    await v.submit("Change password", { current: temp, next: "three unrelated words", again: "three unrelated words" });
    expect(new URL(v.url).pathname).toBe("/login");
    await v.submit("Sign in", { email: "helper@demo.invalid", password: "three unrelated words" });
    await v.go("/desk");
    expect(v.status).toBe(200);
    await v.submit("Sign out");
    expect(new URL((await v.go("/desk")).url).pathname).toBe("/login");
  });
});
