// Nobody the business's list says is under the app's age for the business's own country is invited, or joins
// (14e-ii; Kd, 2026-12-05: 16 where that country's law was read, 18 in India, in a country nobody has read and for a
// business with no country; 18 everywhere until 14e-ii, RULINGS 2026-09-24). A business's list can hold younger
// people on a family plan. The rule is shared with the console, which says so on a person's page; the day is the
// business's.
import { businessAppAge, underAgeOn } from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";

export { businessAppAge, underAgeOn };

/** What the rule reads of the business: its calendar and its country. */
export interface InviteGym {
  timezone: string;
  country: string | null;
}

/** `underAgeOn` at the business's age, on the business's own calendar day at `at`. */
export function underAgeAt(dateOfBirth: string | null, at: Date, gym: InviteGym): boolean {
  return underAgeOn(dateOfBirth, dayInTz(at, gym.timezone), businessAppAge(gym.country));
}
