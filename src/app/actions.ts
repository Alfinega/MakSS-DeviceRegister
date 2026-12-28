"use server";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { run } from "@/lib/act";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { RuleError } from "@/lib/errors";
import type { Role } from "@/lib/permissions";
import { clientAddress, session } from "@/lib/session";
import type { State } from "@/lib/state";
import * as admin from "@/lib/services/admin";
import * as cases from "@/lib/services/cases";
import * as devices from "@/lib/services/devices";
import * as learners from "@/lib/services/learners";
import { firstManager } from "@/lib/services/setup";
import * as storage from "@/lib/services/storage";

type Act = (state: State, form: FormData) => Promise<State>;

export async function signIn(_: State, form: FormData): Promise<State> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const values = { email };
  if (!email || !password) return { error: "Enter your email and password.", values };
  const address = await clientAddress();
  try {
    await admin.checkSignInLimit(email, address);
    const { user } = await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
    await admin.clearFailedSignIns(email);
    await audit(pool, { id: user.id, name: user.name, role: (user as { role?: string }).role as Role }, { action: "staff.signed_in", entity: "staff", id: user.id });
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message, values };
    if (e instanceof APIError) {
      if ((e.body as { code?: string } | undefined)?.code === "BANNED_USER") return { error: "This account is switched off. Ask the Digital Manager.", values };
      await admin.noteFailedSignIn(email, address);
      return { error: "That email and password don't match. Check both and try again.", values };
    }
    console.error("sign-in failed:", (e as Error).name);
    return { error: "Sign-in isn't working just now. Tell the Digital Manager.", values };
  }
  redirect("/");
}
export async function firstAccount(_: State, form: FormData): Promise<State> {
  const v = Object.fromEntries([...form].filter(([k, x]) => !k.startsWith("$") && typeof x === "string")) as Record<string, string>;
  const values = { name: v.name ?? "", email: v.email ?? "" };
  try {
    await firstManager(v, await clientAddress());
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message, field: e.field, values };
    if (e instanceof ZodError) return { error: e.issues[0]!.message, field: String(e.issues[0]!.path[0] ?? ""), values };
    console.error("first account failed:", (e as Error).name);
    return { error: "The account couldn't be made just now. Try again in a minute.", values };
  }
  redirect("/login?made=1");
}
export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}
export async function changePassword(_: State, form: FormData): Promise<State> {
  const s = await session();
  if (!s) redirect("/login");
  const next = String(form.get("next") ?? "");
  if (next !== String(form.get("again") ?? "")) return { error: "The two new passwords don't match.", field: "again" };
  try {
    await admin.changeOwnPassword(s.actor, String(form.get("current") ?? ""), next);
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message, field: e.field };
    throw e;
  }
  redirect("/login?changed=1");
}

export const applyDevice: Act = async (_, form) => run(form, async (me, v) => {
  const id = await devices.applyForDevice(me, { ...v, learner_id: await learners.learnerByAdmission(v.admission_no) });
  redirect(`/devices/${id}`);
});
export const approveDevice: Act = async (_, form) => run(form, async (me, v) => ({ ok: `Approved. Its tag is ${await devices.approveDevice(me, v.id!)}.` }));
export const rejectDevice: Act = async (_, form) => run(form, async (me, v) => { await devices.rejectDevice(me, v.id!, v); return { ok: "Rejected." }; });
export const editDevice: Act = async (_, form) => run(form, async (me, v) => { await devices.editDevice(me, v.id!, v); return { ok: "Saved." }; });
export const deviceStatus: Act = async (_, form) => run(form, async (me, v) => {
  if (!["suspended", "approved", "removed"].includes(v.to ?? "")) throw new RuleError("Choose what should happen.", "to");
  await devices.setDeviceStatus(me, v.id!, v.to as "suspended", v);
  return { ok: "Saved." };
});
export const confirmDevice: Act = async (_, form) => run(form, async (me, v) => { await devices.confirmForTerm(me, v.id!); return { ok: "Confirmed for this term." }; });
export const deviceException: Act = async (_, form) => run(form, async (me, v) => { await devices.setException(me, v.id!, v.exception_text); return { ok: v.exception_text ? "Exception recorded." : "Exception ended." }; });
export const addEquipment: Act = async (_, form) => run(form, async (me, v) => {
  const tags = await devices.addEquipment(me, v);
  return { ok: tags.length === 1 ? `Added as ${tags[0]}.` : `Added ${tags.length}, tagged ${tags[0]} to ${tags.at(-1)}.` };
});
export const editEquipment: Act = async (_, form) => run(form, async (me, v) => { await devices.editEquipment(me, v.id!, v); return { ok: "Saved." }; });

export const handIn: Act = async (_, form) => run(form, async (me, v) => ({ ok: `${await storage.handIn(me, v.id!, v)} is in storage.` }));
export const handOut: Act = async (_, form) => run(form, async (me, v) => ({ ok: `${await storage.handOut(me, v.id!, v)} is out${v.reason === "going_home" ? ", going home" : ""}.` }));

export const askForUse: Act = async (_, form) => run(form, async (me, v) => ({ ok: `Request ${await storage.askForUse(me, v)} is waiting for a decision.` }));
export const approveUse: Act = async (_, form) => run(form, async (me, v) => { await storage.decideUse(me, v.id!, "approved", v); return { ok: "Approved." }; });
export const declineUse: Act = async (_, form) => run(form, async (me, v) => { await storage.decideUse(me, v.id!, "declined", v); return { ok: "Declined." }; });
export const cancelUse: Act = async (_, form) => run(form, async (me, v) => { await storage.cancelUse(me, v.id!); return { ok: "Cancelled." }; });

export const reportIncident: Act = async (_, form) => run(form, async (me, v) => {
  const { id } = await cases.reportIncident(me, { ...v, learner_id: await learners.learnerByAdmission(v.admission_no) });
  redirect(`/cases/${id}`);
});
export const noteIncident: Act = async (_, form) => run(form, async (me, v) => { await cases.noteIncident(me, v.id!, v); return { ok: "Added." }; });
export const moveLevel: Act = async (_, form) => run(form, async (me, v) => { await cases.moveLevel(me, v.id!, v); return { ok: "Level changed." }; });
export const closeIncident: Act = async (_, form) => run(form, async (me, v) => { await cases.closeIncident(me, v.id!, v); return { ok: "Closed." }; });
export const askReview: Act = async (_, form) => run(form, async (me, v) => { await cases.askReview(me, v.id!, v); return { ok: "Recorded." }; });
export const decideReview: Act = async (_, form) => run(form, async (me, v) => { await cases.decideReview(me, v.id!, v); return { ok: "Decision recorded." }; });

export const holdItem: Act = async (_, form) => run(form, async (me, v) => {
  const h = await cases.holdItem(me, { ...v, learner_id: await learners.learnerByAdmission(v.admission_no) });
  return { ok: `Recorded as held item ${h.number}.` };
});
export const releaseItem: Act = async (_, form) => run(form, async (me, v) => { await cases.releaseItem(me, v.id!); return { ok: "A parent can now collect it." }; });
export const returnItem: Act = async (_, form) => run(form, async (me, v) => { await cases.returnItem(me, v.id!, v); return { ok: "Returned." }; });

export const addLearner: Act = async (_, form) => run(form, async (me, v) => { redirect(`/learners/${await learners.addLearner(me, v)}`); });
export const editLearner: Act = async (_, form) => run(form, async (me, v) => { await learners.editLearner(me, v.id!, v); return { ok: "Saved." }; });
export const learnerLeft: Act = async (_, form) => run(form, async (me, v) => { await learners.learnerLeft(me, v.id!); return { ok: "Recorded. Any devices are off the register." }; });
export const eraseLearner: Act = async (_, form) => run(form, async (me, v) => {
  if (v.sure !== "on") throw new RuleError("Tick the box first. This can't be undone.", "sure");
  await learners.eraseLearner(me, v.id!);
  redirect("/learners");
});
export const importLearners: Act = async (_, form) => run(form, async (me) => {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new RuleError("Choose an Excel workbook (.xlsx).", "file");
  if (file.size > 2_500_000) throw new RuleError("That file is larger than 2.5 MB.", "file");
  const n = await learners.importLearners(me, await file.arrayBuffer());
  return { ok: `Added ${n} ${n === 1 ? "learner" : "learners"}.` };
});

export const decide: Act = async (_, form) => run(form, async (me, v) => { await admin.decide(me, v.key!, v); return { ok: "Recorded." }; });
export const undecide: Act = async (_, form) => run(form, async (me, v) => { await admin.undecide(me, v.key!); return { ok: "Back to not decided." }; });
export const addTerm: Act = async (_, form) => run(form, async (me, v) => { await admin.addTerm(me, v); return { ok: "Term added." }; });
export const startTerm: Act = async (_, form) => run(form, async (me, v) => { await admin.startTerm(me, v.id!); return { ok: "This is now the current term." }; });
export const allowClasses: Act = async (_, form) => run(form, async (me, v) => { await admin.setClassPermissions(me, v.term_id!, form.getAll("allowed").map(String)); return { ok: "Saved." }; });
export const savePlace: Act = async (_, form) => run(form, async (me, v) => { await admin.savePlace(me, v.id ?? null, v); return { ok: "Saved." }; });

export const addStaff: Act = async (_, form) => run(form, async (me, v) => { const { password } = await admin.createStaff(me, v); return { ok: `Account made for ${v.name}.`, secret: password }; });
export const setRole: Act = async (_, form) => run(form, async (me, v) => { await admin.setRole(me, v.id!, v.role ?? ""); return { ok: "Role changed. They need to sign in again." }; });
export const setActive: Act = async (_, form) => run(form, async (me, v) => { await admin.setActive(me, v.id!, v.active === "yes"); return { ok: v.active === "yes" ? "Switched on." : "Switched off." }; });
export const resetPassword: Act = async (_, form) => run(form, async (me, v) => ({ ok: "Password reset.", secret: await admin.resetPassword(me, v.id!) }));
