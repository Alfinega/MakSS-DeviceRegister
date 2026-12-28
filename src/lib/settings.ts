import { z } from "zod";
import { one, rows, type Db } from "./db";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 16:30");
const text = (max: number) => z.string().trim().min(1, "Write the decision").max(max);

type Def = {
  label: string;
  help: string;
  group: "Policy" | "Places" | "Storage routine" | "Approval" | "Held devices" | "Records";
  meanwhile: string; // what the system does until the school decides
  schema: z.ZodType;
  input: { kind: "text" | "time" | "number" | "longtext" } | { kind: "choice"; options: Record<string, string> };
};
const choice = (options: Record<string, string>) => ({
  schema: z.enum(Object.keys(options) as [string, ...string[]]),
  input: { kind: "choice" as const, options },
});

/** Every open school decision. No value in the database means the school hasn't decided (D-006). */
export const SETTINGS = {
  policy_approved: {
    group: "Policy", label: "Approved policy version",
    help: "The version the Principal (and the Board, if required) approved, for example 1.0.",
    meanwhile: "Slips say that no approved version is recorded yet.",
    schema: text(40), input: { kind: "text" },
  },
  upper_campus: {
    group: "Places", label: "What counts as the upper campus",
    help: "Describe the boundary in words. Then mark each place as upper or lower campus in the list of places.",
    meanwhile: "Places are marked \"undecided\", and the strict rule below applies to all of them.",
    schema: text(400), input: { kind: "longtext" },
  },
  upper_campus_use: {
    group: "Places", label: "Using a device on the upper campus, outside the four places",
    help: "The school should say which it means, so every member of staff applies the same rule.",
    meanwhile: "Approval is needed, which is the stricter reading.",
    ...choice({ approval: "Approval is needed", allowed: "Allowed without approval" }),
  },
  storage_area: {
    group: "Storage routine", label: "Where devices are stored",
    help: "The room or cabinet, as staff would call it.",
    meanwhile: "Slips say \"the storage area\".",
    schema: text(80), input: { kind: "text" },
  },
  hand_in_by: {
    group: "Storage routine", label: "Morning hand-in closes at",
    help: "Devices brought from home should be handed in by this time.",
    meanwhile: "No time is printed on slips.",
    schema: time, input: { kind: "time" },
  },
  due_back_by: {
    group: "Storage routine", label: "Devices in use must be back by",
    help: "After this time, a device that is still out is listed as late.",
    meanwhile: "Every device that is out is listed, but none is called late until the next day.",
    schema: time, input: { kind: "time" },
  },
  collect_from: {
    group: "Storage routine", label: "Collection to go home opens at",
    help: "Before this time, only the Digital Manager can release a device to go home.",
    meanwhile: "A device can be released to go home at any time.",
    schema: time, input: { kind: "time" },
  },
  take_home: {
    group: "Storage routine", label: "Who may take a device home on a normal day",
    help: "The Digital Manager can still release one device when there is a reason.",
    meanwhile: "Day scholars only.",
    ...choice({ day: "Day scholars only", all: "Day scholars and boarders", none: "Nobody, until the term ends" }),
  },
  liability: {
    group: "Storage routine", label: "Who is responsible for a device in storage",
    help: "This appears on the slip parents get, so the Principal and the Board should agree the words.",
    meanwhile: "Slips say that the school hasn't decided this yet.",
    ...choice({
      procedure: "The school, only if it broke its own storage routine",
      owner: "The family, in every case",
      school: "The school, while the device is in storage",
    }),
  },
  second_person: {
    group: "Approval", label: "Approving an application you entered yourself",
    help: "With two people, one mistake or favour is less likely to pass unseen.",
    meanwhile: "The same person can do both.",
    ...choice({ no: "Allowed", yes: "Not allowed: a second person must approve" }),
  },
  unconfirmed: {
    group: "Approval", label: "A device not re-confirmed this term",
    help: "Registered devices are re-confirmed at the start of each term.",
    meanwhile: "Staff see a warning, and the device can still be used.",
    ...choice({ warn: "Warn staff", block: "Don't let it out of storage for use" }),
  },
  serious_release: {
    group: "Held devices", label: "Who can allow the return of a level 3 or 4 item",
    help: "It goes back to a parent only, after this person allows it.",
    meanwhile: "The Principal only.",
    ...choice({ principal: "The Principal only", manager: "The Principal or the Digital Manager" }),
  },
  minor_return: {
    group: "Held devices", label: "Who collects a level 1 or 2 item",
    help: "Level 1 and 2 items go back without the Principal.",
    meanwhile: "Either the learner or a parent.",
    ...choice({ either: "The learner or a parent", parent: "A parent only" }),
  },
  review_days: {
    group: "Held devices", label: "School days allowed to ask for a review",
    help: "Counted as weekdays from the day of the case.",
    meanwhile: "Slips and cases show five.",
    schema: z.coerce.number().int().min(1).max(60), input: { kind: "number" },
  },
  keep_days: {
    group: "Records", label: "Days to keep a learner's details after they leave",
    help: "Keep them no longer than needed. After this, the learner is listed as ready to erase.",
    meanwhile: "Every learner who has left is listed, and nothing is erased by itself.",
    schema: z.coerce.number().int().min(0).max(3650), input: { kind: "number" },
  },
} satisfies Record<string, Def>;

export type SettingKey = keyof typeof SETTINGS;
export type Settings = Partial<Record<SettingKey, string | number>>;

export async function getSettings(db: Db): Promise<Settings> {
  const list = await rows<{ key: SettingKey; value: string | number }>(db, "select key, value from setting");
  return Object.fromEntries(list.filter((r) => r.key in SETTINGS).map((r) => [r.key, r.value]));
}
export async function getSetting(db: Db, key: SettingKey) {
  return (await one<{ value: string | number }>(db, "select value from setting where key = $1", [key]))?.value;
}
/** How a decision reads on screen. */
export function showSetting(key: SettingKey, value: string | number | undefined): string {
  if (value === undefined) return "Not decided";
  const input: Def["input"] = SETTINGS[key].input;
  return input.kind === "choice" ? (input.options[String(value)] ?? String(value)) : String(value);
}
