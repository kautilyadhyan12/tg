// The country a new business's form starts on (ROADMAP Stage 3 item 4d; Kd, 2026-12-17, rulings/2026-12-17-4d.md): the
// one the browser's time zone is in, where a business may be in it. The owner can choose another, and what they send is
// what the server keeps. A zone says where the device is set to, never where the person is, so it only fills the box.
import { APP_AGE_ZONES } from "./appAge.js";
import { SUPPORTED_COUNTRIES, type SupportedCountry } from "./orgs.js";
import { currentZoneName } from "./timeZones.js";

const ageZones = (country: SupportedCountry): readonly string[] => APP_AGE_ZONES[country] ?? [];

/** Each country's zones in IANA's zone.tab (tzdb 2026f), then the older names that are links to them and that
 *  `currentZoneName` keeps as they are ("America/Montreal"). A total Record: a country added to the business list does
 *  not compile without its zones. */
const BUSINESS_ZONES: Readonly<Record<SupportedCountry, readonly string[]>> = {
  US: [...ageZones("US"), "America/Atka", "America/Shiprock", "Pacific/Johnston"],
  IN: ["Asia/Kolkata"],
  CA: [
    ...ageZones("CA"), "America/Coral_Harbour", "America/Montreal", "America/Nipigon", "America/Pangnirtung", "America/Rainy_River",
    "America/Thunder_Bay", "America/Yellowknife",
  ],
  GB: [...ageZones("GB"), "Europe/Belfast"],
  IE: ageZones("IE"),
  FR: ageZones("FR"),
  ES: ageZones("ES"),
  AU: [
    "Antarctica/Macquarie", "Australia/Adelaide", "Australia/Brisbane", "Australia/Broken_Hill", "Australia/Darwin",
    "Australia/Eucla", "Australia/Hobart", "Australia/Lindeman", "Australia/Lord_Howe", "Australia/Melbourne",
    "Australia/Perth", "Australia/Sydney", "Australia/Canberra", "Australia/Currie", "Australia/Yancowinna",
  ],
  JP: ["Asia/Tokyo"],
};

const COUNTRY_OF: ReadonlyMap<string, SupportedCountry> = new Map(
  SUPPORTED_COUNTRIES.flatMap((country) => BUSINESS_ZONES[country].map((zone) => [zone, country] as const)),
);

/** The country a business's form starts on for this time zone, however its name is spelled ("Asia/Calcutta" is India's);
 *  null where the browser gives no zone, hides it ("UTC"), or is in a country no business may be in. */
export function businessCountryOfZone(zone: string | null): SupportedCountry | null {
  if (zone === null || zone === "") return null;
  const name = currentZoneName(zone);
  return name === null ? null : (COUNTRY_OF.get(name) ?? null);
}
