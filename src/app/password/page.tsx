import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { changePassword } from "../actions";
import { ActionForm, Field } from "@/components/form";
import { session } from "@/lib/session";

export const metadata: Metadata = { title: "Change password" };
export default async function Password() {
  const s = await session();
  if (!s) redirect("/login");
  return (
    <main className="door">
      <div className="door-card">
        <h1>{s.mustChange ? "Choose your own password" : "Change password"}</h1>
        <p>{s.mustChange ? "The one you were given works once. Pick a new one that only you know." : "You'll sign in again afterwards, on every device."}</p>
        <ActionForm action={changePassword} submit="Change password">
          <Field name="current" label="Present password" type="password" required />
          <Field name="next" label="New password" help="At least 12 characters. Three or four unrelated words work well." type="password" required />
          <Field name="again" label="New password again" type="password" required />
        </ActionForm>
      </div>
    </main>
  );
}
