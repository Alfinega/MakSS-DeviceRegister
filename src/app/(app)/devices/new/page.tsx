import type { Metadata } from "next";
import { applyDevice } from "../../../actions";
import { ActionForm, Check, Field, Select } from "@/components/form";
import { LearnerField } from "@/components/pickers";
import { Card, options, Page } from "@/components/ui";
import { OWNERS } from "@/lib/schemas";
import { getDevice, learnerTypes } from "@/lib/services/devices";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "New application" };
export default async function NewDevice({ searchParams }: PageProps<"/devices/new">) {
  const actor = await me();
  const s = await searchParams;
  const replaces = typeof s.replaces === "string" ? await getDevice(actor, s.replaces).catch(() => undefined) : undefined;
  return (
    <Page title="New application" lead={replaces ? `This replaces ${replaces.tag ?? "an earlier device"}.` : "Copy this from the signed Student and Parent Agreement, with the device in front of you."}>
      <Card>
        <ActionForm action={applyDevice} submit="Save application" className="two" hidden={replaces ? { replaces_id: replaces.id } : undefined}>
          <LearnerField actor={actor} required value={typeof s.learner === "string" ? s.learner : replaces?.admission_no ?? undefined} />
          <Select name="type_code" label="Device" required options={(await learnerTypes()).map((t) => ({ value: t.code, label: t.label }))} help="Phones can't be registered. If one is found, record it under Held items." />
          <Field name="make" label="Make" required placeholder="Samsung" />
          <Field name="model" label="Model" required placeholder="Galaxy Tab A9" />
          <Field name="serial" label="Serial number" help="On the back, on the box, or under Settings, About." />
          <Field name="identifying_mark" label="Identifying mark" help="Needed only if there is no serial number." />
          <Field name="mac_address" label="Wi-Fi network address" help="Leave empty if it can't be found." />
          <Select name="owner" label="Who owns it" required options={options(OWNERS)} />
          <Field name="student_signed_on" label="Learner signed the agreement on" type="date" help="It can't be approved without this." />
          <Field name="parent_signed_on" label="Parent signed the agreement on" type="date" help="It can't be approved without this." />
          <Check name="takes_sim" label="This device can take a SIM card" />
          <Check name="sim_removed" label="I checked: there is no SIM card in it" />
        </ActionForm>
      </Card>
    </Page>
  );
}
