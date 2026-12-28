import { z } from "zod";
import { fromLocal, today } from "./time";
import { ROLES } from "./permissions";
import { readTag } from "./services/core";

export const CLASSES = ["S1", "S2", "S3", "S4", "S5", "S6"] as const;
export const CONDITIONS = { working: "Working", faulty: "Faulty", under_repair: "Being repaired", unusable: "Can't be used" } as const;
export const OWNERS = { learner: "The learner", family: "The family", school: "The school" } as const;
export const ITEM_KINDS = {
  registered_device: "Registered device",
  unregistered_device: "Unregistered device",
  mobile_phone: "Mobile phone",
  sim_or_router: "SIM card, router or modem",
  accessory: "Prohibited accessory",
  other: "Something else",
} as const;
const keys = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const line = (max: number, message = "Fill this in") => z.string({ error: message }).trim().min(1, message).max(max, `Keep this under ${max} characters`);
const maybe = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`).optional().transform((v) => v || undefined);
const id = z.uuid("Choose one from the list");
const ticked = z.union([z.literal("on"), z.boolean()]).optional().transform((v) => v === "on" || v === true);
const date = z.iso.date("Choose a date");
const pastDate = date.refine((d) => d <= today(), "This date is in the future");
const localTime = z.string({ error: "Choose a date and time" }).regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/, "Choose a date and time").transform(fromLocal)
  .refine((d) => !Number.isNaN(d.getTime()), "Choose a date and time");
const phone = z.string().trim().transform((v) => v.replace(/[\s-]/g, "")).pipe(z.string().regex(/^\+?\d{9,15}$/, "Use a full phone number, such as 0700 000 000"));
const mac = z.string().trim().toUpperCase().transform((v) => v.replace(/-/g, ":"))
  .pipe(z.string().regex(/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/, "This looks like A1:B2:C3:D4:E5:F6. Leave it empty if you can't find it"));

export const LearnerInput = z.object({
  admission_no: line(30).transform((v) => v.toUpperCase()),
  full_name: line(120),
  class_level: z.enum(CLASSES, "Choose a class"),
  stream: maybe(20),
  residence: z.enum(["day", "boarding"], "Choose day or boarding"),
  guardian_name: line(120, "The parent's name is needed"),
  guardian_phone: phone,
});

export const Application = z.object({
  learner_id: id,
  type_code: line(30, "Choose a device type"),
  owner: z.enum(keys(OWNERS), "Choose who owns it"),
  make: line(60),
  model: line(80),
  serial: maybe(80),
  identifying_mark: maybe(200),
  mac_address: mac.optional(),
  takes_sim: ticked,
  sim_removed: ticked,
  student_signed_on: pastDate.optional(),
  parent_signed_on: pastDate.optional(),
  replaces_id: id.optional(),
}).refine((d) => d.serial || d.identifying_mark, { path: ["serial"], message: "Enter the serial number, or an identifying mark if there is none" });

export const DeviceEdit = z.object({
  make: line(60), model: line(80), serial: maybe(80), identifying_mark: maybe(200), mac_address: mac.optional(),
  takes_sim: ticked, sim_removed: ticked, student_signed_on: pastDate.optional(), parent_signed_on: pastDate.optional(), storage_slot: maybe(30),
});

export const EquipmentInput = z.object({
  type_code: line(30, "Choose a type"),
  make: line(60), model: line(80), location: line(120, "Say where it is"), responsible: maybe(120),
  condition: z.enum(keys(CONDITIONS)).default("working"),
  serials: z.string().max(20_000).optional().transform((v) => (v ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean)),
  quantity: z.coerce.number().int().min(1).max(200, "Add at most 200 at once").optional(),
});
export const EquipmentEdit = z.object({
  make: line(60), model: line(80), serial: maybe(80), location: line(120, "Say where it is"), responsible: maybe(120), condition: z.enum(keys(CONDITIONS)),
});

export const Reason = z.object({ reason: line(300, "Give a reason") });

export const MoveOut = z.object({
  reason: z.enum(["permitted_place", "approved_use", "going_home"], "Choose where it is going"),
  place_id: id.optional(), request_id: id.optional(), note: maybe(200),
});
export const MoveIn = z.object({ storage_slot: maybe(30), note: maybe(200) });

export const RequestInput = z.object({
  purpose: line(300, "Say what learners will do with the devices"),
  place_id: id, starts_at: localTime, ends_at: localTime,
  group_name: line(120, "Name the class or group"), supervisor: line(120, "Name the member of staff who will stay with them"),
  tags: z.string({ error: "Enter at least one tag" }).transform((v) => [...new Set(v.split(/[\s,;]+/).filter(Boolean).map(readTag))])
    .pipe(z.array(z.string()).min(1, "Enter at least one tag").max(200)),
}).refine((d) => d.ends_at > d.starts_at, { path: ["ends_at"], message: "The end must be after the start" })
  .refine((d) => d.ends_at.getTime() - d.starts_at.getTime() <= 14 * 86400_000, { path: ["ends_at"], message: "Ask for 14 days at most" });

export const IncidentInput = z.object({
  type_code: line(30, "Choose what happened"),
  tag: maybe(20), learner_id: id.optional(), place: maybe(120), occurred_at: localTime,
  description: line(1000, "Say briefly what happened"),
}).refine((d) => d.tag || d.learner_id, { path: ["tag"], message: "Enter a device tag, or choose a learner" })
  .refine((d) => d.occurred_at.getTime() <= Date.now() + 60_000, { path: ["occurred_at"], message: "This time is in the future" });

export const LevelChange = z.object({ level: z.coerce.number().int().min(1).max(4), reason: line(500, "Record the reason") });
export const Note = z.object({ body: line(1000) });
export const Close = z.object({ outcome: line(1000, "Record the outcome"), condition: z.enum(keys(CONDITIONS)).optional() });

export const HoldInput = z.object({
  item_kind: z.enum(keys(ITEM_KINDS), "Choose what it is"),
  tag: maybe(20), learner_id: id.optional(), description: line(200, "Describe the item"), reason: line(300, "Say why it was taken"),
  level: z.coerce.number("Choose a level").int().min(1).max(4), kept_at: maybe(80), incident_id: id.optional(),
}).refine((d) => (d.item_kind === "registered_device" ? d.tag : d.learner_id), { path: ["tag"], message: "Enter the tag for a registered device, or choose the learner for anything else" });
export const ReturnInput = z.object({
  returned_to: line(120, "Name the person collecting it"),
  returned_relation: z.enum(["learner", "parent"], "Choose who is collecting it"),
});

export const TermInput = z.object({ year: z.coerce.number().int().min(2020).max(2100), number: z.coerce.number().int().min(1).max(3), starts_on: date, ends_on: date })
  .refine((d) => d.ends_on > d.starts_on, { path: ["ends_on"], message: "The end must be after the start" });
export const PlaceInput = z.object({
  name: line(80), zone: z.enum(["undecided", "upper", "lower", "off_site"]), rule: z.enum(["permitted", "needs_approval", "never"]),
});
export const DecisionInput = z.object({ value: z.string({ error: "Choose or write the decision" }), decided_by: line(120, "Name who decided"), decided_on: pastDate });
export const StaffInput = z.object({ name: line(120), email: z.email("Enter an email address").toLowerCase(), role: z.enum(keys(ROLES), "Choose a role") });

/** Turns a submitted form into plain values, with empty boxes left out. */
export function formValues(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of form) if (typeof v === "string" && !k.startsWith("$") && v.trim() !== "") out[k] = v;
  return out;
}
