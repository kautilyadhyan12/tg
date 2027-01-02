import { businessCountryOfZone, countryOfTimeZone, currentZoneName } from '@app/shared';

/* A time zone in words a person knows: a place, and its hours from GMT that day. The code itself ("Asia/Kolkata") is what
   is saved, and is never shown. */

/** The countries a business may be in whose people keep one main clock: the country alone says which zone it is. The
 *  United States, Canada and Australia have several, so there the person's own computer says, or the person. */
const MAIN_ZONE = { IN: 'Asia/Kolkata', JP: 'Asia/Tokyo', GB: 'Europe/London', IE: 'Europe/Dublin', FR: 'Europe/Paris', ES: 'Europe/Madrid' };

const currentName = (zone) => currentZoneName(zone) ?? zone;

/** Whether two codes are one zone: "Asia/Calcutta" is "Asia/Kolkata". */
export const sameZone = (a, b) => a === b || currentName(a) === currentName(b);

const countryOf = (zone) => businessCountryOfZone(zone) ?? countryOfTimeZone(currentName(zone));

const COUNTRY_NAMES = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    return null;
  }
})();
const countryName = (code) => (code === null ? '' : (COUNTRY_NAMES?.of(code) ?? code));

function namePart(zone, style, now) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: style }).formatToParts(now);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

/** "GMT+5:30"; "GMT" for no hours from it, and for a zone this browser does not know nothing at all. */
export const hoursFromGmt = (zone, now) => namePart(zone, 'shortOffset', now).replace(/^UTC/, 'GMT').replace(/^GMT\+0$/, 'GMT');

/** "India", "New York, United States", "Knox, Indiana, United States", "Kathmandu". */
export function zonePlace(zone) {
  const name = currentName(zone);
  if (!name.includes('/') || name.startsWith('Etc/')) return '';
  const country = countryOf(zone);
  if (country !== null && MAIN_ZONE[country] !== undefined && sameZone(zone, MAIN_ZONE[country])) return countryName(country);
  const [city, ...within] = name.split('/').slice(1).reverse().map((part) => part.replace(/_/g, ' '));
  return [city, ...within, countryName(country)].filter((word) => word !== '').join(', ');
}

/** The whole line: "India · GMT+5:30". A code that is no place ("Etc/GMT+5") is its hours alone, and one this browser does
 *  not know is shown as it is kept, so nobody reads somebody else's zone. */
export function zoneWords(zone, now) {
  const place = zonePlace(zone);
  const hours = hoursFromGmt(zone, now);
  return hours === '' ? zone : [place, hours].filter((word) => word !== '').join(' · ');
}

/** The lines of the picker, each zone once however many names it has: the ones that must be there as they are spelled
 *  (`held`), then this browser's; the country's own first. `find` is what a search looks in, its other names among them. */
export function zoneChoices(zones, held, country, now) {
  const seen = new Map();
  const lines = [];
  const spelled = (zone) => ` ${zone.replace(/[/_]/g, ' ').toLowerCase()}`;
  for (const zone of [...held, ...zones]) {
    if (typeof zone !== 'string' || zone === '') continue;
    const same = seen.get(currentName(zone));
    if (same !== undefined) {
      same.find += spelled(zone);
      continue;
    }
    const own = countryOf(zone);
    const line = {
      value: zone,
      label: zoneWords(zone, now),
      here: own !== null && own === country,
      find: [zonePlace(zone), countryName(own), namePart(zone, 'longGeneric', now), hoursFromGmt(zone, now)].join(' ').toLowerCase() + spelled(zone) + spelled(currentName(zone)),
    };
    seen.set(currentName(zone), line);
    lines.push(line);
  }
  return lines.sort((a, b) => Number(b.here) - Number(a.here) || a.label.localeCompare(b.label, 'en'));
}

/** The lines every word typed is in: "new york", "india", "+5:30". */
export function findZones(choices, typed) {
  const words = typed.trim().toLowerCase().split(/\s+/).filter((word) => word !== '');
  return choices.filter((choice) => words.every((word) => choice.find.includes(word)));
}

/** The zone a new business's form fills in once its country is picked: this computer's where it is in that country, else
 *  the country's one main zone, else '' for the person to pick. Spelled as this browser's list spells it. */
export function zoneForCountry(country, detected, zones) {
  if (typeof detected === 'string' && detected !== '' && businessCountryOfZone(detected) === country) return detected;
  const main = MAIN_ZONE[country];
  if (main === undefined) return '';
  return zones.find((zone) => sameZone(zone, main)) ?? main;
}
