import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { can, ROLES, type Action, type Actor, type Role } from "./permissions";

export const session = cache(async () => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s || !((s.user.role ?? "") in ROLES)) return null;
  return { actor: { id: s.user.id, name: s.user.name, role: s.user.role as Role } satisfies Actor, mustChange: s.user.mustChangePassword !== false };
});

/** The signed-in person. Anyone else is sent to sign in, and a new account to choose a password first. A page names what it needs. */
export async function me(action?: Action): Promise<Actor> {
  const s = await session();
  if (!s) redirect("/login");
  if (s.mustChange) redirect("/password");
  if (action && !can(s.actor, action)) redirect("/denied");
  return s.actor;
}

/** The network address, for the sign-in limit. The last entry is the one our own server or host added, so it can't be made up. */
export async function clientAddress() {
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
}
