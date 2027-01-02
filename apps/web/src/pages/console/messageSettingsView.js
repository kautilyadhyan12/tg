import {
  GYM_MESSAGE_CHECK_IN_DAYS,
  GYM_MESSAGE_DAYS_OF,
  GYM_MESSAGE_KIND_NAMES,
  GYM_MESSAGE_MEMBERSHIP_ENDING_CHOICES,
  GYM_MESSAGE_MISS_YOU_CHOICES,
  GYM_MESSAGE_MILESTONE_DAYS,
  GYM_MESSAGE_MISS_YOU_LATE_DAYS,
  GYM_MESSAGE_OVERDUE_LATE_DAYS,
  GYM_MESSAGE_OVERDUE_WAIT_DAYS,
  GYM_MESSAGE_PAYMENTS_DAYS,
  GYM_MESSAGE_DAY_ENDS_HOUR,
  GYM_MESSAGE_DAY_STARTS_HOUR,
  GYM_MESSAGE_REMINDER_EVENING_HOUR,
  GYM_MESSAGE_REMINDER_LATE_HOURS,
  GYM_MESSAGE_REMINDER_HOURS_CHOICES,
  GYM_MESSAGE_REVIEW_CHOICES,
  GYM_MESSAGE_STARTING_NUMBERS,
  GYM_MESSAGE_STARTING_ON,
  GYM_MESSAGE_TRIAL_CHECK_IN_CHOICES,
  GYM_MESSAGE_TRIAL_ENDING_CHOICES,
  GYM_MESSAGE_OWN_LINE_MAX,
  GYM_MESSAGE_OWN_LINE_WORDS,
  GYM_MESSAGE_SETTING_KINDS,
  automaticMessage,
  dayInWords,
  gymMessageLength,
  orgWords,
  ownLineProblem,
  paymentNoticeAfterDays,
  reminderClock,
  reviewLinkSchema,
  tidyOwnLine,
} from '@app/shared';
import { say } from '../../utils/ownWords';

// SETTINGS → AUTOMATIC MESSAGES (ROADMAP 20b-i, 20b-ii, 20b-iii). Pure: the box draws what these return.
// The rule for a gym's own line and the words of each message are the server's own, from
// `@app/shared`, so the box shows what a member will read and refuses what the server would.

export const MESSAGE_KINDS = GYM_MESSAGE_SETTING_KINDS;

/** Where a member's own first name goes, as "What they'll read" shows it. A real name
 *  there was read as the name the message would be sent with (Kd's click-through). */
export const NAME_PLACE = "[member's first name]";
/** What stands there while the words are made: one word, as a first name is. */
const NAME_TOKEN = 'Firstnameplace';

/** Where a trial's or a membership's last day goes in "What they'll read". */
export const DAY_PLACE = '[its last day]';
/** A day the words are made with, taken out again. */
const DAY_TOKEN = '2026-01-31';

/** Where a class's name and its day and time go in "What they'll read". */
export const CLASS_PLACE = "[the class's name]";
export const WHEN_PLACE = '[its day and time]';
const CLASS_TOKEN = 'Classnameplace';
const WHEN_TOKEN = 'Whenitisplace';

/** The messages with a number the gym picks, of days or of hours: the field it is kept in,
 *  what the picker offers, and how the box reads it. */
const DAY_PICKERS = {
  trial_check_in: { choices: GYM_MESSAGE_TRIAL_CHECK_IN_CHOICES, before: 'On', label: 'Day of the trial', option: (n) => `day ${String(n)}`, after: 'of their trial' },
  trial_ending: { choices: GYM_MESSAGE_TRIAL_ENDING_CHOICES, before: '', label: 'Days before a trial ends', option: (n) => (n === 1 ? '1 day' : `${String(n)} days`), after: 'before its last day' },
  membership_ending: {
    choices: GYM_MESSAGE_MEMBERSHIP_ENDING_CHOICES,
    before: '',
    label: 'Days before a membership ends',
    option: (n) => `${String(n)} days`,
    after: 'before its last day',
  },
  miss_you: { choices: GYM_MESSAGE_MISS_YOU_CHOICES, before: 'No check-in for', label: 'Days without a check-in', option: (n) => `${String(n)} days`, after: '' },
  class_reminder: {
    choices: GYM_MESSAGE_REMINDER_HOURS_CHOICES,
    before: '',
    label: 'Hours before it starts',
    option: (n) => (n === 1 ? '1 hour' : `${String(n)} hours`),
    after: 'before it starts',
    field: 'classReminderHours',
  },
  review: { choices: GYM_MESSAGE_REVIEW_CHOICES, before: 'After', label: 'Visits before asking', option: (n) => `${String(n)} visits`, after: '', field: 'reviewVisits' },
};
/** The picker one message has, with the field of the draft it changes; null for a message
 *  with none. */
export function dayPicker(kind) {
  return Object.hasOwn(DAY_PICKERS, kind) ? { field: GYM_MESSAGE_DAYS_OF[kind], ...DAY_PICKERS[kind] } : null;
}
const DAY_FIELDS = [...Object.values(GYM_MESSAGE_DAYS_OF), DAY_PICKERS.class_reminder.field, DAY_PICKERS.review.field];

/** The box's fields, from what the server holds. */
export function messageDraft(settings) {
  const by = Object.fromEntries((settings?.messages ?? []).map((m) => [m.kind, m]));
  return {
    // A kind the server did not name has its starting switch: Ask for a review starts off.
    on: Object.fromEntries(MESSAGE_KINDS.map((kind) => [kind, typeof by[kind]?.on === 'boolean' ? by[kind].on : GYM_MESSAGE_STARTING_ON[kind]])),
    lines: Object.fromEntries(MESSAGE_KINDS.map((kind) => [kind, typeof by[kind]?.ownLine === 'string' ? by[kind].ownLine : ''])),
    ...Object.fromEntries(DAY_FIELDS.map((field) => [field, settings?.[field] ?? GYM_MESSAGE_STARTING_NUMBERS[field]])),
    milestones: [...(settings?.milestones ?? [50, 100])].sort((a, b) => a - b),
    reviewLink: typeof settings?.reviewLink === 'string' ? settings.reviewLink : '',
  };
}

const sameList = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);

/** Has anything been changed from what is kept? */
export function messageDraftChanged(draft, kept) {
  return (
    MESSAGE_KINDS.some((kind) => draft.on[kind] !== kept.on[kind] || tidyOwnLine(draft.lines[kind]) !== tidyOwnLine(kept.lines[kind])) ||
    DAY_FIELDS.some((field) => draft[field] !== kept[field]) ||
    draft.reviewLink.trim() !== kept.reviewLink.trim() ||
    !sameList(draft.milestones, kept.milestones)
  );
}

/** What is wrong with one message's fields, or null. */
export function messageProblem(kind, draft) {
  const problem = ownLineProblem(tidyOwnLine(draft.lines[kind]));
  if (problem !== null) return GYM_MESSAGE_OWN_LINE_WORDS[problem];
  if (kind === 'milestone' && draft.milestones.length === 0) return 'Tick at least one number of visits, or switch this message off.';
  if (kind === 'review') {
    const link = draft.reviewLink.trim();
    if (link !== '' && !reviewLinkSchema.safeParse(link).success) return REVIEW_LINK_WRONG;
    if (link === '' && draft.on.review) return 'Add your review link to switch this on, or switch it off.';
  }
  return null;
}

/** Said under a review link that is not one the app can send. */
export const REVIEW_LINK_WRONG = 'Paste the whole link, starting with https://, as your review page gives it.';
/** Where a gym finds its link, said under the box. */
export const REVIEW_LINK_HELP = 'The page where people write a review of you. On Google, open your Business Profile, press Ask for reviews and copy the link.';

/** True when nothing in the box stops a save. */
export function messageDraftFine(draft) {
  return MESSAGE_KINDS.every((kind) => messageProblem(kind, draft) === null);
}

/** What Save sends: every message and every number, every time, and the version the box
 *  was read at, so a save made since in another tab refuses this one. */
export function messageSettingsBody(draft, version) {
  return {
    version,
    messages: MESSAGE_KINDS.map((kind) => {
      const line = tidyOwnLine(draft.lines[kind]);
      return { kind, on: draft.on[kind], ownLine: line === '' ? null : line };
    }),
    ...Object.fromEntries(DAY_FIELDS.map((field) => [field, draft[field]])),
    milestones: [...draft.milestones].sort((a, b) => a - b),
    reviewLink: draft.reviewLink.trim() === '' ? null : draft.reviewLink.trim(),
  };
}

/** A number of visits ticked or unticked. */
export function toggleMilestone(milestones, visits) {
  return (milestones.includes(visits) ? milestones.filter((n) => n !== visits) : [...milestones, visits]).sort((a, b) => a - b);
}

/** The message as a member will read it, with `NAME_PLACE` where their own first name
 *  goes, `DAY_PLACE` where a last day does, and `CLASS_PLACE` and `WHEN_PLACE` where a
 *  reminder names its class and time; the gym's own line under it. */
export function messagePreview(kind, gymName, draft) {
  const occasion = kind === 'milestone' ? `visits:${String(draft.milestones[0] ?? 50)}` : 'example';
  const reminder = { what: 'class', title: CLASS_TOKEN, when: WHEN_TOKEN, online: false };
  const words = automaticMessage({ kind, occasion, endsOn: DAY_TOKEN, reminder }, gymName, NAME_TOKEN, null) ?? '';
  const line = tidyOwnLine(draft.lines[kind]);
  const shown = words.split(NAME_TOKEN).join(say(NAME_PLACE)).split(dayInWords(DAY_TOKEN)).join(DAY_PLACE).split(CLASS_TOKEN).join(CLASS_PLACE).split(WHEN_TOKEN).join(WHEN_PLACE);
  return [shown, ...(line === '' ? [] : [line])].join('\n');
}

/** How many characters of the own line are used, as the server counts them. */
export function lineCount(draft, kind) {
  return `${String(gymMessageLength(tidyOwnLine(draft.lines[kind])))} of ${String(GYM_MESSAGE_OWN_LINE_MAX)}`;
}

export const messageName = (kind) => GYM_MESSAGE_KIND_NAMES[kind];

/** How long after a bill's due date its notice goes, by the sender's own rule
 *  (`paymentNoticeAfterDays`): the first day the bill reads Overdue with the gym's grace
 *  period, and never sooner than three days after. */
export function overdueAfter(billsOverdueDays) {
  const days = paymentNoticeAfterDays(Number.isInteger(billsOverdueDays) ? billsOverdueDays : 0) ?? GYM_MESSAGE_OVERDUE_WAIT_DAYS;
  return `${String(days)} days after its due date`;
}

/** When each message is sent, said under its name. One with a number ends where the box
 *  puts its picker. `use`: what the server said of the gym's bills. */
export function messageWhen(kind, orgType, use = {}) {
  const words = orgWords(orgType);
  if (kind === 'trial_check_in') return `Sent once, in the morning, to a ${words.person} on a trial from your price list, on the day of the trial you pick here.`;
  if (kind === 'trial_ending') return `Sent once, in the morning, shortly before a ${words.person}'s trial ends. For a trial shorter than twice this notice, it is sent halfway through instead. It isn't sent to anybody who already has their next membership.`;
  if (kind === 'membership_ending') {
    return `Sent once, in the morning, before a membership's last day: one with an end date, a class pack, or a recurring one set to stop. For a membership shorter than twice this notice, it is sent halfway through instead: with 30 days picked, a one-month membership gets it 15 days before. A membership that renews automatically has no last day. It isn't sent to anybody who already has their next membership.`;
  }
  if (kind === 'payment_overdue') {
    return `Sent in the morning, ${overdueAfter(use.billsOverdueDays)}: by then the bill reads Overdue on a ${words.person}'s page, and it never goes sooner than ${String(GYM_MESSAGE_OVERDUE_WAIT_DAYS)} days after. One message covers every bill of theirs that is overdue that morning. Never for a bill that is paid, cancelled or refunded, a membership that is frozen, cancelled or over, a membership taken from your own list with no payment recorded for it here, or a bill more than ${String(GYM_MESSAGE_OVERDUE_LATE_DAYS)} days past that day. No amount is shown. A ${words.person} cannot switch this one off.`;
  }
  if (kind === 'class_reminder') {
    const at = (hour) => reminderClock(hour * 60, use.clockFormat === '12h' ? '12h' : '24h');
    const hours = Number.isInteger(use.classReminderHours) ? use.classReminderHours : GYM_MESSAGE_STARTING_NUMBERS.classReminderHours;
    const late = GYM_MESSAGE_REMINDER_LATE_HOURS;
    const lateBooking =
      hours > late
        ? `Somebody who books, or gets a place from the waitlist, closer to the start than that is reminded ${String(late)} hours before instead. In the last ${String(late)} hours, no reminder is sent.`
        : `It isn't sent to somebody who books, or gets a place from the waitlist, in the last ${hours === 1 ? 'hour' : `${String(hours)} hours`} before it starts.`;
    return `Sent before a class or a personal training session a ${words.person} has booked, as long before it starts as you pick here. It names the class and its time, like "Yoga today at ${at(18)}"; for personal training it names the ${words.coach}. None is sent at night, between ${at(GYM_MESSAGE_DAY_ENDS_HOUR)} and ${at(GYM_MESSAGE_DAY_STARTS_HOUR)}. One whose time falls late in the evening goes at ${at(GYM_MESSAGE_REMINDER_EVENING_HOUR)} that evening; one whose time falls after midnight goes at ${at(GYM_MESSAGE_DAY_STARTS_HOUR)} that morning, or at ${at(GYM_MESSAGE_REMINDER_EVENING_HOUR)} the evening before for a class before ${at(GYM_MESSAGE_DAY_STARTS_HOUR + 1)}. ${lateBooking} It isn't sent to people on the waitlist. It is sent as well as any other message that day.`;
  }
  if (kind === 'welcome') return `Sent when somebody joins your ${words.it} in the app, within 15 minutes. If they join at night, it is sent the next morning. It isn't sent to your own staff.`;
  if (kind === 'birthday') return `Sent on a ${words.person}'s birthday, in the morning, when their date of birth is on your ${words.person} list. It isn't sent for 1 Jan or 31 Dec, or for a date that makes them under 18: lists often hold those dates when the real one is not known.`;
  if (kind === 'review') {
    return `Sent once, in the morning, when a ${words.person} has made the number of visits you pick here. A visit is a day the front desk or staff checked them in. Only to people who came in during the last ${String(GYM_MESSAGE_MILESTONE_DAYS)} days, never to your staff, and never twice. Under the words, a Leave a review button opens your review link.`;
  }
  if (kind === 'milestone') return `Sent in the morning, once a ${words.person} has reached a number of visits you tick here. A visit is a day the front desk or staff checked them in.`;
  return `Sent once, in the morning, when a ${words.person} hasn't checked in for the number of days you pick here. It isn't sent to somebody who stopped coming more than ${String(GYM_MESSAGE_MISS_YOU_LATE_DAYS)} days before that.`;
}

const daysOf = (n) => (n === 1 ? '1 day' : `${String(n)} days`);
const listed = (numbers) => (numbers.length < 2 ? numbers.join('') : `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`);

/** When each message is sent, in the few words its line shows (33f-ii), with the numbers as they are on screen now; the whole of
 *  it (`messageWhen`) is inside the line. */
export function messageWhenShort(kind, orgType, draft, use = {}) {
  const words = orgWords(orgType);
  switch (kind) {
    case 'welcome':
      return `When somebody joins your ${words.it} in the app`;
    case 'trial_check_in':
      return `On day ${String(draft.trialCheckInDay)} of a trial`;
    case 'trial_ending':
      return `${daysOf(draft.trialEndingDays)} before a trial ends`;
    case 'membership_ending':
      return `${daysOf(draft.membershipEndingDays)} before a membership ends`;
    case 'payment_overdue':
      return `${overdueAfter(use.billsOverdueDays).replace('its', "a payment's")}`;
    case 'class_reminder':
      return `${draft.classReminderHours === 1 ? '1 hour' : `${String(draft.classReminderHours)} hours`} before a class or session they booked`;
    case 'birthday':
      return `On a ${words.person}'s birthday`;
    case 'milestone':
      return draft.milestones.length === 0 ? 'No number of visits picked' : `At ${listed(draft.milestones.map((n) => n.toLocaleString('en')))} visits`;
    case 'miss_you':
      return `After ${daysOf(draft.missYouDays)} without a check-in`;
    default:
      return `After ${String(draft.reviewVisits)} visits`;
  }
}

/** Where the days before a bill reads Overdue are changed, said under Payment overdue. */
export const OVERDUE_DAYS_NOTE = 'It follows the grace period you set in Billing rules on Memberships.';
export const OVERDUE_DAYS_ASK = 'It follows the grace period in Billing rules on Memberships, which staff who can change the price list set.';

/** What a message needs from the gym that the gym does not have yet, so nobody will get it:
 *  the sentence, the place whose button opens where to set it up, that button's words, and
 *  who can for somebody who cannot open the place. Null when nothing is missing. */
export function messageMissing(kind, orgType, use) {
  const words = orgWords(orgType);
  const priceList = { place: 'memberships', button: 'Open Memberships', ask: 'Staff who can change the price list add one on Memberships.' };
  if ((kind === 'trial_check_in' || kind === 'trial_ending') && use?.trialOnList === false) {
    return { ...priceList, note: `There is no trial on your price list and nobody is on one, so nobody will get this yet. Add a trial on Memberships, and give it to a ${words.person} on their page.` };
  }
  if ((kind === 'membership_ending' || kind === 'payment_overdue') && use?.priceList === false) {
    return { ...priceList, note: `Your price list is empty, so no ${words.person} has a membership in the app and nobody will get this yet.` };
  }
  if (kind === 'class_reminder' && use?.bookings === false) {
    return {
      place: 'classes',
      button: 'Open Classes',
      ask: 'Staff who can change the timetable add classes on Classes.',
      note: `There is no class on your calendar and no ${words.coach} offers personal training, so no ${words.person} has a booking and nobody will get this yet.`,
    };
  }
  if (kind === 'payment_overdue' && use?.payments === false) {
    return {
      place: 'members',
      button: say('Open Members'),
      ask: 'Staff who can record payments do it on a person\'s page.',
      note: `No payment has been recorded in the app in the last ${String(GYM_MESSAGE_PAYMENTS_DAYS)} days, so nobody will get this yet. It is only sent while you record payments here, on a ${words.person}'s page: otherwise people who paid you somewhere else would be told they owe.`,
    };
  }
  return null;
}

/** The three messages that count visits. */
export const needsCheckIn = (kind) => kind === 'milestone' || kind === 'miss_you' || kind === 'review';

/** Said on those three when nobody has been checked in lately. */
export function noCheckInNote(orgType) {
  return `This one counts check-ins. Nobody has been checked in at your ${orgWords(orgType).it} in the last ${String(GYM_MESSAGE_CHECK_IN_DAYS)} days, so nobody will get it yet.`;
}
/** Who can, for somebody who cannot open Attendance. */
export const NO_CHECK_IN_ASK = 'Staff who can open Attendance check people in there.';

/** The line beside the heading while the section is shut. */
export function messageSettingsSummary(kept) {
  if (kept === null) return '';
  const on = MESSAGE_KINDS.filter((kind) => kept.on[kind]).length;
  if (on === 0) return 'All switched off';
  return on === MESSAGE_KINDS.length ? `All ${String(on)} on` : `${String(on)} of ${String(MESSAGE_KINDS.length)} on`;
}

/** Said above the messages: what these are, where they go, and what a member controls. */
export function messageSettingsNote(orgType) {
  const words = orgWords(orgType);
  return `The app sends these to your ${words.people} automatically. Each lands in their Inbox in the app. Nobody gets more than one a day, apart from a class reminder, and none is sent at night. A ${words.person} can switch them off for themselves, except Welcome and Payment overdue. Where you see ${say(NAME_PLACE)} below, each ${words.person} reads their own first name: "Happy birthday, Priya!"`;
}

/** Said on the Sent messages page, which lists only what staff typed: the app sends these
 *  too, and where they are changed. */
export const SENT_AUTOMATIC_NOTE = `The app also sends ${String(MESSAGE_KINDS.length)} messages automatically, like ${messageName('welcome')}, ${messageName('membership_ending')} and ${messageName('birthday')}. Those are not listed here.`;
/** Who can, for somebody who cannot open the box. */
export const SENT_AUTOMATIC_ASK = 'The owner can switch them on or off.';
