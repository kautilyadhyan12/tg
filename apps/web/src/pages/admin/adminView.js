// The admin page's words (ROADMAP Stage 2 item 14a-i), worked out here so the table test reads
// them as the page shows them.
import { sameZone } from '@app/shared';

export const FEATURES = {
  meal_scan: { label: 'Meal scans', words: 'meal scans' },
  route_gen: { label: 'Route plans', words: 'route plans' },
};

export const NAMES_SHOWN = 5;

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });

export const dateWords = (iso) => day.format(new Date(iso));

/** "10:50 pm", or "5:56 am tomorrow" when the admin page's 12 hours end on the next day. */
export function openUntilWords(iso, now = new Date()) {
  const until = new Date(iso);
  return `${time.format(until)}${until.toDateString() === now.toDateString() ? '' : ' tomorrow'}`;
}
export const dateTimeWords = (iso) => (iso === null ? 'Not recorded' : `${day.format(new Date(iso))}, ${time.format(new Date(iso))}`);

const people = (n) => (n === 1 ? '1 person' : `${String(n)} people`);

const STORE = { google_play: 'on Google Play', app_store: 'on the App Store', elsewhere: 'outside the app stores' };

/** The person's own KWAZO Pro: how they pay, where, and the day it renews or ends (14c). */
function ownWords(own) {
  const on = own.periodEnd === null ? null : dateWords(own.periodEnd);
  if (own.from === 'gift') return `Pro, free from you${on === null ? '' : ` until ${on}`}, given in RevenueCat`;
  const paid = `Pro, paid ${own.interval === 'year' ? 'yearly' : 'monthly'} ${STORE[own.from]}`;
  if (own.status === 'past_due') return `${paid}, the last payment failed`;
  return on === null ? paid : `${paid}, ${own.renews ? 'renews' : 'ends'} ${on}`;
}

/** What the person has: KWAZO Pro they pay for, KWAZO Pro free from Kd, the businesses that cover them, or Free (14c). */
export function planWords(person) {
  const parts = [];
  if (person.own !== null) parts.push(ownWords(person.own));
  if (person.giftUntil !== null) parts.push(`Pro, free from you until ${dateWords(person.giftUntil)}`);
  if (person.gyms.length > 0) parts.push(`Covered by ${person.gyms.join(', ')}`);
  return parts.length === 0 ? 'Free' : parts.join(' · ');
}

/** The list's filters (14c): the server's name for each kind, the words on its button, and nobody's words under it. */
export const PLAN_FILTERS = [
  { plan: null, count: 'everyone', label: 'Everyone', nobody: 'Nobody has signed up yet.' },
  { plan: 'paying', count: 'paying', label: 'Paying', nobody: 'Nobody pays for KWAZO Pro yet.' },
  { plan: 'gift', count: 'gift', label: 'Pro free from you', nobody: 'Nobody has KWAZO Pro free from you. Tick people and press Give KWAZO Pro free.' },
  { plan: 'business', count: 'business', label: 'Covered by a business', nobody: 'Nobody is covered by a business yet.' },
  { plan: 'free', count: 'free', label: 'Free', nobody: 'Nobody is on the free plan.' },
];

/** "15 a day", "3 a month", "5 in a free trial" (a member of a business on its free trial, 4a-i), and
 *  whether the number is Kd's own. */
export function allowanceWords(allowance) {
  const per = allowance.window === 'trial' ? 'in a free trial' : `a ${allowance.window}`;
  return `${String(allowance.limit)} ${per}${allowance.yours ? ' · set by you' : ''}`;
}

/** "Asha, Ben and 3 more"; with `all`, every name. */
export function namesWords(list, all = false) {
  const names = list.map((p) => p.name || p.email || 'No name');
  if (all || names.length <= NAMES_SHOWN) return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, NAMES_SHOWN).join(', ')} and ${String(names.length - NAMES_SHOWN)} more`;
}

const allowanceOf = (person, feature) => (feature === 'meal_scan' ? person.mealScans : person.routePlans);

/** Before a press: who will change and who will not, with the reason, in the box's words.
 *  `perDay` null is "back to their plan's number". */
export function confirmWords(chosen, feature, perDay) {
  const what = FEATURES[feature].words;
  const already = (p) => {
    const a = allowanceOf(p, feature);
    return perDay === null ? !a.yours : a.yours && a.window === 'day' && a.limit === perDay;
  };
  const change = chosen.filter((p) => !already(p));
  const stay = chosen.filter(already);
  const question =
    perDay === null
      ? `Put ${people(change.length)} back on their plan's ${what}?`
      : `Give ${people(change.length)} ${String(perDay)} ${what} a day?`;
  const stayReason = perDay === null ? `already on their plan's ${what}` : `already ${String(perDay)} a day`;
  return {
    change,
    stay,
    question,
    changeLine: change.length === 0 ? null : namesWords(change),
    stayLine: stay.length === 0 ? null : `No change for ${namesWords(stay)}: ${stayReason}.`,
  };
}

/** After a press, in the same place: what happened, in one sentence or two. */
export function doneWords(result, feature, perDay) {
  const what = FEATURES[feature].words;
  const parts = [];
  if (result.changed === 0) parts.push('Nothing changed.');
  else if (perDay === null) parts.push(`${people(result.changed)} ${result.changed === 1 ? 'is' : 'are'} back on their plan's ${what}.`);
  else parts.push(`${people(result.changed)} now ${result.changed === 1 ? 'has' : 'have'} ${String(perDay)} ${what} a day.`);
  if (result.unchanged > 0) parts.push(`${people(result.unchanged)} already had it.`);
  if (result.notFound > 0) parts.push(`${people(result.notFound)} could not be changed: the account was deleted.`);
  return parts.join(' ');
}

// ── KWAZO Pro free from Kd (14c) ─────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;
const daysWords = (n) => (n === 1 ? '1 day' : `${String(n)} days`);

/** People put together by the words that follow their names, in the order those words first come. */
function together(list, after) {
  const lines = new Map();
  for (const p of list) {
    const words = after(p);
    lines.set(words, [...(lines.get(words) ?? []), p]);
  }
  return [...lines].map(([words, those]) => ({ people: those, after: words }));
}

/** Before giving: each person with the day theirs will end (added to the days they already have free), and who will not
 *  change and why. The server works the days out again itself and leaves out anybody who has bought it meanwhile. */
export function giveWords(chosen, days, now = Date.now()) {
  const change = chosen.filter((p) => p.own === null);
  return {
    change,
    question: `Give ${people(change.length)} KWAZO Pro free for ${daysWords(days)}?`,
    lines: together(change, (p) => {
      const from = p.giftUntil === null ? now : Math.max(now, new Date(p.giftUntil).getTime());
      const until = dateWords(new Date(from + days * DAY_MS).toISOString());
      return p.giftUntil === null ? `: until ${until}.` : `: until ${until}, added to the days they already have.`;
    }),
    will: "It ends by itself on that day. They aren't emailed: Settings in their app shows KWAZO Pro and the day it ends.",
    stay: together(chosen.filter((p) => p.own !== null), (p) => (p.own.from === 'gift' ? ': given KWAZO Pro in RevenueCat already.' : ': already paying for KWAZO Pro.')),
  };
}

/** After giving, in the same place. */
export function giveDoneWords(result, asked) {
  const ends = new Map(result.given.map((g) => [g.id, dateWords(g.until)]));
  const got = asked.filter((p) => ends.has(p.id));
  const days = new Set(ends.values());
  const parts = [];
  if (got.length === 0) parts.push('Nothing changed.');
  else parts.push(`${namesWords(got)} now ${got.length === 1 ? 'has' : 'have'} KWAZO Pro free${days.size === 1 ? ` until ${[...days][0]}` : ''}.`);
  if (result.hadOwn > 0) parts.push(`${people(result.hadOwn)} already ${result.hadOwn === 1 ? 'has' : 'have'} KWAZO Pro of their own.`);
  if (result.notFound > 0) parts.push(`${people(result.notFound)} could not be changed: the account was deleted.`);
  return parts.join(' ');
}

/** Before taking back: whose stops, and who has none from this page. */
export function takeBackWords(chosen) {
  const change = chosen.filter((p) => p.giftUntil !== null);
  return {
    change,
    question: `Take back KWAZO Pro from ${people(change.length)}?`,
    lines: together(change, (p) => `: it would have ended on ${dateWords(p.giftUntil)}.`),
    will: 'It stops now. Anything they bought at a store stays.',
    stay: together(chosen.filter((p) => p.giftUntil === null), (p) => (p.own?.from === 'gift' ? ': given in RevenueCat, so take it back there.' : ': nothing free from you to take back.')),
  };
}

/** After taking back, in the same place. */
export function takeBackDoneWords(result, asked) {
  const parts = [];
  if (result.takenBack === 0) parts.push('Nothing changed.');
  else if (result.takenBack === asked.length) parts.push(`KWAZO Pro free from you has stopped for ${namesWords(asked)}.`);
  else parts.push(`KWAZO Pro free from you has stopped for ${people(result.takenBack)}.`);
  if (result.hadNone > 0) parts.push(`For ${people(result.hadNone)} it had ended already.`);
  if (result.notFound > 0) parts.push(`${people(result.notFound)} could not be changed: the account was deleted.`);
  return parts.join(' ');
}

/** One line of What you did (14c). */
export function changeWords(change) {
  const who = change.person ? change.person.name || change.person.email || 'somebody with no name' : 'a deleted account';
  const business = change.business ?? 'a deleted business';
  switch (change.kind) {
    case 'limit':
      return change.perDay === null
        ? `Put ${who} back on their plan's ${FEATURES[change.feature].words}`
        : `Set ${FEATURES[change.feature].words} to ${String(change.perDay)} a day for ${who}`;
    case 'pro_given':
      return `Gave ${who} KWAZO Pro free for ${daysWords(change.days)}, until ${dateWords(change.until)}`;
    case 'pro_taken_back':
      return `Took back KWAZO Pro from ${who}; it would have ended on ${dateWords(change.until)}`;
    case 'website_taken_down':
      return `Took down the website of ${business}`;
    case 'website_put_back':
      return `Put the website of ${business} back online`;
    default:
      return `Marked a report about the website of ${business} as done`;
  }
}

// ── Each person's days (14a-ii) ──────────────────────────────────────────────

/** This browser's time zone: the days of somebody whose phone has sent none are read in it. */
export function myZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Today in `zone`, `YYYY-MM-DD`. */
export function todayIn(zone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "Not recorded" before their phone counted any; "0 min", "45 min", "1 h", "2 h 5 min". */
export function minutesWords(minutes) {
  if (minutes === null) return 'Not recorded';
  if (minutes < 60) return `${String(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`;
}

/** A month's cost in dollars and cents: "$4.12", or "Under $0.01". */
export function monthCostWords(micro) {
  if (micro === 0) return '$0';
  return micro < 10000 ? 'Under $0.01' : `$${(micro / 1000000).toFixed(2)}`;
}

/** Micro-dollars as dollars to the ten-thousandth of a dollar: "$0", "Under $0.0001", "$0.0005". */
export function costWords(micro) {
  if (micro === 0) return '$0';
  if (micro < 50) return 'Under $0.0001';
  const units = Math.round(micro / 100);
  return `$${String(Math.floor(units / 10000))}.${String(units % 10000).padStart(4, '0')}`;
}

const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today", "Yesterday", "Fri 6 Nov", or with its year when it is not this year's. */
export function dayWords(day, today) {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  const at = new Date(`${day}T00:00:00Z`);
  const words = `${WEEKDAYS[at.getUTCDay()]} ${String(at.getUTCDate())} ${MONTHS[at.getUTCMonth()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? words : `${words} ${day.slice(0, 4)}`;
}

/** A time zone in words: "India Standard Time", or its own name where the browser has none. */
export function zoneName(zone, now = new Date()) {
  try {
    const part = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'long' }).formatToParts(now).find((p) => p.type === 'timeZoneName');
    return part?.value ?? zone;
  } catch {
    return zone;
  }
}

/** Which clock a person's days are on: their phone's, the admin's own (`mine`), or UTC when the
 *  server could not read the admin's. */
export function zoneWords(days, mine, now = new Date()) {
  if (days.zoneFromPhone) return `Each day is their own, in their phone's time zone (${zoneName(days.zone, now)}).`;
  // However each spells it: the server answers "Asia/Kolkata" to a browser that says "Asia/Calcutta" (item 42).
  if (days.zone !== mine && !sameZone(days.zone, mine)) return "Their phone hasn't sent its time zone yet, and yours could not be read, so these days are in UTC.";
  return `Their phone hasn't sent its time zone yet, so these days are in yours (${zoneName(days.zone, now)}).`;
}

const many = (n, one, more) => `${String(n)} ${n === 1 ? one : more}`;

/** The day's totals, in one line. */
export function dayTotalsWords(totals) {
  if (totals.people === 0) return 'Nobody used the app on this day.';
  return [
    `${many(totals.people, 'person', 'people')} used the app`,
    `${minutesWords(totals.minutes)} in the app`,
    many(totals.mealScans, 'meal scan', 'meal scans'),
    many(totals.routePlans, 'route plan', 'route plans'),
    `cost ${costWords(totals.costMicro)}`,
  ].join(' · ');
}

// ── What each person used on a day (14a-iii) ─────────────────────────────────

/** The card a list's table scrolls in: what a day's box and a person's days measure their width by
 *  (`100cqw`), so on a phone they stay on screen while the table scrolls across. */
export const ADMIN_TABLE = { overflowX: 'auto', containerType: 'inline-size' };

/** A day's box, feature by feature as the phone's tabs name them: each line a label and its count.
 *  Meal scans and route plans are what their limit counts; the rest is what they saved. */
export function usedGroups(numbers) {
  const u = numbers.used;
  return [
    {
      feature: 'Food',
      lines: [
        ['Meal scans', numbers.mealScans],
        ['Meals saved from a photo', u.mealPhotosSaved],
        ['Pack labels saved', u.packLabelsSaved],
        ['Meals added by hand', u.mealsByHand],
      ],
    },
    { feature: 'Running', lines: [['Runs saved', u.runsSaved], ['Route plans', numbers.routePlans]] },
    { feature: 'Workout', lines: [['Workouts saved', u.workoutsSaved]] },
    { feature: 'Progress', lines: [['Body measurements saved', u.bodyMeasurements]] },
  ];
}

/** "Food, Running": the features they used that day, or "Nothing saved" (not "None": time in the app
 *  beside it may have gone on what is not counted, such as the Gym tab). */
export function usedWords(numbers) {
  const used = usedGroups(numbers)
    .filter((g) => g.lines.some(([, n]) => n > 0))
    .map((g) => g.feature);
  return used.length === 0 ? 'Nothing saved' : used.join(', ');
}
