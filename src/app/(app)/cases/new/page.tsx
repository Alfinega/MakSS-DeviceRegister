import type { Metadata } from "next";
import { reportIncident } from "../../../actions";
import { ActionForm, Area, Field, Select } from "@/components/form";
import { LearnerField } from "@/components/pickers";
import { Card, Page } from "@/components/ui";
import { incidentTypes } from "@/lib/services/cases";
import { me } from "@/lib/session";
import { toLocal } from "@/lib/time";

export const metadata: Metadata = { title: "Report a problem" };
export default async function NewCase({ searchParams }: PageProps<"/cases/new">) {
  const actor = await me();
  const s = await searchParams;
  return (
    <Page title="Report a problem" lead="Write what you saw, not what you think of the learner.">
      <Card><ActionForm action={reportIncident} submit="Report" className="two">
        <Select name="type_code" label="What happened" required options={(await incidentTypes()).map((t) => ({ value: t.code, label: t.default_level ? `${t.label} (level ${t.default_level})` : t.label }))} />
        <Field name="occurred_at" label="When" type="datetime-local" required value={toLocal(new Date())} />
        <Field name="tag" label="Device tag" value={typeof s.tag === "string" ? s.tag : undefined} help="Leave empty if the device isn't registered." />
        <LearnerField actor={actor} help="Needed only when there is no tag." />
        <Field name="place" label="Where" />
        <Area name="description" label="What you saw" required help="If it involves harmful images or messages, don't describe, open or copy them. Keep the device switched off and tell the Principal." />
      </ActionForm></Card>
    </Page>
  );
}
