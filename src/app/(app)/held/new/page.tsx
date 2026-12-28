import type { Metadata } from "next";
import { holdItem } from "../../../actions";
import { ActionForm, Field, Select } from "@/components/form";
import { LearnerField } from "@/components/pickers";
import { Card, options, Page } from "@/components/ui";
import { ITEM_KINDS } from "@/lib/schemas";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "Record a held item" };
export default async function NewHeld({ searchParams }: PageProps<"/held/new">) {
  const actor = await me();
  const s = await searchParams;
  const tag = typeof s.tag === "string" ? s.tag : undefined;
  return (
    <Page title="Record a held item" lead="Switch the item off first. Don't look through it: only the Principal can allow that, with a second member of staff present.">
      <Card><ActionForm action={holdItem} submit="Record" className="two" hidden={typeof s.case === "string" ? { incident_id: s.case } : undefined}>
        <Select name="item_kind" label="What is it" required value={tag ? "registered_device" : undefined} options={options(ITEM_KINDS)} />
        <Select name="level" label="Level" required options={[{ value: "1", label: "1: minor" }, { value: "2", label: "2: repeated or moderate" }, { value: "3", label: "3: serious, and any phone, SIM card or router" }, { value: "4", label: "4: very serious" }]} />
        <Field name="tag" label="Device tag" value={tag} help="For a registered device." /><LearnerField actor={actor} help="For anything without a tag." />
        <Field name="description" label="Describe it" required placeholder="Black phone, cracked corner" /><Field name="reason" label="Why it was taken" required />
        <Field name="kept_at" label="Where it is kept" />
      </ActionForm></Card>
    </Page>
  );
}
