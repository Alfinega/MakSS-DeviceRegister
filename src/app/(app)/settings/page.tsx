import type { Metadata } from "next";
import { addTerm, allowClasses, decide, savePlace, startTerm, undecide } from "../../actions";
import { ActionForm, Area, Field, Select } from "@/components/form";
import { Card, Page } from "@/components/ui";
import { CLASSES } from "@/lib/schemas";
import { classPermissions, decisionRecords, listTerms } from "@/lib/services/admin";
import { termName } from "@/lib/services/core";
import { learnerTypes } from "@/lib/services/devices";
import { listPlaces } from "@/lib/services/storage";
import { SETTINGS, showSetting, type SettingKey } from "@/lib/settings";
import { me } from "@/lib/session";
import { showDate, today } from "@/lib/time";

export const metadata: Metadata = { title: "School decisions" };
const ZONES = [{ value: "undecided", label: "Undecided" }, { value: "upper", label: "Upper campus" }, { value: "lower", label: "Lower campus" }, { value: "off_site", label: "Off site" }];
const RULES = [{ value: "permitted", label: "Permitted" }, { value: "needs_approval", label: "Needs an approved request" }, { value: "never", label: "Never" }];

export default async function SettingsPage() {
  const actor = await me("settings.edit");
  const [made, terms, types, places] = await Promise.all([decisionRecords(), listTerms(), learnerTypes(), listPlaces()]);
  const by = new Map(made.map((m) => [m.key, m]));
  const all = Object.entries(SETTINGS) as [SettingKey, (typeof SETTINGS)[SettingKey]][];
  const current = terms.find((t) => t.is_current);
  const allowed = current ? await classPermissions(current.id) : new Set<string>();
  const open = all.length - by.size;
  return (
    <Page title="School decisions" lead={open ? `${open} of ${all.length} are still open. Each one says what the system does until the school decides.` : "Every decision is recorded."}>
      {[...new Set(all.map(([, d]) => d.group))].map((group) => (
        <Card key={group} title={group}>
          {all.filter(([, d]) => d.group === group).map(([key, d]) => {
            const m = by.get(key);
            const input = d.input as { kind: string; options?: Record<string, string> };
            return (
              <details key={key} className="decision">
                <summary><span><b>{d.label}</b></span><span className={m ? "decided" : "undecided"}>{showSetting(key, m?.value)}</span></summary>
                <p>{d.help}</p>
                {m ? <p className="small">Decided by {m.decided_by} on {showDate(m.decided_on)}.</p> : <p className="note warn">Until then: {d.meanwhile}</p>}
                <ActionForm action={decide} submit="Record decision" hidden={{ key }} className="two">
                  {input.kind === "choice" ? <Select name="value" label="Decision" required value={m && String(m.value)} options={Object.entries(input.options!).map(([value, label]) => ({ value, label }))} />
                    : input.kind === "longtext" ? <Area name="value" label="Decision" required value={m && String(m.value)} /> : <Field name="value" label="Decision" type={input.kind} required value={m && String(m.value)} />}
                  <Field name="decided_by" label="Who decided" required value={m?.decided_by} /><Field name="decided_on" label="On" type="date" required value={m?.decided_on ?? today()} />
                </ActionForm>
                {m && <ActionForm action={undecide} submit="Go back to not decided" tone="plain" hidden={{ key }} />}
              </details>
            );
          })}
        </Card>
      ))}
      <Card title="Terms">
        <ul className="plainlist">{terms.map((t) => <li key={t.id}><span><b>{termName(t)}</b>, {showDate(t.starts_on)} to {showDate(t.ends_on)}</span>{t.is_current ? <span className="badge good">Current</span> : <ActionForm action={startTerm} submit="Make current" tone="plain" hidden={{ id: t.id }} />}</li>)}</ul>
        <details className="row"><summary>Add a term</summary><ActionForm action={addTerm} submit="Add term" className="two"><Field name="year" label="Year" type="number" required /><Select name="number" label="Term" required options={["1", "2", "3"].map((n) => ({ value: n, label: `Term ${n}` }))} /><Field name="starts_on" label="First day" type="date" required /><Field name="ends_on" label="Last day" type="date" required /></ActionForm></details>
      </Card>
      <Card title={current ? `Devices each class may bring in ${termName(current)}` : "Devices each class may bring"}>
        {current ? <ActionForm action={allowClasses} submit="Save" hidden={{ term_id: current.id }}>
          <p>The school decides this each term. A device can&apos;t be approved for a class that isn&apos;t ticked.</p>
          <div className="table"><table className="grid"><thead><tr><th>Device</th>{CLASSES.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{types.map((t) => <tr key={t.code}><th>{t.label}</th>{CLASSES.map((c) => <td key={c}><input type="checkbox" name="allowed" value={`${t.code}:${c}`} aria-label={`${t.label}, ${c}`} key={String(allowed.has(`${t.code}:${c}`))} defaultChecked={allowed.has(`${t.code}:${c}`)} /></td>)}</tr>)}</tbody></table></div>
        </ActionForm> : <p className="empty">Set the current term first.</p>}
      </Card>
      <Card title="Places">
        {places.map((p) => <details key={p.id} className="row"><summary>{p.name}: {RULES.find((r) => r.value === p.rule)!.label.toLowerCase()}, {ZONES.find((z) => z.value === p.zone)!.label.toLowerCase()}</summary>
          <ActionForm action={savePlace} submit="Save" hidden={{ id: p.id }} className="two"><Field name="name" label="Name" required value={p.name} /><Select name="rule" label="Rule" required empty={null} value={p.rule} options={RULES} /><Select name="zone" label="Campus" required empty={null} value={p.zone} options={ZONES} /></ActionForm></details>)}
        <details className="row"><summary>Add a place</summary><ActionForm action={savePlace} submit="Add place" className="two"><Field name="name" label="Name" required /><Select name="rule" label="Rule" required options={RULES} /><Select name="zone" label="Campus" required empty={null} value="undecided" options={ZONES} /></ActionForm></details>
      </Card>
    </Page>
  );
}
