import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { audit } from "../audit";
import { auth, PASSWORD_MIN } from "../auth";
import { one, pool, tx } from "../db";
import { env } from "../env";
import { RuleError } from "../errors";
import { checkSignInLimit, noteFailedSignIn } from "./admin";

const digest = (s: string) => createHash("sha256").update(s).digest();
const First = z.object({
  code: z.string().trim().min(1, "Enter the set-up code"),
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.email("Enter an email address").trim().toLowerCase().max(200),
  password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`).max(128),
  again: z.string(),
});

/** Open only while the system has no account at all, and only where a set-up code has been set. After the first account it stays shut, whatever the code. */
export async function setupOpen(): Promise<boolean> {
  return !!env.SETUP_CODE && !(await one(pool, `select 1 from "user" limit 1`));
}

/** Makes the first Digital Manager. The person needs the set-up code, which only the owner of the hosting account can read. */
export async function firstManager(input: unknown, address: string): Promise<void> {
  if (!(await setupOpen())) throw new RuleError("The first account is already made. Sign in instead.");
  const v = First.parse(input);
  if (v.password !== v.again) throw new RuleError("The two passwords don't match.", "again");
  const who = `first set-up from ${address}`; // counted by network address, so a stranger can't lock the owner out
  await checkSignInLimit(who, address);
  if (!timingSafeEqual(digest(v.code), digest(env.SETUP_CODE!))) {
    await noteFailedSignIn(who, address);
    throw new RuleError("That set-up code isn't right.", "code");
  }
  await tx(async (db) => {
    await db.query("select pg_advisory_xact_lock(727001)"); // two people at once: the second waits, then finds the door shut
    if (!(await setupOpen())) throw new RuleError("The first account is already made. Sign in instead.");
    const { user } = await auth.api.createUser({ body: { email: v.email, name: v.name, password: v.password, role: "manager" as never, data: { mustChangePassword: false } } });
    await audit(pool, { id: user.id, name: v.name, role: "manager" }, { action: "staff.first_account", entity: "staff", id: user.id });
  });
}
