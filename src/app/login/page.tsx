import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn } from "../actions";
import { ActionForm, Field } from "@/components/form";
import { session } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };
export default async function Login({ searchParams }: PageProps<"/login">) {
  if (await session()) redirect("/");
  const q = await searchParams;
  return (
    <main className="door">
      <div className="door-card">
        <img src="/badge.png" alt="" width={72} height={75} />
        <h1>Device Register</h1>
        <p>Makindye Secondary School</p>
        {q.changed && <p className="note good" role="status">Your password is changed. Sign in with the new one.</p>}
        {q.made && <p className="note good" role="status">Your account is made. Sign in with it.</p>}
        <ActionForm action={signIn} submit="Sign in">
          <Field name="email" label="Email" type="email" required autoFocus />
          <Field name="password" label="Password" type="password" required />
        </ActionForm>
        <p className="small">For school staff only. Forgotten your password? Ask the Digital Manager to reset it.</p>
      </div>
    </main>
  );
}
