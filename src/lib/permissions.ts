import { NotAllowed } from "./errors";

export const ROLES = {
  manager: "Digital Manager",
  principal: "Principal",
  dos: "Director of Studies",
  storage: "Storage staff",
  teacher: "Teacher",
} as const;
export type Role = keyof typeof ROLES;
export type Actor = { id: string; name: string; role: Role };

/** Who can do what. */
export const CAN = {
  "device.lookup": ["manager", "principal", "dos", "storage", "teacher"],
  "device.apply": ["manager", "principal", "dos", "storage", "teacher"],
  "device.decide": ["manager", "principal"],
  "device.edit": ["manager"],
  "device.exception": ["principal"], // exceptions are the Principal's
  "register.view": ["manager", "principal", "dos"],
  "contact.view": ["manager", "principal", "dos"],
  "learner.edit": ["manager"],
  "learner.erase": ["manager"],
  "storage.move": ["manager", "storage"],
  "storage.override": ["manager"],
  "request.create": ["manager", "principal", "dos", "storage", "teacher"], // staff only
  "request.decide": ["manager", "principal"],
  "incident.create": ["manager", "principal", "dos", "storage", "teacher"],
  "incident.viewAll": ["manager", "principal", "dos"],
  "incident.level": ["principal"], // only the Principal moves a level
  "incident.close": ["manager", "principal", "dos"],
  "incident.closeSerious": ["principal"],
  "review.decide": ["dos", "principal"],
  "held.create": ["manager", "principal", "dos", "storage", "teacher"],
  "held.view": ["manager", "principal", "dos", "storage"],
  "held.return": ["manager", "principal", "storage"],
  "held.release": ["principal", "manager"], // the manager only if the school has set it
  "equipment.edit": ["manager"],
  "settings.edit": ["manager", "principal"],
  "staff.edit": ["manager"],
  "report.view": ["manager", "principal", "dos"],
  "export": ["manager", "principal"],
  "audit.view": ["manager", "principal"],
} as const satisfies Record<string, readonly Role[]>;
export type Action = keyof typeof CAN;

export const can = (actor: Pick<Actor, "role">, action: Action) => (CAN[action] as readonly Role[]).includes(actor.role);
export function need(actor: Actor, action: Action) {
  if (!can(actor, action)) throw new NotAllowed();
}
