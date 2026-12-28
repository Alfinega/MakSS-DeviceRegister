import type { Metadata } from "next";
import { addStaff, resetPassword, setActive, setRole } from "../../actions";
import { ActionForm, Field, Select } from "@/components/form";
import { Card, options, Page } from "@/components/ui";
import { ROLES } from "@/lib/permissions";
import { listStaff } from "@/lib/services/admin";
import { me } from "@/lib/session";
import { showDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Staff accounts" };
export default async function StaffPage() {
  const actor = await me("staff.edit");
  const list = await listStaff(actor);
  return (
    <Page title="Staff accounts" lead="Give an account only to staff who need one. Each person has their own, so the activity log can say who did what.">
      <Card title="Add an account"><ActionForm action={addStaff} submit="Make account" className="two"><Field name="name" label="Full name" required /><Field name="email" label="Email" type="email" required /><Select name="role" label="Role" required options={options(ROLES)} /></ActionForm></Card>
      <Card title={`Accounts: ${list.length}`}>
        {list.map((s) => (
          <details key={s.id} className="decision"><summary><span><b>{s.name}</b><small>{s.email}</small></span><span>{ROLES[s.role]}{s.banned ? ", switched off" : s.mustChangePassword ? ", hasn't chosen a password yet" : ""}</span></summary>
            <p className="small">{s.last_seen ? `Last active ${showDateTime(s.last_seen)}.` : "Not signed in now."}</p>
            {s.id === actor.id ? <p>This is your own account.</p> : <div className="split">
              <ActionForm action={setRole} submit="Change role" tone="plain" hidden={{ id: s.id }}><Select name="role" label="Role" required empty={null} value={s.role} options={options(ROLES)} /></ActionForm>
              <div><ActionForm action={resetPassword} submit="Reset password" tone="plain" hidden={{ id: s.id }} /><ActionForm action={setActive} submit={s.banned ? "Switch on" : "Switch off"} tone={s.banned ? "plain" : "danger"} hidden={{ id: s.id, active: s.banned ? "yes" : "no" }} /></div>
            </div>}
          </details>
        ))}
      </Card>
    </Page>
  );
}
