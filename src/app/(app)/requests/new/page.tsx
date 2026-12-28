import type { Metadata } from "next";
import { askForUse } from "../../../actions";
import { ActionForm, Area, Field, Select } from "@/components/form";
import { Card, Page } from "@/components/ui";
import { pool } from "@/lib/db";
import { placeRule } from "@/lib/services/core";
import { listPlaces } from "@/lib/services/storage";
import { getSettings } from "@/lib/settings";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "Ask to use devices elsewhere" };
export default async function NewRequest() {
  await me();
  const [places, s] = await Promise.all([listPlaces(), getSettings(pool)]);
  return (
    <Page title="Ask to use devices elsewhere" lead="Ask before the activity. Approval covers only the place, time and devices you name.">
      <Card><ActionForm action={askForUse} submit="Send request" className="two">
        <Select name="place_id" label="Where" required options={places.filter((p) => placeRule(p, s) === "needs_approval").map((p) => ({ value: p.id, label: p.name }))} help="Dormitories, toilets and changing rooms can never be approved." />
        <Field name="group_name" label="Class or group" required placeholder="S2 Blue" />
        <Field name="starts_at" label="From" type="datetime-local" required /><Field name="ends_at" label="To" type="datetime-local" required />
        <Area name="purpose" label="What learners will do" required help="It must be for learning." /><Field name="supervisor" label="Staff who will stay with them" required />
        <Area name="tags" label="Device tags" required help="Separate them with spaces or new lines." />
      </ActionForm></Card>
    </Page>
  );
}
