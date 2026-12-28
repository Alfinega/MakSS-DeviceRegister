export const ZONE = "Africa/Kampala";
const OFFSET = "+03:00"; // Uganda keeps the same offset all year

const day = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" });

export const showDate = (v: Date | string | null | undefined) =>
  v ? day.format(typeof v === "string" && v.length === 10 ? new Date(`${v}T12:00:00${OFFSET}`) : new Date(v)) : "";
export const showTime = (v: Date | string) => clock.format(new Date(v));
export const showDateTime = (v: Date | string | null | undefined) => (v ? `${showDate(v)}, ${showTime(v)}` : "");

/** Today's date in Kampala, as 2027-02-01. */
export const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(now);
/** What a date-and-time box sends ("2027-02-01T14:00") read as Kampala time. */
export const fromLocal = (v: string) => new Date(`${v}:00${OFFSET}`);
export const toLocal = (d: Date) => `${today(d)}T${showTime(d)}`;
export const atTime = (hhmm: string, now = new Date()) => fromLocal(`${today(now)}T${hhmm}`);
