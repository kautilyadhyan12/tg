// The country a new business's form starts on (4d). The worst thing: India filled in for somebody who is not there, who is
// then shown India's prices, or an Indian owner shown dollars. The cases come from outside the code: every zone in IANA's
// own list of which country each is in, every older name IANA links to one, and every name two Postgres images know
// (`fixtures/time-zones/`), with what browsers that hide their zone send.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SUPPORTED_COUNTRIES, businessCountryOfZone } from "../src/index.js";

const listed = (file: string): string[] =>
  readFileSync(new URL(`./fixtures/time-zones/${file}`, import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => line !== "" && !line.startsWith("#"));

/** IANA's own answer: the country each zone is in. */
const countryOf = new Map<string, string>();
for (const line of listed("iana-zone-tab.txt")) {
  const [country, zone] = line.split(" ");
  if (country !== undefined && zone !== undefined) countryOf.set(zone, country);
}
/** An older name and the zones it is a link to. */
const links = new Map<string, string[]>();
for (const line of listed("iana-links.txt")) {
  const [, zone, name] = line.split(" ");
  if (zone !== undefined && name !== undefined) links.set(name, [...(links.get(name) ?? []), zone]);
}
const served = new Set<string>(SUPPORTED_COUNTRIES);
const servedOrNull = (country: string | undefined): string | null => (country !== undefined && served.has(country) ? country : null);

describe("the country a new business's form starts on", () => {
  it("every zone IANA lists starts the form on its own country, or on none where no business may be", () => {
    expect(countryOf.size).toBe(418);
    const wrong = [...countryOf].flatMap(([zone, country]) => {
      const got = businessCountryOfZone(zone);
      return got === servedOrNull(country) ? [] : [`${zone} is ${country}, the form says ${String(got)}`];
    });
    expect(wrong).toEqual([]);
  });

  it("every country a business may be in has a zone that starts the form on it", () => {
    const reached = new Set([...countryOf.keys()].map((zone) => businessCountryOfZone(zone)));
    expect([...served].filter((country) => !reached.has(country as (typeof SUPPORTED_COUNTRIES)[number]))).toEqual([]);
  });

  it("every older name a browser may still send is read as the place it names", () => {
    const older = [...links].filter(([name]) => !countryOf.has(name));
    expect(older.length).toBeGreaterThan(100);
    const wrong = older.flatMap(([name, zones]) => {
      const answers = new Set(zones.map((zone) => servedOrNull(countryOf.get(zone))));
      const got = businessCountryOfZone(name);
      return answers.has(got) ? [] : [`${name} links to ${zones.join(", ")}, the form says ${String(got)}`];
    });
    expect(wrong).toEqual([]);
  });

  it("no name a server knows starts the form on a country IANA does not put it in", () => {
    const names = new Set([...listed("postgres-debian-12.txt"), ...listed("postgres-debian-13.txt")]);
    expect(names.size).toBeGreaterThan(590);
    const unproved = [...names].filter(
      (name) => businessCountryOfZone(name) !== null && ![name, ...(links.get(name) ?? [])].some((zone) => countryOf.get(zone) === businessCountryOfZone(name)),
    );
    expect(unproved).toEqual([]);
  });

  it.each<[zone: string | null, country: string | null, why: string]>([
    ["Asia/Calcutta", "IN", "what Chrome calls India's zone"],
    ["asia/kolkata", "IN", "in small letters"],
    ["America/Coral_Harbour", "CA", "what Chrome calls Atikokan, Ontario"],
    ["US/Eastern", "US", "an older Linux laptop"],
    ["Asia/Colombo", null, "Sri Lanka, on India's clock"],
    ["Asia/Kathmandu", null, "Nepal"],
    ["Asia/Katmandu", null, "Nepal's older name"],
    ["Asia/Karachi", null, "Pakistan"],
    ["Asia/Dhaka", null, "Bangladesh"],
    ["Asia/Dubai", null, "the Emirates"],
    ["Europe/Berlin", null, "Germany"],
    ["Europe/Jersey", null, "Jersey, on London's clock"],
    ["America/Puerto_Rico", null, "Puerto Rico, its own country code"],
    ["UTC", null, "a browser that hides its zone"],
    ["Atlantic/Reykjavik", null, "Firefox, hiding its zone"],
    ["+05:30", null, "an offset is not a place"],
    ["Mars/Olympus", null, "no zone at all"],
    ["", null, "nothing"],
    [null, null, "a browser that cannot say"],
  ])("%s starts it on %s: %s", (zone, country, why) => {
    expect(businessCountryOfZone(zone), why).toBe(country);
  });
});
