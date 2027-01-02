import { say } from '../../utils/ownWords';
import { reviewCount, hoursWords } from '@app/shared';
import { clockLabel } from './hoursView';
import { dayWords, openWords, peopleHours, shiftsWords, toCheckWords } from './staffHoursView';

// CLASSES AND SESSIONS ON STAFF HOURS (ROADMAP 32b-i; spec Part 3 §19): the words and rules of the Summary, the items to
// review and one person's classes and sessions, away from the screens. What counts is the server's to decide
// (`staffHours/workRepo.ts`): nothing here decides it again.

const counted = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const classesWords = (n) => counted(n, 'class', 'classes');
export const sessionsWords = (n) => counted(n, 'personal training session', 'personal training sessions');

/** The tabs of the page, and where each is in its address. */
export const VIEWS = [
  { key: 'summary', label: 'Summary' },
  { key: 'hours', label: 'Hours' },
];
export const viewOf = (params) => (params.get('view') === 'hours' ? 'hours' : 'summary');

// ── The Summary ─────────────────────────────────────────────────────────────

/** "8 items to review" and what they are; null with none. */
export function reviewWords(review) {
  const n = reviewCount(review);
  if (n === 0) return null;
  const parts = [
    ...(review.classes > 0 ? [classesWords(review.classes)] : []),
    ...(review.sessions > 0 ? [sessionsWords(review.sessions)] : []),
    ...(review.people > 0 ? [peopleHours(review.people)] : []),
  ];
  return { title: counted(n, 'item to review', 'items to review'), detail: parts.join(' · ') };
}

/** What waits in the weeks that have ended, where the days on the screen are not the days it is counted on. */
export function endedElsewhere(page) {
  if (page.ended === null || (page.ended.from === page.from && page.ended.to === page.to)) return null;
  // Days that hold the whole of it have it in their own count.
  return page.ended.from >= page.from && page.ended.to <= page.to ? null : page.ended;
}

/** What somebody else has to put right, said to a reader who may not; null with nothing. */
export function forOthersWords(others) {
  const parts = [...(others.classes > 0 ? [classesWords(others.classes)] : []), ...(others.sessions > 0 ? [sessionsWords(others.sessions)] : [])];
  if (parts.length === 0) return null;
  const one = others.classes + others.sessions === 1;
  return `${parts.join(' and ')} ${one ? 'is' : 'are'} not counted or not marked yet. The owner, or staff who manage the timetable, can correct ${one ? 'it' : 'them'}.`;
}

const NONE = '–';
/** Sessions the member missed: no-shows and late cancellations together. Always said of the member, never of the trainer who
 *  waited for them; null with none. */
export const missedOf = (work) => work.noShows + work.lateCancels;
export function missedWords(work) {
  const n = missedOf(work);
  if (n === 0) return null;
  return n === 1 ? say('1 missed by the member') : say`${n.toLocaleString('en')} missed by members`;
}

/** The four figures of a person, or of everybody, each in words; a dash where there is nothing to count, never a nought
 *  that was not counted. */
export function figures(minutes, work) {
  const sessions = work.sessions + missedOf(work) > 0;
  return {
    hours: minutes === null ? NONE : hoursWords(minutes),
    classes: work.classes > 0 ? work.classes.toLocaleString('en') : NONE,
    attendees: work.attendees === null ? NONE : work.attendees.toLocaleString('en'),
    sessions: sessions ? work.sessions.toLocaleString('en') : NONE,
    missed: missedWords(work),
  };
}

/** Everybody's figures added up. */
export function totalRow(people) {
  const sum = (of) => people.reduce((n, p) => n + of(p), 0);
  const some = (of) => people.some((p) => of(p) !== null);
  return {
    minutes: some((p) => p.minutes) ? sum((p) => p.minutes ?? 0) : null,
    work: {
      classes: sum((p) => p.work.classes),
      attendees: some((p) => p.work.attendees) ? sum((p) => p.work.attendees ?? 0) : null,
      sessions: sum((p) => p.work.sessions),
      noShows: sum((p) => p.work.noShows),
      lateCancels: sum((p) => p.work.lateCancels),
      notMarked: sum((p) => p.work.notMarked),
    },
  };
}

/** What a person's line says beside their figures: what is not in them yet. */
export function rowTags(person, today, shape) {
  const open = openWords(person.open, today, shape);
  return [
    ...(open !== null ? [{ tone: open.missed ? 'warn' : 'good', text: open.text }] : []),
    ...(person.waiting.minutes > 0 ? [{ tone: 'warn', text: `${hoursWords(person.waiting.minutes)} not approved` }] : []),
    ...(person.work.notMarked > 0 ? [{ tone: 'warn', text: `${sessionsWords(person.work.notMarked)} not marked` }] : []),
  ];
}

/** Whether anybody did anything in these days. */
export const anyWork = (people) => people.some((p) => (p.minutes ?? 0) > 0 || p.work.classes > 0 || p.work.sessions + missedOf(p.work) + p.work.notMarked > 0);

/** What the columns count, under the table. */
export const summaryKey = () => [
  ['Attendees', 'people marked Attended in each class.'],
  ['Personal training', say('sessions the member attended.')],
  ['Missed', say('the member did not come, or cancelled late.')],
];

// ── One class ───────────────────────────────────────────────────────────────

/** "Tue 29 Dec, 6:00 PM". */
export const classWhen = (c, clockFormat) => `${dayWords(c.day)}, ${clockLabel(c.startMinute, clockFormat)}`;

/** Who attended, in words: "13 attendees", "No bookings", "9 booked, attendance not marked". */
export function attendedWords(c) {
  const marked = c.attended + c.noShows;
  if (marked + c.notMarked === 0) return 'No bookings';
  if (marked === 0) return `${counted(c.notMarked, 'person', 'people')} booked, attendance not marked`;
  const who = c.attended === 0 ? 'No one attended' : counted(c.attended, 'attendee', 'attendees');
  return c.notMarked > 0 ? `${who}, ${c.notMarked.toLocaleString('en')} not marked` : who;
}

/** A class's tags on a person's own list: why it is not counted, and whose it was. */
export function classTags(c) {
  return [
    ...(c.state === 'closed_day' ? [{ tone: 'warn', text: `Not counted: closed that day${c.closed?.note ? ` (${c.closed.note})` : ''}` }] : []),
    ...(c.state === 'not_held' ? [{ tone: 'plain', text: 'Not counted: did not take place' }] : []),
    ...(c.coveredFor !== null ? [{ tone: 'info', text: `Covered for ${c.coveredFor}` }] : []),
  ];
}

// ── The items to review ─────────────────────────────────────────────────────

/** The groups of the list, in the order they are dealt with: whether a class counts at all comes before who was there. */
export const REVIEW_GROUPS = [
  { key: 'no_coach', title: 'Classes without a coach', why: 'Not counted for anyone until their coach is chosen.' },
  { key: 'closed_day', title: 'Classes on a day you were closed', why: 'Not counted until somebody confirms that they took place.' },
  { key: 'attendance', title: 'Classes with attendance not marked', why: 'The class is counted. People who are not marked are not counted as attendees.' },
  { key: 'sessions', title: 'Personal training sessions not marked', why: 'Not counted until they are marked Attended or No-show.' },
  { key: 'hours', title: 'Hours to check', why: 'Shifts that are not approved, or have no clock-out.' },
];

export const groupOfClass = (c) => (c.state === 'no_coach' || c.state === 'closed_day' ? c.state : 'attendance');

/** The lines under a class to review: when, whose, and what is wrong with it. */
export function classFacts(c, clockFormat, businessName) {
  const who = c.coach === null ? 'No coach' : `Coach: ${c.coach.name}`;
  const lines = [`${classWhen(c, clockFormat)} · ${who}`];
  const booked = c.attended + c.noShows + c.notMarked;
  if (c.state === 'not_held') {
    lines.push(booked === 0 ? 'No bookings' : 'Its bookings are cancelled.');
  } else if (groupOfClass(c) === 'attendance' && c.notMarked > 0) {
    lines.push(
      c.attended + c.noShows === 0
        ? `${counted(booked, 'person', 'people')} booked. No one is marked Attended or No-show.`
        : `${counted(booked, 'person', 'people')} booked. ${c.notMarked.toLocaleString('en')} ${c.notMarked === 1 ? 'is' : 'are'} not marked.`,
    );
  } else {
    lines.push(attendedWords(c));
  }
  if (c.closed !== null) lines.push(`${businessName} was closed on this day${c.closed.note ? ` (${c.closed.note})` : ''}.`);
  return lines;
}

/** The other classes of the same weekly time with no coach: one answer can settle them all. */
export const sameSlot = (classes, c) => (c.slot === null || c.coach !== null ? [] : classes.filter((o) => o.id !== c.id && o.slot === c.slot && o.coach === null && o.state === 'no_coach'));

/** The words of the tick that settles them: "Also for 3 other Yoga Flow classes at this time without a coach". */
export function sameSlotWords(c, others) {
  const days = others.slice(0, 3).map((o) => dayWords(o.day).replace(/^[A-Z][a-z]{2} /, ''));
  const more = others.length - days.length;
  return {
    label: `Also for ${others.length === 1 ? '1 other' : `${others.length.toLocaleString('en')} other`} ${c.name} ${others.length === 1 ? 'class' : 'classes'} at this time with no coach`,
    days: `${days.join(', ')}${more > 0 ? ` and ${more.toLocaleString('en')} more` : ''}`,
  };
}

/** A person's hours to look at: what waits, and what to check first. */
export function hoursFacts(person) {
  const missed = person.open !== null && person.open.missed ? `No clock-out on ${dayWords(person.open.workDay)}` : null;
  const waiting = person.waiting.entries > 0 ? [shiftsWords(person.waiting.entries), hoursWords(person.waiting.minutes), 'not approved', toCheckWords(person.waiting.check)].filter((w) => w !== null) : [];
  const said = waiting.length === 0 ? null : `${waiting.slice(0, 3).join(' · ').replace(' · not approved', ' not approved')}${waiting.length > 3 ? ` · ${waiting[3]}` : ''}`;
  return { lines: [said, missed].filter((w) => w !== null), button: waiting.length > 0 ? 'Check and approve' : 'Add finish time' };
}

/** Said over a list that names only the oldest of what there is, in one sentence; null where all of it is there. */
export function partWords(data) {
  const of = (shown, total, one, many) => (total > shown ? [`${shown.toLocaleString('en')} of ${counted(total, one, many)}`] : []);
  const parts = [...of(data.classes.length, data.classesTotal, 'class', 'classes'), ...of(data.sessions.length, data.sessionsTotal, 'personal training session', 'personal training sessions')];
  return parts.length === 0 ? null : `Showing the oldest ${parts.join(' and ')}. The rest appear as you finish these.`;
}

// ── Who taught a class ──────────────────────────────────────────────────────

/** What the correction asks the server for. `c` is the class as it stands on the screen. */
export const seenClass = (c) => ({ id: c.id, coachUserId: c.coach?.userId ?? null, held: c.state !== 'not_held' });

/** The choices of "Who taught this class?". `mayEnd`: whether this place offers that it did not take place. */
export function taughtChoices(c, mayEnd) {
  return [
    ...(c.coach !== null ? [{ value: 'same', label: c.coach.name, note: 'Shown as the coach now' }] : []),
    { value: 'coach', label: c.coach === null ? 'A staff member' : 'Another staff member', note: null },
    { value: 'nobody', label: 'It took place without a coach', note: 'The class is not counted for anyone' },
    ...(mayEnd ? [{ value: 'not_held', label: 'It did not take place', note: 'The class is not counted for anyone, and its bookings are cancelled' }] : []),
  ];
}

/** Who can be picked: everybody but the coach it has, somebody who has left said so. */
export const teacherOptions = (teachers, c) =>
  teachers.filter((t) => t.userId !== c.coach?.userId).map((t) => ({ value: t.userId, label: t.onStaff ? t.name : `${t.name} (no longer on staff)` }));

/** What Save still waits for; null once it can be pressed. */
export function taughtNeeds(choice, userId) {
  if (choice === '' || choice === 'same') return 'Choose who taught it.';
  return choice === 'coach' && userId === '' ? 'Choose the staff member.' : null;
}

/** What Save will do, in one sentence. */
export function taughtWill(c, choice, name, others = 0) {
  const what = others > 0 ? `these ${(others + 1).toLocaleString('en')} classes` : 'this class';
  if (choice === 'coach' && name !== null) return c.coach === null ? `${name} becomes the coach of ${what}, here and on the calendar.` : `Saving moves ${what} from ${c.coach.name} to ${name}, here and on the calendar.`;
  if (choice === 'nobody') return c.coach === null ? null : `Saving takes ${what} off ${c.coach.name}, here and on the calendar.`;
  return null;
}

/** Said of a class that somebody else settled while it was open here. */
export const SETTLED_ELSEWHERE = 'Somebody else has already corrected this class.';

/** What was done, said where it was pressed. */
export function taughtDone(c, by, name, clockFormat, others = 0) {
  const which = others > 0 ? `${(others + 1).toLocaleString('en')} ${c.name} classes` : `${c.name}, ${classWhen(c, clockFormat)}`;
  const are = others > 0 ? 'are' : 'is';
  switch (by) {
    case 'coach':
      return `${which} ${are} now counted for ${name}.`;
    case 'nobody':
      return `${which} ${are} saved as taken without a coach.`;
    case 'held':
      return c.coach === null ? `${which} ${are} saved as held.` : `${which} ${are} now counted for ${c.coach.name}.`;
    case 'not_held':
      return `${which} ${are} saved as not held, and not counted.`;
    default:
      return `${which}: attendance is left unmarked.`;
  }
}

// ── One session ─────────────────────────────────────────────────────────────

/** "Mon 28 Dec, 6:30 PM · 60 min". */
export const sessionWhen = (s, clockFormat) => `${dayWords(s.localDate)}, ${clockLabel(s.localStartMinute, clockFormat)} · ${hoursWords(s.minutes)}`;

/** How it went, said of the member: a bare "No-show" on a trainer's page reads as the trainer's. */
export function sessionTag(s) {
  switch (s.status) {
    case 'attended':
      return { tone: 'good', text: say('Member attended') };
    case 'no_show':
      return { tone: 'warn', text: say('Member no-show') };
    case 'late_cancelled':
      return { tone: 'warn', text: say('Member cancelled late') };
    case 'booked':
      return { tone: 'plain', text: 'Not marked' };
    default:
      return null;
  }
}

/** Who marked it, and whether it used one of the member's sessions. */
export function sessionNote(s) {
  const used = s.packCharged || s.usesLimit;
  return [
    ...(s.markedBy !== null && (s.status === 'attended' || s.status === 'no_show') ? [`Marked by ${s.markedBy}`] : []),
    ...(s.status === 'late_cancelled' && used ? [say("One of the member's sessions was used")] : []),
  ].join(' · ');
}

/** Who a session was with. The name is not sent to somebody who neither manages the timetable nor gave it. */
export const sessionWho = (s, mayName) => s.name ?? (mayName ? 'Somebody no longer on your list' : 'Personal training session');

// ── One person ──────────────────────────────────────────────────────────────

/** What one person did, as the three buttons over their page: each has its figure, and pressing it shows what is behind it.
 *  `work`: the server's answer, null where it could not be read; `hours`: null where nobody records them, or where
 *  `hoursLost` says they could not be read. `off`: nothing to open. `empty`: nothing in it. `lost`: not known, never none. */
export function workPicks(work, hours, hoursLost = false) {
  const { minutes, waiting } = hoursOf(hours);
  const t = work?.totals ?? null;
  const classes = work?.classes.length ?? 0;
  const sessions = work?.sessions.length ?? 0;
  const lost = { figure: NONE, detail: 'Could not be loaded', off: true, empty: true, lost: true };
  const none = work === null ? lost : { figure: NONE, detail: 'None on these dates', off: true, empty: true };
  const notCounted = t === null ? 0 : classes - t.classes;
  return [
    {
      key: 'hours',
      label: 'Hours',
      ...(hoursLost
        ? lost
        : minutes === null
        ? { figure: NONE, detail: 'Not recorded', off: true, empty: true }
        : { figure: hoursWords(minutes), detail: minutes === 0 ? 'None on these dates' : waiting === 0 ? 'Approved' : waiting === minutes ? 'Not approved yet' : `${hoursWords(waiting)} not approved`, off: false, empty: hours.days.length === 0 }),
    },
    {
      key: 'classes',
      label: 'Classes',
      ...(classes === 0
        ? none
        : { figure: t.classes.toLocaleString('en'), detail: t.attendees !== null ? counted(t.attendees, 'attendee', 'attendees') : t.classes > 0 ? 'Taught' : `${notCounted.toLocaleString('en')} not counted`, off: false, empty: false }),
    },
    {
      key: 'sessions',
      label: 'Personal training',
      ...(sessions === 0
        ? none
        : {
            figure: counted(t.sessions, 'session', 'sessions'),
            detail: [missedWords(t), ...(t.notMarked > 0 ? [`${t.notMarked.toLocaleString('en')} not marked`] : [])].filter((words) => words !== null).join(' · ') || 'Attended',
            off: false,
            empty: false,
          }),
    },
  ];
}

/** Whether they taught a class or had a session booked in these days. */
export const anyOwnWork = (work) => work !== null && (work.classes.length > 0 || work.sessions.length > 0);

/** The one a person's page is on: the one asked for, or the first with something in it; null where nothing opens. */
export const pickOn = (asked, picks) => (picks.find((p) => p.key === asked && !p.off) ?? picks.find((p) => !p.empty) ?? picks.find((p) => !p.off) ?? null)?.key ?? null;

/** What "missed" means, over a list that has one. */
export const missedMeans = (totals) => (missedOf(totals) > 0 ? say('Missed means the member did not come, or cancelled late.') : null);

/** A person's hours as the figure over their tabs: minutes worked, and the finished shifts nobody has approved; null where
 *  their hours are not recorded and there are none. */
export function hoursOf(hours) {
  if (hours === null || (!hours.recordsHours && hours.days.length === 0)) return { minutes: null, waiting: 0 };
  const shifts = hours.days.flatMap((d) => d.entries).filter((e) => e.clockedOutAt !== null);
  return { minutes: hours.days.reduce((n, d) => n + d.minutes, 0), waiting: shifts.filter((e) => !e.approved).reduce((n, e) => n + e.minutes, 0) };
}

/** How many of a person's classes or sessions show before View all. */
export const WORK_FIRST = 10;

/** A class as it is once a correction of it is saved, so that its card never says what is no longer so. */
export function classAfter(c, taught, name) {
  if (taught.by === 'coach') return { ...c, coach: { userId: taught.userId, name }, state: 'counted' };
  if (taught.by === 'nobody') return { ...c, coach: null, state: 'counted' };
  if (taught.by === 'not_held') return { ...c, state: 'not_held' };
  return taught.by === 'held' ? { ...c, state: 'counted' } : c;
}

/** The class with its people as they are now marked. */
export function attendanceAfter(c, list) {
  const many = (status) => (Array.isArray(list?.booked) ? list.booked : []).filter((b) => b.status === status).length;
  return { ...c, attended: many('attended'), noShows: many('no_show'), notMarked: many('booked') };
}

/** What marking a class's attendance came to, once nobody is left to mark; null while somebody is. */
export function attendanceDone(list) {
  const rows = Array.isArray(list?.booked) ? list.booked : [];
  if (rows.some((b) => b.status === 'booked')) return null;
  const attended = rows.filter((b) => b.status === 'attended').length;
  return `Attendance saved: ${counted(attended, 'attendee', 'attendees')}, ${counted(rows.length - attended, 'no-show', 'no-shows')}.`;
}

/** The classes of one group with the ones dealt with since the list was opened, in the order they were held, so that no card
 *  moves while it is being used. `done`: `Map` of `group:id` to `{ c, text }`. */
export function groupCards(group, classes, done) {
  const here = classes.filter((c) => groupOfClass(c) === group).map((c) => {
    const was = done.get(`${group}:${c.id}`);
    return was === undefined ? { c, text: null } : { c: was.c, text: was.text };
  });
  const ids = new Set(here.map((card) => card.c.id));
  for (const [key, was] of done) if (key.startsWith(`${group}:`) && !ids.has(was.c.id)) here.push({ c: was.c, text: was.text });
  const at = ({ c }) => `${c.day} ${String(c.startMinute).padStart(4, '0')} ${c.id}`;
  return here.sort((a, b) => (at(a) < at(b) ? -1 : 1));
}

/** A class as the calendar has it, for the box that asks who taught it. */
export const taughtFrom = (session) => ({
  id: session.id,
  name: session.name,
  day: session.localDate,
  startMinute: session.startMinute,
  slot: session.scheduleId ?? null,
  coach: typeof session.coachUserId === 'string' ? { userId: session.coachUserId, name: session.coachName ?? 'Former coach' } : null,
  state: 'counted',
});
