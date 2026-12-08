// Time zones by the names every database knows (item 42). IANA renames a zone now and then and keeps the old name as a
// link ("Asia/Calcutta" is "Asia/Kolkata", "Europe/Kiev" is "Europe/Kyiv", "US/Eastern" is "America/New_York"). Node,
// Android phones and the browsers still give some of the old names, and Postgres images from 2026-12-08 on (Debian 13,
// which leaves the old names to a package it does not install) refuse every one of them: a day worked out in one is an
// error. So the server keeps, and hands its database, today's name alone.

/** Every older name the newest Postgres image does not know, with the zone it is a link to: a zone both images keep
 *  (`test/fixtures/time-zones/`, read 2026-12-08), on the same clock. The server's migration of that day rewrites the
 *  names already kept with this same list (`apps/api/test/timeZones.migration.unit.test.ts`). */
export const CURRENT_ZONE_NAMES: ReadonlyMap<string, string> = new Map([
  ["Africa/Asmera", "Africa/Asmara"], ["America/Argentina/ComodRivadavia", "America/Argentina/Catamarca"],
  ["America/Buenos_Aires", "America/Argentina/Buenos_Aires"], ["America/Catamarca", "America/Argentina/Catamarca"],
  ["America/Cordoba", "America/Argentina/Cordoba"], ["America/Fort_Wayne", "America/Indiana/Indianapolis"],
  ["America/Godthab", "America/Nuuk"], ["America/Indianapolis", "America/Indiana/Indianapolis"],
  ["America/Jujuy", "America/Argentina/Jujuy"], ["America/Knox_IN", "America/Indiana/Knox"],
  ["America/Louisville", "America/Kentucky/Louisville"], ["America/Mendoza", "America/Argentina/Mendoza"],
  ["America/Rosario", "America/Argentina/Cordoba"], ["Antarctica/South_Pole", "Antarctica/McMurdo"],
  ["Asia/Ashkhabad", "Asia/Ashgabat"], ["Asia/Calcutta", "Asia/Kolkata"], ["Asia/Choibalsan", "Asia/Ulaanbaatar"],
  ["Asia/Chungking", "Asia/Shanghai"], ["Asia/Dacca", "Asia/Dhaka"], ["Asia/Katmandu", "Asia/Kathmandu"],
  ["Asia/Macao", "Asia/Macau"], ["Asia/Rangoon", "Asia/Yangon"], ["Asia/Saigon", "Asia/Ho_Chi_Minh"],
  ["Asia/Thimbu", "Asia/Thimphu"], ["Asia/Ujung_Pandang", "Asia/Makassar"], ["Asia/Ulan_Bator", "Asia/Ulaanbaatar"],
  ["Atlantic/Faeroe", "Atlantic/Faroe"], ["Australia/ACT", "Australia/Sydney"], ["Australia/LHI", "Australia/Lord_Howe"],
  ["Australia/NSW", "Australia/Sydney"], ["Australia/North", "Australia/Darwin"], ["Australia/Queensland", "Australia/Brisbane"],
  ["Australia/South", "Australia/Adelaide"], ["Australia/Tasmania", "Australia/Hobart"],
  ["Australia/Victoria", "Australia/Melbourne"], ["Australia/West", "Australia/Perth"], ["Brazil/Acre", "America/Rio_Branco"],
  ["Brazil/DeNoronha", "America/Noronha"], ["Brazil/East", "America/Sao_Paulo"], ["Brazil/West", "America/Manaus"],
  ["CET", "Europe/Brussels"], ["CST6CDT", "America/Chicago"], ["Canada/Atlantic", "America/Halifax"],
  ["Canada/Central", "America/Winnipeg"], ["Canada/Eastern", "America/Toronto"], ["Canada/Mountain", "America/Edmonton"],
  ["Canada/Newfoundland", "America/St_Johns"], ["Canada/Pacific", "America/Vancouver"], ["Canada/Saskatchewan", "America/Regina"],
  ["Canada/Yukon", "America/Whitehorse"], ["Chile/Continental", "America/Santiago"], ["Chile/EasterIsland", "Pacific/Easter"],
  ["Cuba", "America/Havana"], ["EET", "Europe/Athens"], ["EST", "America/Panama"], ["EST5EDT", "America/New_York"],
  ["Egypt", "Africa/Cairo"], ["Eire", "Europe/Dublin"], ["Europe/Kiev", "Europe/Kyiv"], ["Europe/Uzhgorod", "Europe/Kyiv"],
  ["Europe/Zaporozhye", "Europe/Kyiv"], ["GB", "Europe/London"], ["GB-Eire", "Europe/London"], ["GMT+0", "Etc/GMT"],
  ["GMT-0", "Etc/GMT"], ["GMT0", "Etc/GMT"], ["Greenwich", "Etc/GMT"], ["HST", "Pacific/Honolulu"],
  ["Hongkong", "Asia/Hong_Kong"], ["Iceland", "Atlantic/Reykjavik"], ["Iran", "Asia/Tehran"], ["Israel", "Asia/Jerusalem"],
  ["Jamaica", "America/Jamaica"], ["Japan", "Asia/Tokyo"], ["Kwajalein", "Pacific/Kwajalein"], ["Libya", "Africa/Tripoli"],
  ["MET", "Europe/Brussels"], ["MST", "America/Phoenix"], ["MST7MDT", "America/Denver"], ["Mexico/BajaNorte", "America/Tijuana"],
  ["Mexico/BajaSur", "America/Mazatlan"], ["Mexico/General", "America/Mexico_City"], ["NZ", "Pacific/Auckland"],
  ["NZ-CHAT", "Pacific/Chatham"], ["Navajo", "America/Denver"], ["PRC", "Asia/Shanghai"], ["PST8PDT", "America/Los_Angeles"],
  ["Pacific/Enderbury", "Pacific/Kanton"], ["Pacific/Ponape", "Pacific/Pohnpei"], ["Pacific/Truk", "Pacific/Chuuk"],
  ["Poland", "Europe/Warsaw"], ["Portugal", "Europe/Lisbon"], ["ROC", "Asia/Taipei"], ["ROK", "Asia/Seoul"],
  ["Singapore", "Asia/Singapore"], ["Turkey", "Europe/Istanbul"], ["UCT", "Etc/UTC"], ["US/Alaska", "America/Anchorage"],
  ["US/Aleutian", "America/Adak"], ["US/Arizona", "America/Phoenix"], ["US/Central", "America/Chicago"],
  ["US/East-Indiana", "America/Indiana/Indianapolis"], ["US/Eastern", "America/New_York"], ["US/Hawaii", "Pacific/Honolulu"],
  ["US/Indiana-Starke", "America/Indiana/Knox"], ["US/Michigan", "America/Detroit"], ["US/Mountain", "America/Denver"],
  ["US/Pacific", "America/Los_Angeles"], ["US/Samoa", "Pacific/Pago_Pago"], ["Universal", "Etc/UTC"], ["W-SU", "Europe/Moscow"],
  ["WET", "Europe/Lisbon"], ["Zulu", "Etc/UTC"],
]);

/** Names already worked out: asking the platform costs about 70 µs a name (measured 2026-12-08), and a request may
 *  name one zone forty times. Never more than 1,000, whatever is sent. */
const workedOut = new Map<string, string | null>();

/** The zone's name as every database knows it ("Asia/Calcutta" and "asia/kolkata" are "Asia/Kolkata", "US/Eastern" is
 *  "America/New_York"); null for a name that is not a time zone. An offset ("+05:30") stays itself. */
export function currentZoneName(zone: string): string | null {
  const known = workedOut.get(zone);
  if (known !== undefined) return known;
  let name: string | null;
  try {
    const own = new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
    name = CURRENT_ZONE_NAMES.get(own) ?? own;
  } catch {
    name = null;
  }
  if (workedOut.size < 1000) workedOut.set(zone, name);
  return name;
}

/** Whether two names are one zone, however each is spelled ("Asia/Calcutta" and "Asia/Kolkata"). */
export function sameZone(a: string, b: string): boolean {
  const name = currentZoneName(a);
  return name !== null && name === currentZoneName(b);
}
