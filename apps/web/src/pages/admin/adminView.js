// The admin page's words (ROADMAP Stage 2 item 14a-i), worked out here so the table test reads
// them as the page shows them.
import { BLOCK_REASON_LABELS, CLOSE_REASON_LABELS, GYM_TRIAL_DAYS, sameZone } from '@app/shared';

const FEATURE_WORDS = { meal_scan: 'meal scans', route_gen: 'route plans' };

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });

export const dateWords = (iso) => day.format(new Date(iso));

/** "10:50 pm", or "5:56 am tomorrow" when the admin page's 12 hours end on the next day. */
export function openUntilWords(iso, now = new Date()) {
  const until = new Date(iso);
  return `${time.format(until)}${until.toDateString() === now.toDateString() ? '' : ' tomorrow'}`;
}
export const dateTimeWords = (iso) => (iso === null ? 'Not recorded' : `${day.format(new Date(iso))}, ${time.format(new Date(iso))}`);

const STORE = { google_play: 'on Google Play', app_store: 'on the App Store', elsewhere: 'outside the app stores' };

/** The KWAZO Pro they bought: how they pay, where, and the day it renews or ends (14c). A store's test purchase takes no
 *  money, so it is never "paid" (its round one's H1). */
function ownWords(own) {
  if (own.test) return `Pro, a test purchase ${STORE[own.from]}`;
  const on = own.periodEnd === null ? null : dateWords(own.periodEnd);
  const paid = `Pro, paid ${own.interval === 'year' ? 'yearly' : 'monthly'} ${STORE[own.from]}`;
  if (own.status === 'past_due') return `${paid}, the last payment failed`;
  return on === null ? paid : `${paid}, ${own.renews ? 'renews' : 'ends'} ${on}`;
}

/** What the person has: KWAZO Pro they pay for, the businesses that cover them, or Free (14c). */
export function planWords(person) {
  const parts = [];
  if (person.own !== null) parts.push(ownWords(person.own));
  if (person.gyms.length > 0) parts.push(`Covered by ${person.gyms.join(', ')}`);
  return parts.length === 0 ? 'Free' : parts.join(' · ');
}

/** The list's filters (14c), with the people Kd has blocked (14e): the server's name for each, the words on its button, and
 *  nobody's words under it. */
export const PEOPLE_FILTERS = [
  { show: null, count: 'everyone', label: 'Everyone', nobody: 'Nobody has signed up yet.' },
  { show: 'paying', count: 'paying', label: 'Paying', nobody: 'Nobody pays for KWAZO Pro yet.' },
  // Shown once there is one: testers and the stores' reviewers, whose test purchases take no money.
  { show: 'test', count: 'test', label: 'Test purchases', nobody: 'Nobody has KWAZO Pro by a test purchase.', onlyWithSome: true },
  { show: 'business', count: 'business', label: 'Covered by a business', nobody: 'Nobody is covered by a business yet.' },
  { show: 'free', count: 'free', label: 'Free', nobody: 'Nobody is on the free plan.' },
  { show: 'blocked', count: 'blocked', label: 'Blocked', nobody: "You haven't blocked anybody." },
];

// ── Block a person (14e) ─────────────────────────────────────────────────────

/** What the page calls somebody: their name, else their address. */
export const personName = (person) => person.name || person.email || 'this person';

/** "Iron Gym", "Iron Gym and Asana", "Iron Gym, Asana and 2 more". */
function named(names) {
  if (names.length <= 2) return names.join(' and ');
  return names.length === 3 ? `${names[0]}, ${names[1]} and ${names[2]}` : `${names[0]}, ${names[1]} and ${String(names.length - 2)} more`;
}

const CANCELS_AT = { google_play: 'on Google Play', app_store: 'on the App Store', elsewhere: 'where they bought it' };

/** What blocking this person does and does not do, a line each, before it is done. */
export function blockLines(person) {
  const lines = [
    `${personName(person)} is signed out everywhere and can't sign in until you unblock them.`,
    'Other members stop seeing their posts, comments, photo and place on leaderboards. Nothing is deleted.',
  ];
  if (person.staff) lines.push("What they posted for a business as its staff stays up under the business's name, without theirs.");
  if (person.emailProved) lines.push(`We email the reason to ${person.email} once.`);
  else lines.push(`${person.email === null ? 'They have no email address' : "Their email address isn't confirmed"}, so nobody is emailed. They read the reason when they try to sign in.`);
  if (person.own !== null && person.own.renews && !person.own.test) {
    lines.push(`They keep paying for KWAZO Pro until they cancel it ${CANCELS_AT[person.own.from]}. Blocking doesn't stop it.`);
  }
  const alone = person.owns.filter((b) => b.alone).map((b) => b.name);
  const shared = person.owns.filter((b) => !b.alone).map((b) => b.name);
  const stay = (names) => (names.length === 1 ? 'stays' : 'stay');
  if (alone.length > 0) lines.push(`${named(alone)} ${stay(alone)} open for members and staff, but ${alone.length === 1 ? 'has' : 'have'} no other owner to run ${alone.length === 1 ? 'it' : 'them'}.`);
  if (shared.length > 0) lines.push(`${named(shared)} ${stay(shared)} open, and the other owners carry on.`);
  if (person.sameMailbox.length > 0) {
    lines.push(`They also use KWAZO as ${named(person.sameMailbox)}, the same mailbox. This doesn't block ${person.sameMailbox.length === 1 ? 'that account' : 'those accounts'}: search for ${person.sameMailbox.length === 1 ? 'it and block it' : 'them and block them'} too.`);
  }
  lines.push('They can still make a new account with a different email address. Block that one too if they do.');
  return lines;
}

/** What a press on Block did. */
export function blockedWords({ person, took, emailed }) {
  const name = personName(person);
  if (!took) return `${name} was blocked already. ${emailed ? 'We emailed them the reason.' : 'Nothing was changed.'}`;
  const told = emailed ? 'We emailed them the reason.' : `${person.emailProved ? "The email with the reason didn't go. " : ''}They read the reason when they next open KWAZO.`;
  return `Done. ${name} is blocked and signed out everywhere. ${told}`;
}

/** "15 a day", "3 a month", "5 in a free trial" (a member of a business on its free trial, 4a-i). */
export function allowanceWords(allowance) {
  return `${String(allowance.limit)} ${allowance.window === 'trial' ? 'in a free trial' : `a ${allowance.window}`}`;
}

/** One line of What you did (14c). */
export function changeWords(change) {
  const who = change.person ? change.person.name || change.person.email || 'somebody with no name' : 'a deleted account';
  const business = change.business ?? 'a deleted business';
  switch (change.kind) {
    case 'limit':
      return change.perDay === null
        ? `Put ${who} back on their plan's ${FEATURE_WORDS[change.feature]}`
        : `Set ${FEATURE_WORDS[change.feature]} to ${String(change.perDay)} a day for ${who}`;
    case 'website_taken_down':
      return `Took down the website of ${business}`;
    case 'website_put_back':
      return `Put the website of ${business} back online`;
    case 'person_blocked':
      return change.reason === null ? `Blocked ${who}` : `Blocked ${who}. Reason: ${BLOCK_REASON_LABELS[change.reason]}${noteWords(change.note)}`;
    case 'person_unblocked':
      return `Unblocked ${who}`;
    case 'business_closed':
      return change.reason === null ? `Closed ${business}` : `Closed ${business}. Reason: ${CLOSE_REASON_LABELS[change.reason]}${noteWords(change.note)}`;
    case 'business_opened':
      return `Opened ${business} again`;
    case 'look_cleared':
      return `Cleared the warning about ${business}`;
    case 'sign_in_unblocked':
      return 'Unblocked an email address no account uses';
    case 'trial_day':
      return `Moved the last day of ${business}'s free trial from ${calendarWords(change.from)} to ${calendarWords(change.to)}`;
    case 'trial_again':
      return `Started ${business}'s free trial again, to ${calendarWords(change.to)}`;
    case 'codes_made':
      return `${codesMadeWords(change)}${noteWords(change.note)}`;
    case 'code_cancelled':
      return `Cancelled the free trial code ${codeName(change.firstLetters)}${noteWords(change.note)}`;
    default:
      return `Marked a report about the website of ${business} as done`;
  }
}

// ── Businesses, and the free trial codes (14d) ───────────────────────────────

const calendarDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** A business's own calendar day, `YYYY-MM-DD`, as "12 Jan 2027", whatever this browser's time zone. */
export const calendarWords = (ymd) => calendarDay.format(new Date(`${ymd}T00:00:00Z`));

/** Whole days from one calendar day to another. */
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Where a business stands, in one line. */
export function businessPlanWords(business) {
  const { plan, today } = business;
  const on = plan.on ? calendarWords(plan.on) : null;
  switch (plan.kind) {
    case 'trial':
      if (plan.lastDay === null) return 'Free trial, no last day';
      return `Free trial, ${plan.lastDay < today ? 'its last day was' : 'ends'} ${calendarWords(plan.lastDay)}`;
    case 'paying':
    case 'test': {
      const paying = plan.kind === 'test' ? 'Paying in test mode' : 'Paying';
      if (plan.state === 'failed') return `${paying}, the last payment failed`;
      if (on === null) return paying;
      if (plan.state === 'starts') return `${paying}, first payment ${on}`;
      return plan.state === 'ends' ? `${paying}, ends ${on}` : `${paying}, next payment ${on}`;
    }
    case 'ended': {
      const ended = on === null ? 'Ended' : `Ended ${on}`;
      if (plan.paid === 'owes') return `${ended}, a payment is overdue`;
      return plan.paid === 'before' ? `${ended}, paid before` : `${ended}, never paid`;
    }
    default:
      return 'Free trial not started';
  }
}

/** The same, for a business's own box: a word on a colour, and the days and facts that go with it, each with its name. */
export function businessStanding({ plan, today, closure }) {
  if (closure !== null) {
    return { tone: 'bad', word: 'Closed', facts: [['Closed on', dateWords(closure.at)], ...(closure.reason === null ? [] : [['Reason', CLOSE_REASON_LABELS[closure.reason]]])] };
  }
  const on = plan.on ? calendarWords(plan.on) : null;
  switch (plan.kind) {
    case 'trial':
      return { tone: 'violet', word: 'Free trial', facts: [plan.lastDay === null ? ['Last day', 'None'] : [plan.lastDay < today ? 'Last day was' : 'Last day', calendarWords(plan.lastDay)]] };
    case 'paying':
    case 'test': {
      const word = plan.kind === 'test' ? 'Paying in test mode' : 'Paying';
      if (plan.state === 'failed') return { tone: 'warn', word, facts: [['Last payment', 'Failed']] };
      return { tone: 'good', word, facts: on === null ? [] : [[{ starts: 'First payment', ends: 'Ends', renews: 'Next payment' }[plan.state], on]] };
    }
    case 'ended':
      return { tone: 'plain', word: 'Ended', facts: [...(on === null ? [] : [['Ended on', on]]), ['Payments', { owes: 'One is overdue', before: 'Paid before', never: 'Never paid' }[plan.paid]]] };
    default:
      return { tone: 'soft', word: 'Free trial not started', facts: [] };
  }
}

/** The list's filters: the server's name for each kind, the words on its button, and the words when there is none. */
export const BUSINESS_FILTERS = [
  { plan: null, count: 'everyone', label: 'All', nobody: 'No business has signed up yet.' },
  { plan: 'trial', count: 'trial', label: 'Free trial', nobody: 'No business is on its free trial.' },
  { plan: 'paying', count: 'paying', label: 'Paying', nobody: 'No business pays yet.' },
  // Payments made while Paddle or Razorpay is in its test mode take no money.
  { plan: 'test', count: 'test', label: 'Paying in test mode', nobody: 'No business pays in test mode.', onlyWithSome: true },
  { plan: 'ended', count: 'ended', label: 'Ended', nobody: "No business's free trial or plan has ended." },
  { plan: 'none', count: 'none', label: 'Not started', nobody: 'Every business has started its free trial or a plan.' },
  { plan: 'closed', count: 'closed', label: 'Closed', nobody: 'No business is closed.', onlyWithSome: true },
];

// ── Close a business and open it again (14b) ─────────────────────────────────

/** What closing does to the plan it pays us for, or its free trial; null where there is nothing to say. */
function planStopsWords({ plan, today }) {
  const on = plan.on ? calendarWords(plan.on) : null;
  if (plan.kind === 'trial') return plan.lastDay === null || plan.lastDay < today ? null : `Its free trial keeps counting down to ${calendarWords(plan.lastDay)}.`;
  if (plan.kind === 'ended') return plan.paid === 'owes' ? "The payment it still owes isn't asked for any more." : null;
  if (plan.kind !== 'paying' && plan.kind !== 'test') return null;
  if (plan.state === 'failed') return "Its last payment failed, so its plan ends now and that payment isn't asked for again.";
  if (plan.state === 'ends') return `Its plan was already set to end${on === null ? '' : ` on ${on}`}, and still does.`;
  if (plan.state === 'starts') return `Its first payment${on === null ? '' : `, due ${on},`} isn't taken.`;
  return `Its plan takes no more payments. It ends${on === null ? '' : ` on ${on}`}, with the month it has already paid for, and nothing is refunded.`;
}

/** Who is emailed, by name: only owners with an address they confirmed. */
function ownersToldWords({ owners, ownersEmailed }) {
  if (owners.length === 0) return 'It has no owner to email.';
  const who = owners.length === 1 ? `its owner, ${owners[0]},` : `its owners, ${named(owners)},`;
  if (ownersEmailed === 0) return `Nobody is emailed: ${who} ${owners.length === 1 ? "hasn't" : "haven't"} confirmed an email address. They read the reason in the console.`;
  if (ownersEmailed < owners.length) return `We email the reason once to ${String(ownersEmailed)} of its ${String(owners.length)} owners, ${named(owners)}. The rest haven't confirmed an email address.`;
  return `We email the reason once to ${who.slice(0, -1)}.`;
}

/** What closing this business does and does not do, a line each, before it is done. */
export function closeLines(business) {
  const { name, members } = business;
  const plan = planStopsWords(business);
  return [
    `${name} closes now. Its staff see one page that says why, and its website and front desk stop.`,
    members === 0
      ? 'It has nobody in its app.'
      : `${members === 1 ? 'The one person' : `The ${members.toLocaleString('en')} people`} in its app, staff included, no longer ${members === 1 ? 'sees' : 'see'} it in Places. They keep their account, their workouts and any KWAZO Pro they bought themselves. What they had through ${name} stops.`,
    "KWAZO stops charging its members' saved cards while it is closed.",
    ...(plan === null ? [] : [plan]),
    ownersToldWords(business),
    'Nothing is deleted. Open again brings it all back.',
    'Its owner can still make another business. To stop that, block them on People.',
  ];
}

const nOwners = (n) => (n === 1 ? 'its owner' : n === 2 ? 'both its owners' : `all ${String(n)} of its owners`);
const STILL_ASKING = 'Paddle or Razorpay has not confirmed it yet, so KWAZO asks again every minute.';

/** What a press on Close did. One that found it closed already may still have sent an email that had not gone, or stopped its plan:
 *  it says how both stand now. */
export function closedWords({ business, took, owners, emailed, plan }) {
  const reached = took ? `We emailed the reason to ${nOwners(owners)}.` : `The reason has been emailed to ${nOwners(owners)}.`;
  const email = owners === 0 ? (took ? 'Nobody was emailed.' : '') : emailed === owners ? reached : `The email with the reason didn't reach ${emailed === 0 ? nOwners(owners) : `${String(owners - emailed)} of its ${String(owners)} owners`}. Press Open again to send it again.`;
  const waiting = plan === 'waiting' ? ` Its plan is being stopped. ${STILL_ASKING}` : '';
  if (took) return `Done. ${business.name} is closed. ${email}${waiting}`;
  return `${business.name} was closed already.${email === '' ? '' : ` ${email}`}${plan === 'stopped' ? ' Its plan takes no more payments.' : waiting}`;
}

/** What opening this business again does, a line each, before it is done. */
export function openLines(business) {
  const { plan, closure, today } = business;
  const on = plan.on ? calendarWords(plan.on) : null;
  const lines = ['Its staff, members, website and front desk have it back as it was.'];
  if ((plan.kind === 'paying' || plan.kind === 'test') && plan.state === 'failed') {
    lines.push('Its last payment failed and is still owed, so the card may be tried again.');
  } else if (plan.kind === 'paying' || plan.kind === 'test') {
    lines.push(closure.planCarriesOn ? `Its plan carries on${on === null ? '' : `, and the next payment is on ${on}`}.` : `Its plan still ends${on === null ? '' : ` on ${on}`}. After that it chooses a plan again.`);
  } else if (plan.kind === 'trial') {
    lines.push(plan.lastDay === null || plan.lastDay >= today ? `Its free trial goes on${plan.lastDay === null ? '' : ` until ${calendarWords(plan.lastDay)}`}.` : 'Its free trial is over. You can add days once it is open.');
  } else if (plan.kind === 'ended') {
    lines.push(plan.paid === 'never' ? 'Its free trial is over. You can start it again once it is open.' : 'It has no plan now, so it chooses one.');
  }
  lines.push('Nobody is emailed, so tell the owner yourself.');
  return lines;
}

/** What a press on Open again did. */
export function openedWords({ business, took, plan }) {
  const on = business.plan.on ? ` on ${calendarWords(business.plan.on)}` : '';
  const about = { none: '', carries_on: ' Its plan carries on.', ends: business.plan.kind === 'ended' ? ' Its plan has ended, so it chooses one again.' : ` Its plan still ends${on}.`, waiting: ` Its plan is being started again. ${STILL_ASKING}` }[plan];
  if (took) return `Done. ${business.name} is open again.${about} Tell the owner yourself.`;
  return `${business.name} was open already.${plan === 'none' ? ' Nothing was changed.' : about}`;
}

// ── Have a look (14b) ────────────────────────────────────────────────────────

const CLUES = { first_people: 'most of its first members came from there', address: 'same address', name_city: 'same city and a similar name' };
const OTHER_STANDS = { closed: 'closed by you', paid: 'has paid', trial: 'on a free trial now', trial_ended: 'free trial ended, never paid', none: 'never started a plan' };
/** One line for each older business a free trial is like, the strongest clue first, whatever number of clues name it: "Iron House
 *  Gym (free trial ended, never paid): same address, same city and a similar name". */
export function clueLines(clues) {
  const by = new Map();
  for (const clue of clues) by.set(clue.gymId, [...(by.get(clue.gymId) ?? []), clue]);
  return [...by].map(([gymId, of]) => {
    const { name, plan } = of[0];
    return { gymId, words: `${name === null ? 'A business that is no longer here' : `${name} (${OTHER_STANDS[plan]})`}: ${of.map((c) => CLUES[c.kind]).join(', ')}` };
  });
}

// ── Businesses by their owner (14b) ──────────────────────────────────────────

const businesses = (n) => `${n.toLocaleString('en')} ${n === 1 ? 'business' : 'businesses'}`;
/** An owner's name; the email of one with none; and an account that is gone. */
export const ownerName = (owner) => owner.name || owner.email || (owner.joinedAt === null ? 'Account deleted' : 'Owner with no name');
/** The same in the list of owners, where there is less room: "2 businesses", or "1 of 2". */
export const ownedShort = (owner) => (owner.businesses.length < owner.total ? `${owner.businesses.length.toLocaleString('en')} of ${owner.total.toLocaleString('en')}` : businesses(owner.total));
/** "2 businesses", or "1 of 2 businesses shown" while a search, a filter or the first five leave some out. */
export const ownedWords = (owner) => (owner.businesses.length < owner.total ? `${owner.businesses.length.toLocaleString('en')} of ${businesses(owner.total)} shown` : businesses(owner.total));

const days = (n) => `${String(n)} ${n === 1 ? 'day' : 'days'}`;

/** What a picked last day will do, before it is saved: "It will end on 28 Jan 2027, 16 days later than now." */
export function newDayWords(business, picked) {
  if (business.give === 'again') return `It will run until ${calendarWords(picked)}, ${days(daysBetween(business.today, picked))} from today.`;
  const moved = daysBetween(business.plan.lastDay, picked);
  if (moved === 0) return `It ends on ${calendarWords(picked)} already.`;
  return `It will end on ${calendarWords(picked)}, ${days(Math.abs(moved))} ${moved > 0 ? 'later' : 'earlier'} than now.`;
}

/** A code as Kd knows it again: its first letters. One made by the old command kept none. */
export const codeName = (firstLetters) => (firstLetters === null ? 'with no letters kept' : `${firstLetters}…`);

/** What a code gives. */
export const codeForWords = (code) => (code.days === null ? `Second free trial, ${String(GYM_TRIAL_DAYS)} days` : `First free trial, ${String(code.days)} days`);

/** What a second-trial code made for this email does, in one line. */
export const secondCodeWords = (email, made) =>
  `It gives ${days(GYM_TRIAL_DAYS)} free and works once, for ${email} only, until ${dateWords(made.usableUntil)}.${
    made.hasAccount ? '' : ' Nobody has a confirmed account with this email yet: the code works once they sign in with it.'
  }`;

/** Where a code stands: "Not used, works until 28 Jan 2027". */
export function codeStateWords(code) {
  if (code.state === 'used') return `Used by ${code.used.business ?? 'a deleted business'}, ${dateWords(code.used.at)}`;
  if (code.state === 'cancelled') return 'Cancelled';
  if (code.state === 'lost') return 'No longer works. Make a new one.';
  return code.state === 'too_late' ? `Not used in time, stopped ${dateWords(code.usableUntil)}` : `Not used, works until ${dateWords(code.usableUntil)}`;
}

const noteWords = (note) => (note === '' ? '' : ` (${note})`);
function codesMadeWords({ count, days: trialDays }) {
  if (trialDays === null) return 'Made a code for a second free trial';
  return count === 1 ? `Made a code for a free trial of ${days(trialDays)}` : `Made ${String(count)} codes for a free trial of ${days(trialDays)}`;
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

export const addDays = (day, n) => {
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
