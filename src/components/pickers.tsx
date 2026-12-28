import { Field } from "./form";
import type { Actor } from "@/lib/permissions";
import { pickLearners } from "@/lib/services/learners";

/** Type or scan an admission number, or start typing a name and pick from the list. */
export async function LearnerField({ actor, required, value, help }: { actor: Actor; required?: boolean; value?: string; help?: string }) {
  const list = await pickLearners(actor);
  return <Field name="admission_no" label="Learner's admission number" required={required} value={value} help={help ?? "Type the number, or start typing the name and pick from the list."}
    options={list.map((l) => ({ value: l.admission_no, label: `${l.full_name}, ${[l.class_level, l.stream].filter(Boolean).join(" ")}` }))} />;
}
