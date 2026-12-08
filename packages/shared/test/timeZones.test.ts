// Time zones by the names every database knows (item 42). The worst thing: a member's workouts fail, or their steps are
// dropped, once the database is updated, or the rename moves somebody's day onto another clock. The cases come from
// outside the code: the names two Postgres images know and IANA's own links, read from the images on 2026-12-08
// (`fixtures/time-zones/`), every name Node itself gives, and names phones and browsers send, from every continent.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CURRENT_ZONE_NAMES, currentZoneName, sameZone } from "../src/index.js";

const listed = (file: string): string[] =>
  readFileSync(new URL(`./fixtures/time-zones/${file}`, import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => line !== "" && !line.startsWith("#"));
/** The names the newest image knows: Debian 13, without the old names. */
const newest = new Set(listed("postgres-debian-13.txt"));
/** The names the image before it knew, the old ones among them. */
const older = listed("postgres-debian-12.txt");
/** IANA's links: an older name and every zone the two images' files link it to. */
const linkedTo = new Map<string, Set<string>>();
for (const [kind, zone, name] of listed("iana-links.txt").map((line) => line.split(" "))) {
  if (kind === "L" && zone !== undefined && name !== undefined) linkedTo.set(name, (linkedTo.get(name) ?? new Set()).add(zone));
}

const resolved = (zone: string): string | null => {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};
const offsetReaders = new Map<string, Intl.DateTimeFormat>();
/** The zone's offset from UTC at an instant ("GMT+05:30"), as the platform's own time zone data says. */
const offsetAt = (zone: string, at: Date): string => {
  let reader = offsetReaders.get(zone);
  if (reader === undefined) {
    reader = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" });
    offsetReaders.set(zone, reader);
  }
  return reader.formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "";
};

describe("a time zone is kept by a name every database knows", () => {
  it("the fixtures are the lists measured: 487 names in the newest image, 600 in the one before, 113 of them gone", () => {
    const gone = older.filter((name) => !newest.has(name));
    expect([newest.size, older.length, gone.length]).toEqual([487, 600, 113]);
    expect(gone).toEqual(expect.arrayContaining(["Asia/Calcutta", "Europe/Kiev", "Asia/Saigon", "America/Buenos_Aires", "US/Eastern"]));
  });

  it("every name Node gives, and every name the older database knew, comes out as a name the newest database knows", () => {
    const names = new Set([...Intl.supportedValuesOf("timeZone"), ...older, ...older.flatMap((name) => resolved(name) ?? [])]);
    const refused = [...names].filter((name) => resolved(name) !== null).filter((name) => !newest.has(currentZoneName(name) ?? ""));
    expect(refused).toEqual([]);
    expect(Intl.supportedValuesOf("timeZone").every((name) => names.has(name))).toBe(true);
  });

  it("the list holds the 113 old names, each with the zone IANA links it to, which both images keep", () => {
    const gone = older.filter((name) => !newest.has(name));
    expect([...CURRENT_ZONE_NAMES.keys()].sort()).toEqual([...gone].sort());
    const wrong = [...CURRENT_ZONE_NAMES].filter(([name, now]) => !(linkedTo.get(name)?.has(now) ?? false) || !newest.has(now) || !older.includes(now));
    expect(wrong).toEqual([]);
  });

  it("each old name comes out as the zone the list links it to, in any letters", () => {
    const wrong = [...CURRENT_ZONE_NAMES].flatMap(([name, now]) =>
      currentZoneName(name) === now && currentZoneName(name.toLowerCase()) === now ? [] : [`${name} -> ${String(currentZoneName(name))}`],
    );
    expect(wrong).toEqual([]);
  });

  it("today's names stay as they are, in any letters, whatever this platform calls them (round one, L1)", () => {
    const today = [...newest].filter((name) => resolved(name) !== null);
    const moved = today.filter((name) => currentZoneName(name) !== name || currentZoneName(name.toLowerCase()) !== name);
    expect(moved).toEqual([]);
    expect(today.length).toBe(484);
    // Names Node calls by another: kept as sent.
    expect(["Etc/UTC", "America/Atikokan", "Europe/Nicosia", "Asia/Istanbul"].map((name) => [name, resolved(name), currentZoneName(name)])).toEqual([
      ["Etc/UTC", "UTC", "Etc/UTC"],
      ["America/Atikokan", "America/Coral_Harbour", "America/Atikokan"],
      ["Europe/Nicosia", "Asia/Nicosia", "Europe/Nicosia"],
      ["Asia/Istanbul", "Europe/Istanbul", "Asia/Istanbul"],
    ]);
  });

  it("a renamed zone keeps the same clock, every fortnight from 2000 to 2036", () => {
    const renamed = [...new Set([...older, ...Intl.supportedValuesOf("timeZone")])].filter((name) => {
      const now = currentZoneName(name);
      return now !== null && now !== name;
    });
    expect(renamed.length).toBeGreaterThanOrEqual(22);
    const moved: string[] = [];
    for (let t = Date.UTC(2000, 0, 1); t < Date.UTC(2037, 0, 1); t += 14 * 86_400_000) {
      const at = new Date(t);
      for (const name of renamed) {
        const now = currentZoneName(name) ?? "";
        if (offsetAt(name, at) !== offsetAt(now, at)) moved.push(`${name} -> ${now} at ${at.toISOString()}`);
      }
    }
    expect(moved).toEqual([]);
  });

  it("names phones and browsers send, from every continent, and names the list has never heard of", () => {
    const cases: [sent: string, kept: string | null, where: string][] = [
      ["Asia/Calcutta", "Asia/Kolkata", "India, as Node and Chrome give it"],
      ["Asia/Kolkata", "Asia/Kolkata", "India, as Android gives it"],
      ["asia/kolkata", "Asia/Kolkata", "typed in small letters"],
      ["Europe/Kiev", "Europe/Kyiv", "Ukraine, as Node gives it"],
      ["Europe/Kyiv", "Europe/Kyiv", "Ukraine, today's name"],
      ["Asia/Saigon", "Asia/Ho_Chi_Minh", "Vietnam"],
      ["Asia/Katmandu", "Asia/Kathmandu", "Nepal"],
      ["Asia/Rangoon", "Asia/Yangon", "Myanmar"],
      ["America/Buenos_Aires", "America/Argentina/Buenos_Aires", "Argentina"],
      ["America/Indianapolis", "America/Indiana/Indianapolis", "Indiana"],
      ["US/Eastern", "America/New_York", "an older phone in New York"],
      ["Canada/Pacific", "America/Vancouver", "an older phone in Vancouver"],
      ["America/Godthab", "America/Nuuk", "Greenland"],
      ["Atlantic/Faeroe", "Atlantic/Faroe", "the Faroe Islands"],
      ["Africa/Asmera", "Africa/Asmara", "Eritrea"],
      ["Pacific/Enderbury", "Pacific/Kanton", "Kiribati"],
      ["Australia/NSW", "Australia/Sydney", "an older phone in Sydney"],
      ["America/Sao_Paulo", "America/Sao_Paulo", "Brazil, never renamed"],
      ["Africa/Lagos", "Africa/Lagos", "Nigeria, never renamed"],
      ["Europe/London", "Europe/London", "the United Kingdom, never renamed"],
      ["America/Chicago", "America/Chicago", "Chicago, never renamed"],
      ["Pacific/Auckland", "Pacific/Auckland", "New Zealand, never renamed"],
      ["Etc/GMT-3", "Etc/GMT-3", "a fixed zone"],
      ["UTC", "UTC", "UTC"],
      ["Etc/UTC", "Etc/UTC", "UTC by its other name, which Node calls UTC"],
      ["America/Atikokan", "America/Atikokan", "Atikokan, which Node calls by its old name, Coral_Harbour"],
      ["US/Pacific-New", "America/Los_Angeles", "a name only the platform knows, as the platform names it"],
      ["IST", "Asia/Kolkata", "three letters only the platform knows"],
      ["+05:30", "+05:30", "an offset stays itself"],
      ["Mars/Olympus_Mons", null, "not a zone"],
      ["", null, "nothing"],
      ["posix/Asia/Kolkata", null, "a copy the newest database does not have"],
    ];
    expect(cases.map(([sent, , where]) => [where, currentZoneName(sent)])).toEqual(cases.map(([, kept, where]) => [where, kept]));
  });

  it("two names are one zone however each is spelled, and never when either is not a zone", () => {
    expect(sameZone("Asia/Calcutta", "Asia/Kolkata")).toBe(true);
    expect(sameZone("US/Eastern", "America/New_York")).toBe(true);
    expect(sameZone("Europe/Kiev", "Europe/Kyiv")).toBe(true);
    expect(sameZone("Asia/Kolkata", "Asia/Dhaka")).toBe(false);
    expect(sameZone("America/New_York", "America/Toronto")).toBe(false);
    expect(sameZone("Mars/Olympus_Mons", "Mars/Olympus_Mons")).toBe(false);
  });
});
