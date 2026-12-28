// Saves the main screens as HTML from a running demo (port 3100), to look at or to draw. Use: npx tsx scripts/save-pages.ts <folder>
import { mkdir, writeFile } from "node:fs/promises";
import { Visitor } from "../tests/http/client";

const folder = process.argv[2] ?? "pages";
await mkdir(folder, { recursive: true });
const [m, p, s, t] = await Promise.all(["manager", "principal", "storage", "teacher"].map((r) => Visitor.as(r))) as [Visitor, Visitor, Visitor, Visitor];
const find = async (v: Visitor, list: string, words: RegExp) => { await v.go(list); return v.page.querySelectorAll("main a").find((a) => words.test(a.text))!.getAttribute("href")!; };
const save = async (name: string, v: Visitor, path: string) => { await v.go(path); await writeFile(`${folder}/${name}.html`, v.html); };
await writeFile(`${folder}/00-sign-in.html`, (await new Visitor().go("/login")).html);
await save("01-today", m, "/");
await save("02-new-application", t, "/devices/new");
await save("03-decide", m, await find(m, "/devices?status=pending&q=joel", /No tag/));
await save("04-device", m, await find(m, "/devices?q=T0001", /MSS-T0001/));
await save("05-slip", m, `${await find(m, "/devices?q=T0001", /MSS-T0001/)}/slip`);
await save("06-desk", s, "/desk?q=T0002");
await save("07-devices", m, "/devices");
await save("08-equipment", m, "/equipment");
await save("09-requests", m, "/requests");
await save("10-case", p, await find(p, "/cases", /Case 2/));
await save("11-held", p, "/held");
await save("12-report", p, "/reports");
await save("13-decisions", p, "/settings");
await save("14-activity", p, "/audit");
await save("15-teacher", t, "/");
