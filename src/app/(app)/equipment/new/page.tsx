import type { Metadata } from "next";
import { addEquipment } from "../../../actions";
import { ActionForm, Area, Field, Select } from "@/components/form";
import { Card, options, Page } from "@/components/ui";
import { CONDITIONS } from "@/lib/schemas";
import { equipmentTypes } from "@/lib/services/devices";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "Add equipment" };
export default async function NewEquipment() {
  await me("equipment.edit");
  return (
    <Page title="Add equipment" lead="Add one item, or many of the same make and model at once. Each gets its own tag.">
      <Card><ActionForm action={addEquipment} submit="Add" className="two">
        <Select name="type_code" label="Type" required options={(await equipmentTypes()).map((t) => ({ value: t.code, label: t.label }))} />
        <Select name="condition" label="Condition" required empty={null} value="working" options={options(CONDITIONS)} />
        <Field name="make" label="Make" required /><Field name="model" label="Model" required />
        <Field name="location" label="Place" required placeholder="Computer laboratory" /><Field name="responsible" label="Person responsible" />
        <Area name="serials" label="Serial numbers" help="One on each line. One item is added for each." rows={6} />
        <Field name="quantity" label="How many" type="number" help="Only if you don't have the serial numbers." />
      </ActionForm></Card>
    </Page>
  );
}
