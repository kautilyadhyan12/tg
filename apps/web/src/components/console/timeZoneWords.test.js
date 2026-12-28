// A time zone in words (33c). The places are real ones, most of them in no list in the code; the hours are each country's
// own, written here by hand for one day in January and one in July.
import { describe, expect, it } from 'vitest';
import { findZones, hoursFromGmt, sameZone, zoneChoices, zoneForCountry, zoneWords } from './timeZoneWords';

const JANUARY = new Date('2027-01-15T12:00:00Z');
const JULY = new Date('2027-07-15T12:00:00Z');
const HERE = Intl.supportedValuesOf('timeZone');

describe('the words of a zone', () => {
  it.each([
    ['Asia/Kolkata', 'India · GMT+5:30', 'India · GMT+5:30'],
    ['Asia/Calcutta', 'India · GMT+5:30', 'India · GMT+5:30'],
    ['Asia/Tokyo', 'Japan · GMT+9', 'Japan · GMT+9'],
    ['Europe/London', 'United Kingdom · GMT', 'United Kingdom · GMT+1'],
    ['Europe/Dublin', 'Ireland · GMT', 'Ireland · GMT+1'],
    ['America/New_York', 'New York, United States · GMT-5', 'New York, United States · GMT-4'],
    ['America/Phoenix', 'Phoenix, United States · GMT-7', 'Phoenix, United States · GMT-7'],
    ['America/Indiana/Knox', 'Knox, Indiana, United States · GMT-6', 'Knox, Indiana, United States · GMT-5'],
    ['America/St_Johns', 'St Johns, Canada · GMT-3:30', 'St Johns, Canada · GMT-2:30'],
    ['Atlantic/Canary', 'Canary, Spain · GMT', 'Canary, Spain · GMT+1'],
    ['Australia/Adelaide', 'Adelaide, Australia · GMT+10:30', 'Adelaide, Australia · GMT+9:30'],
    // In no list of countries the code has:
    ['Asia/Kathmandu', 'Kathmandu · GMT+5:45', 'Kathmandu · GMT+5:45'],
    ['Asia/Dubai', 'Dubai · GMT+4', 'Dubai · GMT+4'],
    ['Asia/Singapore', 'Singapore · GMT+8', 'Singapore · GMT+8'],
    ['Africa/Nairobi', 'Nairobi · GMT+3', 'Nairobi · GMT+3'],
    ['America/Argentina/Buenos_Aires', 'Buenos Aires, Argentina · GMT-3', 'Buenos Aires, Argentina · GMT-3'],
    ['America/Port-au-Prince', 'Port-au-Prince · GMT-5', 'Port-au-Prince · GMT-4'],
    ['America/Sao_Paulo', 'Sao Paulo · GMT-3', 'Sao Paulo · GMT-3'],
    ['Pacific/Auckland', 'Auckland · GMT+13', 'Auckland · GMT+12'],
  ])('%s', (zone, january, july) => expect([zoneWords(zone, JANUARY), zoneWords(zone, JULY)]).toEqual([january, july]));

  // "Etc/GMT+5" is five hours BEHIND: its name, read as words, would say the opposite of its clock.
  it.each([
    ['Etc/GMT+5', 'GMT-5'],
    ['Etc/GMT-10', 'GMT+10'],
    ['UTC', 'GMT'],
    ['Mars/Olympus_Mons', 'Mars/Olympus_Mons'],
  ])('%s, which is no place, is %s', (zone, words) => expect(zoneWords(zone, JANUARY)).toBe(words));
});

describe('the lines of the picker', () => {
  const lines = zoneChoices(HERE, ['Asia/Kolkata', null, ''], 'US', JANUARY);
  it('every zone this browser knows is there once, whatever it is called', () => {
    expect(HERE.filter((zone) => lines.filter((line) => sameZone(line.value, zone)).length !== 1)).toEqual([]);
    expect(lines.filter((line) => line.label.startsWith('India ·'))).toEqual([expect.objectContaining({ value: 'Asia/Kolkata' })]);
  });
  it("no two lines read the same, and the country's own come first", () => {
    const words = lines.map((line) => line.label);
    expect(words.filter((w, i) => words.indexOf(w) !== i)).toEqual([]);
    const own = lines.filter((line) => line.label.includes('United States')).length;
    expect(own).toBeGreaterThan(5);
    expect(lines.slice(0, own).every((line) => line.label.includes('United States'))).toBe(true);
  });
  it.each([
    ['new york', 'America/New_York'],
    ['  New   YORK ', 'America/New_York'],
    ['india', 'Asia/Kolkata'],
    ['calcutta', 'Asia/Kolkata'],
    ['eastern', 'America/New_York'],
    ['+5:45', 'Asia/Kathmandu'],
    ['germany', 'Europe/Berlin'],
    ['buenos aires', 'America/Argentina/Buenos_Aires'],
  ])('a search for %j finds %s', (typed, zone) => expect(findZones(lines, typed).some((line) => sameZone(line.value, zone))).toBe(true));
});

describe('the zone a new business starts on, once its country is picked', () => {
  it.each([
    ['IN', 'America/New_York', 'Asia/Kolkata'],
    ['GB', 'Asia/Kolkata', 'Europe/London'],
    ['IE', 'Europe/London', 'Europe/Dublin'],
    ['FR', null, 'Europe/Paris'],
    ['ES', 'Atlantic/Canary', 'Atlantic/Canary'],
    ['US', 'America/Denver', 'America/Denver'],
    ['CA', 'America/St_Johns', 'America/St_Johns'],
  ])('%s, on a computer set to %s, is %s', (country, detected, zone) => expect(sameZone(zoneForCountry(country, detected, HERE), zone)).toBe(true));
  // Several clocks, and nothing to say which: asked, never guessed.
  it.each([['US'], ['CA'], ['AU']])('%s, on a computer set to India, is left for the person', (country) => expect(zoneForCountry(country, 'Asia/Calcutta', HERE)).toBe(''));
  it("is one of this browser's own names, so the list shows it chosen", () => expect(HERE).toContain(zoneForCountry('IN', 'Europe/Paris', HERE)));
  it('the hours follow the season', () => expect([hoursFromGmt('Europe/Paris', JANUARY), hoursFromGmt('Europe/Paris', JULY)]).toEqual(['GMT+1', 'GMT+2']));
});
