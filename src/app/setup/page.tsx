import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { firstAccount } from "../actions";
import { ActionForm, Field } from "@/components/form";
import { setupOpen } from "@/lib/services/setup";

export const metadata: Metadata = { title: "First account" };
export const dynamic = "force-dynamic";
export default async function Setup() {
  if (!(await setupOpen())) notFound();
  return (
    <main className="door">
      <div className="door-card">
        <h1>Make the first account</h1>
        <p>This makes the Digital Manager&apos;s account. The page closes for good once it is made.</p>
        <ActionForm action={firstAccount} submit="Make the account">
          <Field name="code" label="Set-up code" help="It is in the hosting settings, under the name SETUP_CODE." type="password" required autoFocus />
          <Field name="name" label="Your name" required />
          <Field name="email" label="Email" type="email" required />
          <Field name="password" label="Password" help="At least 12 characters. Three or four unrelated words work well." type="password" required />
          <Field name="again" label="Password again" type="password" required />
        </ActionForm>
      </div>
    </main>
  );
}
