import { Field, Select } from "./form";
import { CLASSES } from "@/lib/schemas";
import type { Learner } from "@/lib/services/learners";

export function LearnerFields({ l }: { l?: Learner }) {
  return <>
    <Field name="admission_no" label="Admission number" required value={l?.admission_no} /><Field name="full_name" label="Full name" required value={l?.full_name} />
    <Select name="class_level" label="Class" required value={l?.class_level} options={CLASSES.map((c) => ({ value: c, label: c }))} /><Field name="stream" label="Stream" value={l?.stream} />
    <Select name="residence" label="Day or boarding" required value={l?.residence} options={[{ value: "day", label: "Day scholar" }, { value: "boarding", label: "Boarder" }]} />
    <Field name="guardian_name" label="Parent or guardian" required value={l?.guardian_name} /><Field name="guardian_phone" label="Parent's phone" type="tel" required value={l?.guardian_phone} />
  </>;
}
