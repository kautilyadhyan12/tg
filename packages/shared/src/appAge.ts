// The app's age and "I agree" at the start (ROADMAP Stage 5 14e-i; Kd, 2026-12-05,
// rulings/2026-12-05-14e-plan.md and rulings/2026-12-05-14e-i.md).
//
// KWAZO is for 16 and over where a country's own law has been read and lets a person of 16
// agree for themselves, and for 18 and over everywhere else: India's law asks a parent's
// verified consent under 18, and a country nobody has read is taken as 18. Never under 13
// anywhere. The person gives a date of birth once, on Before you start, so the age goes up by
// itself; the server works the age out on the person's own day.
import { z } from "zod";
import { CURRENT_DISCLAIMER_VERSION } from "./health.js";
import { LEGAL_UPDATED_ON } from "./legal.js";
import { ADULT_AGE } from "./users.js";

/** The lowest age the app takes anywhere (Kd, 2026-12-05). */
export const APP_AGE_LOWEST = 16;

/** One country's age, with the law it was read from. `age` is the app's age there: never
 *  under APP_AGE_LOWEST, whatever lower age the law allows. */
export interface AppAgeLaw {
  age: number;
  law: string;
  source: string;
}

const GDPR: AppAgeLaw = {
  age: APP_AGE_LOWEST,
  law: "GDPR Article 8(1): a child of 16 agrees alone; a member state may set a lower age, never under 13 (read 2026-12-05)",
  source: "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32016R0679",
};

/** The countries whose law has been read, by ISO 3166 code. Any other country is 18. */
export const APP_AGE_LAWS: Readonly<Record<string, AppAgeLaw>> = {
  US: {
    age: APP_AGE_LOWEST,
    law: "COPPA, 16 CFR 312.2: a child is under 13 (read 2026-12-05). The states' app store laws are the store's age check, 14e-iii",
    source: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312/section-312.2",
  },
  CA: {
    age: APP_AGE_LOWEST,
    law: "PIPEDA, the Privacy Commissioner's consent guidelines: a parent agrees for anyone under 13 (read 2026-12-05). Quebec's P-39.1 s 4.1 is said to say 14; its site refused to be read",
    source: "https://www.priv.gc.ca/en/privacy-topics/collecting-personal-information/consent/gl_omc_201805/",
  },
  GB: {
    age: APP_AGE_LOWEST,
    law: "UK GDPR Article 8(1): 13 (read 2026-12-05)",
    source: "https://www.legislation.gov.uk/eur/2016/679/article/8",
  },
  IN: {
    age: ADULT_AGE,
    law: "Digital Personal Data Protection Act 2023, s 2(f): a child has not completed eighteen years; s 9(1): verifiable consent of the parent before processing (read 2026-12-05)",
    source: "https://www.trai.gov.in/sites/default/files/2024-09/DPDT_11082024.pdf",
  },
  AT: GDPR, BE: GDPR, BG: GDPR, HR: GDPR, CY: GDPR, CZ: GDPR, DK: GDPR, EE: GDPR, FI: GDPR, FR: GDPR,
  DE: GDPR, GR: GDPR, HU: GDPR, IE: GDPR, IT: GDPR, LV: GDPR, LT: GDPR, LU: GDPR, MT: GDPR, NL: GDPR,
  PL: GDPR, PT: GDPR, RO: GDPR, SK: GDPR, SI: GDPR, ES: GDPR, SE: GDPR,
};

/** The time zones of the countries read at 16, from IANA's zone.tab (tzdb 2026f): the phone's
 *  zone says where it is. A zone not here gives no country, so it counts as 18. */
export const APP_AGE_ZONES: Readonly<Record<string, readonly string[]>> = {
  AT: ["Europe/Vienna"],
  BE: ["Europe/Brussels"],
  BG: ["Europe/Sofia"],
  HR: ["Europe/Zagreb"],
  CY: ["Asia/Famagusta", "Asia/Nicosia"],
  CZ: ["Europe/Prague"],
  DK: ["Europe/Copenhagen"],
  EE: ["Europe/Tallinn"],
  FI: ["Europe/Helsinki"],
  FR: ["Europe/Paris"],
  DE: ["Europe/Berlin", "Europe/Busingen"],
  GR: ["Europe/Athens"],
  HU: ["Europe/Budapest"],
  IE: ["Europe/Dublin"],
  IT: ["Europe/Rome"],
  LV: ["Europe/Riga"],
  LT: ["Europe/Vilnius"],
  LU: ["Europe/Luxembourg"],
  MT: ["Europe/Malta"],
  NL: ["Europe/Amsterdam"],
  PL: ["Europe/Warsaw"],
  PT: ["Atlantic/Azores", "Atlantic/Madeira", "Europe/Lisbon"],
  RO: ["Europe/Bucharest"],
  SK: ["Europe/Bratislava"],
  SI: ["Europe/Ljubljana"],
  ES: ["Africa/Ceuta", "Atlantic/Canary", "Europe/Madrid"],
  SE: ["Europe/Stockholm"],
  US: [
    "America/Adak", "America/Anchorage", "America/Boise", "America/Chicago", "America/Denver", "America/Detroit",
    "America/Indiana/Indianapolis", "America/Indiana/Knox", "America/Indiana/Marengo", "America/Indiana/Petersburg",
    "America/Indiana/Tell_City", "America/Indiana/Vevay", "America/Indiana/Vincennes", "America/Indiana/Winamac",
    "America/Juneau", "America/Kentucky/Louisville", "America/Kentucky/Monticello", "America/Los_Angeles",
    "America/Menominee", "America/Metlakatla", "America/New_York", "America/Nome", "America/North_Dakota/Beulah",
    "America/North_Dakota/Center", "America/North_Dakota/New_Salem", "America/Phoenix", "America/Sitka",
    "America/Yakutat", "Pacific/Honolulu",
  ],
  CA: [
    "America/Atikokan", "America/Blanc-Sablon", "America/Cambridge_Bay", "America/Creston", "America/Dawson",
    "America/Dawson_Creek", "America/Edmonton", "America/Fort_Nelson", "America/Glace_Bay", "America/Goose_Bay",
    "America/Halifax", "America/Inuvik", "America/Iqaluit", "America/Moncton", "America/Rankin_Inlet", "America/Regina",
    "America/Resolute", "America/St_Johns", "America/Swift_Current", "America/Toronto", "America/Vancouver",
    "America/Whitehorse", "America/Winnipeg",
  ],
  GB: ["Europe/London"],
};

const COUNTRY_OF_ZONE: ReadonlyMap<string, string> = new Map(
  Object.entries(APP_AGE_ZONES).flatMap(([country, zones]) => zones.map((zone) => [zone, country] as const)),
);

/** The country a phone's time zone is in, or null where it is not one of the countries read. */
export function countryOfTimeZone(zone: string | null): string | null {
  return zone === null ? null : (COUNTRY_OF_ZONE.get(zone) ?? null);
}

/** The region of a language tag ("en-US", "en_IN", "zh-Hant-TW" → "US", "IN", "TW"), or null. */
export function countryOfLocale(tag: string | null): string | null {
  if (tag === null) return null;
  const parts = tag.split(/[-_]/);
  for (const part of parts.slice(1)) {
    if (part.length === 1) break; // an extension ("-u-…") starts here: no region came before it
    if (/^[A-Za-z]{2}$/.test(part)) return part.toUpperCase();
  }
  return null;
}

/** The app's age for a person the phone places in these countries: the HIGHEST of them, and 18
 *  for a country not read or not known. Nothing known is 18. */
export function appAgeFor(countries: readonly (string | null)[]): number {
  if (countries.length === 0) return ADULT_AGE;
  return Math.max(...countries.map((country) => (country === null ? ADULT_AGE : (APP_AGE_LAWS[country]?.age ?? ADULT_AGE))));
}

/** The age a business invites people from and lets them join in the app (14e-ii): the app's age for the business's own
 *  country (`gyms.country`), so 16 where that country's law was read and 18 in India, in a country nobody has read, and
 *  for a business whose country was never asked. Read every time, so a business that changes its country is held to
 *  the new one at once. */
export const businessAppAge = (country: string | null): number => appAgeFor([country]);

const leap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Whole years from a date of birth to `today` (both 'YYYY-MM-DD'), or null for a date in any
 *  other shape or after today. Somebody born on 29 February has their birthday on 1 March in a
 *  year without one, as `turnsAgeOn` counts it. */
export function ageOn(dateOfBirth: string, today: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || !/^\d{4}-\d{2}-\d{2}$/.test(today) || dateOfBirth > today) return null;
  const year = Number(today.slice(0, 4));
  const born = dateOfBirth.slice(5);
  const birthday = born === "02-29" && !leap(year) ? "03-01" : born;
  return year - Number(dateOfBirth.slice(0, 4)) - (today.slice(5) < birthday ? 1 : 0);
}

/** Under 18 on `today` by this date of birth. */
export const under18On = (dateOfBirth: string, today: string): boolean => {
  const age = ageOn(dateOfBirth, today);
  return age !== null && age < ADULT_AGE;
};

/** A real calendar date 'YYYY-MM-DD' from 1900 on. "Not after today" is the server's check, on
 *  the person's own day. */
export const dateOfBirthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD")
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number);
    if (y === undefined || m === undefined || d === undefined || y < 1900) return false;
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }, { message: "not a real date" });

/** The words on the parent's tick, by version. NEVER edit a version in place: add the next. */
export const PARENT_WORDINGS: Readonly<Record<string, string>> = {
  v1: "You're under 18. A parent or guardian needs to agree to the Terms of Use and the Privacy Policy too. Check with them, and with a doctor, before you start. My parent or guardian agrees.",
};
export const CURRENT_PARENT_VERSION = "v1";

/** The version of the Terms of Use and of the Privacy Policy a person agrees to: the day their
 *  words last changed. Kept with the agreement; a later day stops nobody who agreed to an earlier one:
 *  they are told, and using the app after it takes effect is agreeing (Terms 11.5, Privacy 15.3;
 *  Kd, 2026-12-06, replacing 2026-12-05's "asks everybody once more"). */
export const TERMS_VERSION = LEGAL_UPDATED_ON;
export const PRIVACY_VERSION = LEGAL_UPDATED_ON;

/** Everything Before you start asks, as one mark a phone keeps once the server has said the person
 *  gave it. */
export const START_VERSION = `${CURRENT_DISCLAIMER_VERSION.sign_up}|${TERMS_VERSION}|${PRIVACY_VERSION}|${CURRENT_PARENT_VERSION}`;

/** Whether a mark the phone kept still lets the person straight in, with no check and no signal: the fitness notice's and
 *  the parent's words are today's. A later date of the Terms or the Privacy Policy is not asked again (Kd, 2026-12-06). */
export function startMarkCovers(mark: string | null): boolean {
  if (mark === null) return false;
  const [note, terms, privacy, parent] = mark.split("|");
  return note === CURRENT_DISCLAIMER_VERSION.sign_up && terms !== undefined && privacy !== undefined && parent === CURRENT_PARENT_VERSION;
}

const versionSchema = z.string().regex(/^v\d{1,4}$/, "expected v<number>");
const documentVersionSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

/** Before you start's one request: the date of birth and the ticks, sent together when the person
 *  presses Continue, so nothing is kept before the server knows the age. The time zone and the
 *  language tag are the phone's own, and say where it is. */
export const startRequestSchema = z
  .object({
    dateOfBirth: dateOfBirthSchema,
    timeZone: z.string().trim().min(1).max(64).nullable(),
    locale: z.string().trim().min(1).max(64).nullable(),
    agreed: z
      .object({
        note: versionSchema,
        terms: documentVersionSchema,
        privacy: documentVersionSchema,
        parent: versionSchema.optional(),
      })
      .strict(),
    appVersion: z.string().trim().min(1).max(40),
  })
  .strict();
export type StartRequest = z.infer<typeof startRequestSchema>;

/** `started`: kept, the app opens. `turned_away`: under the app's age; the account is gone and
 *  nothing about the person is kept. Not strict, so a field added later reads on an old phone. */
export const startResponseSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("started") }),
  z.object({ result: z.literal("turned_away") }),
]);
export type StartResponse = z.infer<typeof startResponseSchema>;

/** Settings' Change (14e-i-c; Kd, 2026-12-06, as Strava does): a new date of birth, checked as Before you start checks
 *  it, so it comes with the same facts: the phone's time zone and language tag, which say where it is, and the parent's
 *  agreement where the new date makes the person under 18. */
export const dateOfBirthChangeSchema = z
  .object({
    dateOfBirth: dateOfBirthSchema,
    timeZone: z.string().trim().min(1).max(64).nullable(),
    locale: z.string().trim().min(1).max(64).nullable(),
    parent: versionSchema.optional(),
    appVersion: z.string().trim().min(1).max(40),
  })
  .strict();
export type DateOfBirthChange = z.infer<typeof dateOfBirthChangeSchema>;

/** `saved`: the date the server now holds. `turned_away`: under the app's age; the account is gone and nothing about the
 *  person is kept, as on Before you start. Not strict, so a field added later reads on an old phone. */
export const dateOfBirthChangedSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("saved"), dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ result: z.literal("turned_away") }),
]);
export type DateOfBirthChanged = z.infer<typeof dateOfBirthChangedSchema>;

/** A change the app never makes (Kd, 2026-12-06): from a date that makes the person under 18 to one that makes them 18
 *  or over, which would switch the under-18 limits off on their word alone, as Instagram asks for proof of. KWAZO
 *  makes it on writing. Under 18 on ANY of `days` counts (the phone's day and the account's, which differ across an
 *  18th birthday), so the refusal errs on the side of the limits; a date after one of the days is never "18 or over"
 *  (it is refused as no date at all). Their 18th birthday lifts the limits by itself, with nothing to change. */
export function adultOnlyByUs(before: string, after: string, days: readonly string[]): boolean {
  const minor = (dateOfBirth: string) =>
    days.some((day) => {
      const age = ageOn(dateOfBirth, day);
      return age === null || age < ADULT_AGE;
    });
  return minor(before) && !minor(after);
}

/** How long a phone or a browser that turned somebody away shows only the sorry, so the same
 *  person cannot type an older year straight away. */
export const TURNED_AWAY_HOURS = 24;

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** "3 March 2009". */
export function dateOfBirthText(dateOfBirth: string): string {
  const month = MONTH_NAMES[Number(dateOfBirth.slice(5, 7)) - 1] ?? "";
  return `${String(Number(dateOfBirth.slice(8, 10)))} ${month} ${dateOfBirth.slice(0, 4)}`;
}

/** The order of the three boxes: month first where the language tag says the US. */
export function dateBoxOrder(tag: string | null): readonly ["day" | "month" | "year", "day" | "month" | "year", "day" | "month" | "year"] {
  return countryOfLocale(tag) === "US" ? ["month", "day", "year"] : ["day", "month", "year"];
}

/** The days a month has: 29 in February of a leap year, and 31 while the month is not chosen. */
export function daysInMonth(month: number | null, year: number | null): number {
  if (month === null) return 31;
  if (month === 2) return year !== null && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** The years a person can be born in, newest first: this year back to 1900, the first the server takes. */
export function birthYears(thisYear: number): number[] {
  const years: number[] = [];
  for (let year = thisYear; year >= 1900; year -= 1) years.push(year);
  return years;
}

/** A month's first three letters, for a wheel: "Sep". */
export const MONTH_SHORT = MONTH_NAMES.map((name) => name.slice(0, 3));

/** The day, month and year as picked, made a date, or null while they are not one. */
export function typedDateOfBirth(day: string, month: string, year: string): string | null {
  if (!/^\d{1,2}$/.test(day.trim()) || !/^\d{1,2}$/.test(month.trim()) || !/^\d{4}$/.test(year.trim())) return null;
  const value = `${year.trim()}-${month.trim().padStart(2, "0")}-${day.trim().padStart(2, "0")}`;
  return dateOfBirthSchema.safeParse(value).success ? value : null;
}

/** Every line Before you start, setup, Settings and Updates add, said the same on the phone and
 *  the website. No line names the app's age before a date is given. */
export const START_WORDS = {
  heading: "Before you start",
  dateLabel: "Date of birth",
  day: "Day",
  month: "Month",
  year: "Year",
  done: "Done",
  notADate: "Enter a real date of birth.",
  agreeBefore: "By pressing Agree and continue, you agree to the ",
  terms: "Terms of Use",
  agreeMiddle: " and the ",
  privacy: "Privacy Policy",
  agreeAfter: ", and confirm you've read the note above.",
  agreeButton: "Agree and continue",
  parentTitle: "You're under 18",
  parentText: "A parent or guardian needs to agree to the Terms of Use and the Privacy Policy too. Check with them, and with a doctor, before you start.",
  parentTick: "My parent or guardian agrees",
  stillToDo: "Choose your date of birth to continue.",
  parentStillToDo: "Tick the box for your parent or guardian to continue.",
  turnedAwayTitle: "Sorry, you can't use KWAZO yet",
  turnedAwayText: "We've deleted your account and haven't kept any of your details.",
  setupAgeNote: "From your date of birth",
  settingsLabel: "Date of birth",
  /** Settings (14e-i-c). */
  changeDate: "Change date of birth",
  saveDate: "Save date of birth",
  dateSaved: "Your date of birth is saved.",
  /** Before you start's box on a date already saved. */
  keptInSettings: "You can change it in Settings.",
  /** In Settings' box, under 18, on a date that makes them 18 or over: the address follows on its own line. */
  adultByUs: "To change to a date that makes you 18 or over, write to us at",
  noPhotos: "You can add photos to posts once you're 18.",
} as const;

/** The agreement's words as the person reads them above Agree and continue, kept on its rows; the documents'
 *  version is their date. */
export const AGREEMENT_WORDING = `${START_WORDS.agreeBefore}${START_WORDS.terms}${START_WORDS.agreeMiddle}${START_WORDS.privacy}${START_WORDS.agreeAfter}`;
