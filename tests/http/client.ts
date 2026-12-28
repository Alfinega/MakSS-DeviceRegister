import { parse, type HTMLElement } from "node-html-parser";

const BASE = "http://localhost:3100";
/** Opens pages and sends forms the way a browser with scripts switched off does. It is not a browser: nothing is drawn, and no page script runs. */
export class Visitor {
  cookies = new Map<string, string>();
  url = "";
  status = 0;
  headers = new Headers();
  html = "";
  page!: HTMLElement;

  async go(path: string, init: RequestInit = {}): Promise<this> {
    let url = new URL(path, this.url || BASE).href, opts: RequestInit = init;
    for (let hop = 0; hop < 6; hop++) {
      const r = await fetch(url, { ...opts, redirect: "manual", headers: { ...opts.headers, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
      for (const c of r.headers.getSetCookie()) { const [pair] = c.split(";"); const at = pair!.indexOf("="); const [k, v] = [pair!.slice(0, at), pair!.slice(at + 1)]; if (v && !/max-age=0/i.test(c)) this.cookies.set(k, v); else this.cookies.delete(k); }
      if (r.status >= 300 && r.status < 400) { url = new URL(r.headers.get("location")!, url).href; opts = {}; continue; }
      Object.assign(this, { url, status: r.status, headers: r.headers, html: await r.text() });
      this.page = parse(this.html);
      return this;
    }
    throw new Error(`Too many redirects from ${path}`);
  }
  get text() { return this.page.querySelector("main")?.structuredText.replace(/\s+/g, " ") ?? ""; }
  get alert() { return this.page.querySelector('[role="alert"]')?.text; }
  get status_note() { return this.page.querySelector('[role="status"]')?.text; }
  /** Finds the form by the words on its button, fills it and sends it. */
  async submit(button: string, values: Record<string, string | string[] | Blob> = {}, extra: Record<string, string> = {}) {
    const form = this.page.querySelectorAll("form").find((f) => f.querySelector("button")?.text.trim() === button && Object.entries(extra).every(([k, v]) => f.querySelector(`input[name="${k}"]`)?.getAttribute("value") === v));
    if (!form) throw new Error(`No form with the button "${button}" at ${this.url}. Buttons: ${this.page.querySelectorAll("button").map((b) => b.text).join(" | ")}`);
    const data = new FormData();
    const names = new Set<string>();
    for (const el of form.querySelectorAll("input, select, textarea")) {
      const name = el.getAttribute("name"); if (!name) continue;
      names.add(name);
      if (name in values) continue;
      const type = el.getAttribute("type");
      if (type === "checkbox") { if (el.hasAttribute("checked")) data.append(name, el.getAttribute("value") ?? "on"); }
      else if (type === "file") data.append(name, new Blob([]), "");
      else if (el.tagName === "SELECT") data.append(name, (el.querySelector("option[selected]") ?? el.querySelector("option"))?.getAttribute("value") ?? "");
      else data.append(name, el.tagName === "TEXTAREA" ? el.text : (el.getAttribute("value") ?? ""));
    }
    for (const [k, v] of Object.entries(values)) {
      if (!names.has(k)) throw new Error(`The form "${button}" has no box called ${k}`);
      if (v instanceof Blob) data.append(k, v, "file.xlsx"); else for (const x of [v].flat()) data.append(k, x);
    }
    return this.go(this.url, { method: "POST", body: data, headers: { origin: BASE } });
  }
  pick(select: string, words: string) {
    const o = this.page.querySelectorAll(`select[name="${select}"] option`).find((x) => x.text.includes(words));
    if (!o) throw new Error(`No "${words}" in ${select}`);
    return o.getAttribute("value")!;
  }
  static async as(role: string, password = "invented-people-only") {
    const v = await new Visitor().go("/login");
    await v.submit("Sign in", { email: `${role}@demo.invalid`, password });
    if (new URL(v.url).pathname !== "/") throw new Error(`Sign-in as ${role} failed: ${v.alert}`);
    return v;
  }
}
