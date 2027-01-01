// Your website in the console (ROADMAP 20c-iv-a; Q3): what the owner typed, whether it changed, and the requests that save
// it. Everything waits for Save or Publish.
import {
  COACH_WORDS,
  coachesWords,
  GYM_CONTACT_WORDS,
  GYM_FACILITIES,
  GYM_FACILITY_WORDS,
  GYM_PAGE_LINKS,
  GYM_PAGE_MAX_COACHES,
  GYM_PAGE_PARTS,
  GYM_PAGE_MAX_OWN_FACILITIES,
  GYM_PAGE_MAX_OWN_FACILITY_CHARS,
  GYM_PAGE_MAX_SECTIONS,
  GYM_PAGE_MAX_HIGHLIGHTS,
  GYM_PAGE_MAX_QUESTIONS,
  GYM_POSTAL_ADDRESS_MAX_CHARS,
  OWN_WORDS,
  cleanGymContactEmail,
  coachOfSpot,
  coachProblem,
  coachSpot,
  dayAfter,
  emptyHighlight,
  emptyQuestion,
  gymContactPhoneProblem,
  highlightProblem,
  isCoachSpot,
  isPhotoPlace,
  isSectionPart,
  offerProblem,
  offerShows,
  paymentDetailIn,
  paymentDetailWords,
  websitePaymentDetails,
  oneLine,
  pageLinkWords,
  questionProblem,
  photosPerSpot,
  readPageLink,
  sectionProblem,
  SECTION_WORDS,
  tidyCoach,
  tidySection,
  tidyHighlight,
  tidyOffer,
  tidyQuestion,
  typedFacility,
} from '@app/shared';
import { lookOf, pageParts } from '../gymPageLooks';
import { gymToday } from './hoursView';
import { pageSuggestions } from './pageWords';
import { say, sayReply } from '../../utils/ownWords';

export const FACILITY_CHOICES = GYM_FACILITIES.map((key) => ({ key, label: GYM_FACILITY_WORDS[key] }));

export function pageDraft(page) {
  return {
    shown: page?.shown === true,
    headline: page?.headline ?? '',
    about: page?.about ?? '',
    facilities: [...(page?.facilities ?? [])],
    ownFacilities: [...(page?.ownFacilities ?? [])],
    // A photo the page has is `{ key: its id, id, place }`; one added here and not yet saved
    // is `{ key, id: null, place, uploadKey, base64, preview }` (20c-iv-b; its place, Q3).
    photos: (page?.photos ?? []).map((photo) => ({ key: photo.id, id: photo.id, place: photo.place })),
    // The price list's lines the page shows, by id (Q1).
    memberships: (page?.memberships ?? []).filter((m) => m.shown).map((m) => m.typeId),
    // The lines visitors may pay for online on the website: the website's own setting, apart from Sell in the app (Q4; Kd,
    // 2026-12-19).
    payOnline: (page?.memberships ?? []).filter((m) => m.payOnline).map((m) => m.typeId),
    // The logo the page has is `{ id }`; one picked here and not yet saved is `{ id: null, base64, preview, width, height }` (Q2).
    logo: page?.logo ? { id: page.logo.id } : null,
    // The page's look and colour (Q3).
    ...lookOf(page),
    // The parts the page shows, in its order (Q3).
    parts: partsOf(page),
    // Which of the address, phone, WhatsApp and email it shows, the links as typed, and the details as Settings keeps them
    // (Q9-a): a detail changed here is saved to Settings too.
    reach: { ...NO_REACH, ...(page?.reach ?? {}) },
    links: Object.fromEntries(GYM_PAGE_LINKS.map((link) => [link, page?.links?.[link] ?? ''])),
    contact: { address: page?.contact?.address ?? '', phone: page?.contact?.phone ?? '', email: page?.contact?.email ?? '' },
    // Why choose us, the special offer and the questions and answers, as typed (Q9-b).
    highlights: (page?.highlights ?? []).map((h) => ({ title: h.title, line: h.line })),
    offer: page?.offer ? { title: page.offer.title, line: page.offer.line, ends: page.offer.ends } : null,
    questions: (page?.questions ?? []).map((q) => ({ question: q.question, answer: q.answer })),
    // The business's own sections, shown or hidden (Q10): the parts say which, and where.
    sections: (page?.sections ?? []).map((one) => ({ id: one.id, title: one.title, words: one.words })),
    // The coaches (Q11), each linked to a member of staff or typed, and whether the business ticked that they agreed.
    coaches: (page?.coaches ?? []).map(draftCoach),
  };
}

const draftCoach = (c) => ({ id: c.id, staffUserId: c.staffUserId, name: c.name, role: c.role, words: c.words, agreed: c.agreed, version: c.version });

/** The same words, photos or ticks, though the page was read again since. */
export const sameAnswer = (a, b) => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => sameAnswer(a[key], b[key]));
};

/** What is merged by its own rule after a Save that failed, or is a switch and not an answer. */
const OWN_MERGE = ['shown', 'sections', 'coaches', 'photos', 'logo', 'contact'];
/** After a Save that failed: what this window never changed is taken from the page as it now is (`fresh`), and the rest stays
 *  as it was typed here. `base` is the page this window had read. */
export function rebaseFields(draft, base, fresh) {
  const was = pageDraft(base);
  const now = pageDraft(fresh);
  return Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, !OWN_MERGE.includes(key) && key in now && sameAnswer(value, was[key]) ? now[key] : value]));
}

// ── SECTIONS OF THE BUSINESS'S OWN (Q10) ──────────────────────────────────────
//
// Up to six, such as Kids classes, each a title, its words and up to three photos. A section is a part of the website like
// the others, by its id: the browser makes the id when the section is added, so its photos can name it in the same Save.

const newSectionId = () => globalThis.crypto.randomUUID();

/** A section added where Add section stands (the end, or just above Opening hours when they end the page), with an idea's
 *  title or none. `{ draft, id }`; at the most the website shows, the draft as it was and no id. */
export function addSection(draft, title = '', makeId = newSectionId) {
  if (draft.sections.length >= GYM_PAGE_MAX_SECTIONS) return { draft, id: null };
  const id = makeId();
  return { draft: showPart({ ...draft, sections: [...draft.sections, { id, title, words: '' }] }, id), id };
}

export function editSection(draft, id, key, value) {
  return { ...draft, sections: draft.sections.map((one) => (one.id === id ? { ...one, [key]: value } : one)) };
}

/** A section taken off the website with its photos: on Save the server removes them too. */
export function removeSection(draft, id) {
  return {
    ...draft,
    sections: draft.sections.filter((one) => one.id !== id),
    parts: draft.parts.filter((part) => part !== id),
    photos: draft.photos.filter((photo) => photo.place !== id),
  };
}

/** After a Save that failed, refused because the sections were changed in another window or stopped part way (Q10): this
 *  window's sections laid on the page as it now is (`fresh`), merged against the page this window loaded (`base`). Words
 *  typed here are kept; a section added here stays, and one removed here stays removed; one removed elsewhere leaves, from
 *  the parts and with its photos; one added elsewhere comes in, shown where the page shows it. So the next Save names only
 *  what this window did, and never removes or puts back what another did. */
export function rebaseSections(draft, base, fresh) {
  const had = new Set((base.sections ?? []).map((one) => one.id));
  const mine = new Map(draft.sections.map((one) => [one.id, one]));
  const now = fresh.sections ?? [];
  const sections = [
    ...now.filter((one) => mine.has(one.id) || !had.has(one.id)).map((one) => mine.get(one.id) ?? one),
    ...draft.sections.filter((one) => !had.has(one.id) && !now.some((there) => there.id === one.id)),
  ];
  const keep = new Set(sections.map((one) => one.id));
  const parts = draft.parts.filter((part) => !isSectionPart(part) || keep.has(part));
  (fresh.parts ?? []).forEach((part, at) => {
    if (isSectionPart(part) && !had.has(part) && keep.has(part) && !parts.includes(part)) parts.splice(Math.min(at, parts.length), 0, part);
  });
  return { ...draft, sections, parts, photos: draft.photos.filter((photo) => isPhotoPlace(photo.place) || isCoachSpot(photo.place) || keep.has(photo.place)) };
}

export const sectionOf = (draft, id) => draft.sections.find((one) => one.id === id) ?? null;
/** Whether an idea's title is one of the sections already, so its button shows it added. */
export const hasSection = (draft, title) => draft.sections.some((one) => oneLine(one.title).toLowerCase() === title.toLowerCase());

/** The sections as the server keeps them: each title one line, its words with their lines. */
const keptSections = (draft) => draft.sections.map(tidySection);
export const sectionsChanged = (draft, page) => JSON.stringify(keptSections(draft)) !== JSON.stringify(keptSections(pageDraft(page)));

/** A section with no title, keyed `section-{id}`: it has no heading and no name in the menu, so Save waits for one. */
export function sectionProblems(draft) {
  const problems = {};
  for (const one of draft.sections) if (sectionProblem(one) !== null) problems[`section-${one.id}`] = SECTION_WORDS.needs_title;
  return problems;
}

// ── THE COACHES (Q11) ─────────────────────────────────────────────────────────
//
// Up to twelve, each a member of staff or the name of somebody without an account, with a role, a few lines and one photo.
// Nobody is on the website until the business ticks that they agreed to be: a coach added, or changed to another person,
// starts unticked, and one typed by hand and since renamed, or given another photo, is asked about again on Save. The browser
// makes a coach's id when it is added, so its photo can name it in the same Save.

const newCoachId = () => globalThis.crypto.randomUUID();

/** A coach added at the end, not ticked, and the part shown. `{ draft, id }`; at the most the website shows, no id. */
export function addCoach(draft, makeId = newCoachId) {
  if (draft.coaches.length >= GYM_PAGE_MAX_COACHES) return { draft, id: null };
  const id = makeId();
  const coach = { id, staffUserId: null, name: '', role: '', words: '', agreed: false, version: null };
  return { draft: showPart({ ...draft, coaches: [...draft.coaches, coach] }, 'coaches'), id };
}

export const coachOf = (draft, id) => draft.coaches.find((c) => c.id === id) ?? null;

/** The name, role or words typed for a coach. */
export function editCoach(draft, id, key, value) {
  return { ...draft, coaches: draft.coaches.map((c) => (c.id === id ? { ...c, [key]: value } : c)) };
}

/** Who the coach is: somebody on the staff (`{ userId, name }` from `page.staff`) or somebody without an account (null). A
 *  different person takes the tick off, since it was the last person who agreed; their name fills the box where it was
 *  empty or the last person's. */
export function pickCoachPerson(draft, id, person, staff) {
  return {
    ...draft,
    coaches: draft.coaches.map((c) => {
      const userId = person?.userId ?? null;
      if (c.id !== id || userId === c.staffUserId) return c;
      const before = staff.find((s) => s.userId === c.staffUserId)?.name ?? null;
      const theirs = c.name.trim() === '' || (before !== null && oneLine(c.name) === oneLine(before));
      return { ...c, staffUserId: userId, name: theirs ? (person?.name ?? '') : c.name, agreed: false };
    }),
  };
}

export function toggleCoachAgreed(draft, id) {
  return { ...draft, coaches: draft.coaches.map((c) => (c.id === id ? { ...c, agreed: !c.agreed } : c)) };
}

/** A coach taken off the website with their photo: on Save the server removes them both. */
export function removeCoach(draft, id) {
  return { ...draft, coaches: draft.coaches.filter((c) => c.id !== id), photos: draft.photos.filter((photo) => photo.place !== coachSpot(id)) };
}

/** A coach both windows have: what this window changed (`mine`, against `was`, as it loaded them) laid on the coach as they now
 *  are (`there`), and nothing else. Who they are and their tick go together, taken from this window only where it changed them
 *  and the other did not: a tick taken off elsewhere, or a tick on somebody else, is never put back. */
function mergeCoach(mine, was, there) {
  const ours = tidyCoach(mine);
  const then = tidyCoach(was);
  const now = draftCoach(there);
  const text = (key) => (ours[key] !== then[key] ? mine[key] : now[key]);
  const moved = (c) => c.staffUserId !== then.staffUserId || c.agreed !== then.agreed;
  const person = moved(ours) && !moved(now) ? mine : now;
  return { ...now, name: text('name'), role: text('role'), words: text('words'), staffUserId: person.staffUserId, agreed: person.agreed };
}

/** After a Save that failed, as `rebaseSections` does for the sections: this window's coaches laid on the page as it now is
 *  (`fresh`), merged against the page this window loaded (`base`). One removed in another window leaves with its photo; one
 *  added there comes in; one added or removed here stays so; one changed in both keeps only what this window changed. */
export function rebaseCoaches(draft, base, fresh) {
  const loaded = new Map((base.coaches ?? []).map((c) => [c.id, c]));
  const had = new Set(loaded.keys());
  const mine = new Map(draft.coaches.map((c) => [c.id, c]));
  const now = fresh.coaches ?? [];
  const laid = (there) => {
    const ours = mine.get(there.id);
    const was = loaded.get(there.id);
    if (ours === undefined) return draftCoach(there);
    return was === undefined ? { ...ours, version: there.version } : mergeCoach(ours, was, there);
  };
  const coaches = [
    ...now.filter((c) => mine.has(c.id) || !had.has(c.id)).map(laid),
    ...draft.coaches.filter((c) => !had.has(c.id) && !now.some((there) => there.id === c.id)),
  ];
  const keep = new Set(coaches.map((c) => c.id));
  return { ...draft, coaches, photos: draft.photos.filter((photo) => !isCoachSpot(photo.place) || keep.has(coachOfSpot(photo.place))) };
}

/** The coaches as the server keeps them. */
const keptCoaches = (draft) => draft.coaches.map(tidyCoach);
export const coachesChanged = (draft, page) => JSON.stringify(keptCoaches(draft)) !== JSON.stringify(keptCoaches(pageDraft(page)));

/** A coach with no name, keyed `coach-{id}`: Save waits for one. */
export function coachProblems(draft) {
  const problems = {};
  for (const c of draft.coaches) if (coachProblem(c) !== null) problems[`coach-${c.id}`] = COACH_WORDS.needs_name;
  return problems;
}

/** Whether somebody linked to the staff still works here: as the server last said for the same person, and for somebody
 *  picked here, whether they are on the staff list. Somebody typed has no account to leave. */
export function coachOnStaff(coach, page) {
  if (coach.staffUserId === null) return true;
  const saved = (page?.coaches ?? []).find((c) => c.id === coach.id);
  if (saved !== undefined && saved.staffUserId === coach.staffUserId) return saved.onStaff !== false;
  return (page?.staff ?? []).some((s) => s.userId === coach.staffUserId);
}

/** Whether visitors see the coach with the draft saved: ticked as agreed, named, and still on the staff where linked to it. */
export const coachSeen = (coach, page) => coach.agreed && oneLine(coach.name) !== '' && coachOnStaff(coach, page);

/** The coaches in the draft visitors do not see yet: on the staff where linked to it, and not ticked or not named. */
export const coachesWaiting = (draft, page) =>
  draft.parts.includes('coaches') ? draft.coaches.filter((c) => coachOnStaff(c, page) && !coachSeen(c, page)) : [];

/** Whether a coach is the person the page has under their id: the same member of staff, and the same name but for its capitals and
 *  spaces. Somebody typed by hand has nothing but the name to tell them from the next person. */
const samePerson = (coach, was) => coach.staffUserId === was.staffUserId && oneLine(coach.name).toLowerCase() === oneLine(was.name).toLowerCase();
const photosOf = (one, id) => one.photos.filter((photo) => photo.place === coachSpot(id)).map((photo) => photo.key);

/** Whether a coach's tick was given for somebody or something else: ticked on the page as it is saved, under another name or without
 *  the photo they have now. One picked from the staff since then is unticked by the picking, so a tick on them is their own. */
function tickIsOld(coach, draft, was) {
  const then = was.coaches.find((c) => c.id === coach.id);
  if (!coach.agreed || then === undefined || !then.agreed || then.staffUserId !== coach.staffUserId) return false;
  return !samePerson(coach, then) || photosOf(draft, coach.id).some((key) => !photosOf(was, coach.id).includes(key));
}

/** Whom a Save asks about: whoever would be shown by a tick that was not theirs (`tickIsOld`), and whoever would be saved and seen by
 *  nobody: named, never ticked, and added or changed here (their photo too), or anybody not ticked where the website goes live with
 *  this Save. `shown`: whether it is live after it. A tick taken off here was an answer, about the same person. */
export function coachesToAsk(draft, page, shown) {
  if (!shown) return [];
  const was = pageDraft(page);
  const theirs = (one, id) => JSON.stringify([one.coaches.filter((c) => c.id === id).map(tidyCoach), photosOf(one, id)]);
  const answered = (coach) => was.coaches.some((c) => c.id === coach.id && c.agreed && samePerson(coach, c));
  const waiting = coachesWaiting(draft, page).filter((c) => !c.agreed && oneLine(c.name) !== '' && !answered(c) && (!page.shown || theirs(draft, c.id) !== theirs(was, c.id)));
  const seen = draft.parts.includes('coaches') ? draft.coaches.filter((c) => coachSeen(c, page) && tickIsOld(c, draft, was)) : [];
  return draft.coaches.filter((c) => waiting.includes(c) || seen.includes(c));
}

/** The draft as it is saved, whether anybody was asked or not: `agreed`, whom the business has just said agreed, ticked, and a tick
 *  that was not theirs off. */
export function answeredCoaches(draft, page, agreed) {
  const was = pageDraft(page);
  return { ...draft, coaches: draft.coaches.map((c) => (agreed.includes(c.id) ? { ...c, agreed: true } : tickIsOld(c, draft, was) ? { ...c, agreed: false } : c)) };
}

/** The next seven days of classes as visitors would read them: a class's coach named only for a coach the website shows,
 *  by the name it shows them under. */
function previewTimetable(timetable, team) {
  if (timetable === null || timetable === undefined) return null;
  const names = new Map(team.filter((c) => c.staffUserId !== null).map((c) => [c.staffUserId, c.name]));
  return {
    today: timetable.today,
    clockFormat: timetable.clockFormat,
    cutDays: timetable.cutDays,
    kinds: timetable.kinds,
    classes: timetable.classes.map(({ coachUserId, ...one }) => ({ ...one, coach: coachUserId === null ? null : (names.get(coachUserId) ?? null) })),
  };
}

// ── THE BUSINESS'S OWN WORDS (Q9-b) ───────────────────────────────────────────
//
// Nothing is added for the business: an idea is a button it presses. An idea's blanks ("[price]") stay until it fills them
// in, and Save waits until none is left. The offer is words only, shown through its last day in the business's own time zone.

const EMPTY_HIGHLIGHT = { title: '', line: '' };
const EMPTY_QUESTION = { question: '', answer: '' };

/** A highlight added at the end: an idea's words, or empty boxes. Never past the most the website shows. */
export function addHighlight(draft, idea = EMPTY_HIGHLIGHT) {
  if (draft.highlights.length >= GYM_PAGE_MAX_HIGHLIGHTS) return draft;
  return { ...draft, highlights: [...draft.highlights, { title: idea.title, line: idea.line }] };
}

export function editHighlight(draft, index, key, value) {
  return { ...draft, highlights: draft.highlights.map((h, i) => (i === index ? { ...h, [key]: value } : h)) };
}

export function removeHighlight(draft, index) {
  return { ...draft, highlights: draft.highlights.filter((_, i) => i !== index) };
}

/** A question added at the end: an idea's question and answer, or empty boxes. */
export function addQuestion(draft, idea = EMPTY_QUESTION) {
  if (draft.questions.length >= GYM_PAGE_MAX_QUESTIONS) return draft;
  return { ...draft, questions: [...draft.questions, { question: idea.question, answer: idea.answer }] };
}

export function editQuestion(draft, index, key, value) {
  return { ...draft, questions: draft.questions.map((q, i) => (i === index ? { ...q, [key]: value } : q)) };
}

export function removeQuestion(draft, index) {
  return { ...draft, questions: draft.questions.filter((_, i) => i !== index) };
}

/** One item of a list moved one place earlier (`by` -1) or later (1); at an end it stays. */
export function moveItem(draft, list, index, by) {
  const to = index + by;
  if (to < 0 || to >= draft[list].length) return draft;
  const items = [...draft[list]];
  [items[index], items[to]] = [items[to], items[index]];
  return { ...draft, [list]: items };
}

/** An offer started with its last day a week on from `today`, the business's own day; the owner changes it. */
export function startOffer(draft, today) {
  return { ...draft, offer: { title: '', line: '', ends: dayAfter(today, 7) } };
}

export function editOffer(draft, key, value) {
  return draft.offer === null ? draft : { ...draft, offer: { ...draft.offer, [key]: value } };
}

export function removeOffer(draft) {
  return { ...draft, offer: null };
}

/** Whether an idea is in the list already, so its button shows it added. */
export const hasHighlight = (draft, idea) => draft.highlights.some((h) => oneLine(h.title) === idea.title);
export const hasQuestion = (draft, idea) => draft.questions.some((q) => oneLine(q.question) === idea.question);

/** The words as the server keeps them: tidied, empty ones dropped. */
const keptHighlights = (draft) => draft.highlights.filter((h) => !emptyHighlight(h)).map(tidyHighlight);
const keptQuestions = (draft) => draft.questions.filter((q) => !emptyQuestion(q)).map(tidyQuestion);
const keptOffer = (draft) => (draft.offer === null ? null : tidyOffer(draft.offer));

export const highlightsChanged = (draft, page) => JSON.stringify(keptHighlights(draft)) !== JSON.stringify(keptHighlights(pageDraft(page)));
export const questionsChanged = (draft, page) => JSON.stringify(keptQuestions(draft)) !== JSON.stringify(keptQuestions(pageDraft(page)));
export const offerChanged = (draft, page) => JSON.stringify(keptOffer(draft)) !== JSON.stringify(keptOffer(pageDraft(page)));

/** What is wrong with each of the business's own words, keyed by where it is said (`highlight-0`, `question-2`, `offer`,
 *  `offer-ends`). An offer kept as it was saved is not read again: one whose last day has passed stays until it is changed
 *  or removed, and the website no longer shows it. */
export function ownWordsProblems(draft, page, today) {
  const problems = {};
  draft.highlights.forEach((h, i) => {
    const problem = emptyHighlight(h) ? null : highlightProblem(h);
    if (problem !== null) problems[`highlight-${i}`] = OWN_WORDS[problem];
  });
  draft.questions.forEach((q, i) => {
    const problem = emptyQuestion(q) ? null : questionProblem(q);
    if (problem !== null) problems[`question-${i}`] = OWN_WORDS[problem];
  });
  if (draft.offer !== null && offerChanged(draft, page)) {
    const problem = offerProblem(draft.offer, today);
    if (problem === 'offer_past' || problem === 'offer_far') problems['offer-ends'] = OWN_WORDS[problem];
    else if (problem !== null) problems.offer = OWN_WORDS[problem];
  }
  return problems;
}

/** Payment details in any of the website's boxes (Q6; Kd, 2026-12-12), keyed as each box's problem: what was found, quoted,
 *  and why it cannot stay. Save waits, as the server refuses them too. */
export function paymentProblems(draft) {
  const found = websitePaymentDetails({
    headline: draft.headline,
    about: draft.about,
    ownFacilities: draft.ownFacilities,
    highlights: draft.highlights,
    questions: draft.questions,
    offer: draft.offer,
    sections: draft.sections,
    coaches: draft.coaches,
  });
  return Object.fromEntries(Object.entries(found).map(([key, detail]) => [key, sayReply(paymentDetailWords(detail))]));
}

/** The part of Your website a box with a problem sits in, for the bar's button that opens it. */
export function problemPart(key) {
  if (key === 'headline') return 'top';
  if (key === 'about') return 'about';
  if (key === 'own-facilities') return 'facilities';
  if (key.startsWith('section-')) return key.slice('section-'.length);
  if (key.startsWith('coach-')) return 'coaches';
  if (key.startsWith('highlight-')) return 'highlights';
  if (key.startsWith('question-')) return 'faq';
  if (key.startsWith('offer')) return 'offer';
  return 'contact';
}

/** Whether the offer has had its last day, on `today`, the business's own day: the website no longer shows it. */
export const offerEnded = (offer, today) => offer !== null && !offerShows(offer, today);

// ── HOW PEOPLE REACH THE BUSINESS (Q9-a) ──────────────────────────────────────
//
// Every tick starts off, and nothing is ticked for the business when a question opens: a trainer's home address or own
// mobile is never put online by a tick nobody pressed. WhatsApp goes with the phone, and a detail emptied here is unticked.

const NO_REACH = { address: false, phone: false, whatsapp: false, email: false };

/** One tick pressed. WhatsApp only with the phone shown; the phone hidden hides WhatsApp too. */
export function toggleReach(draft, key) {
  const on = !draft.reach[key];
  const reach = { ...draft.reach, [key]: on };
  if (key === 'phone' && !on) reach.whatsapp = false;
  if (key === 'whatsapp' && on) reach.phone = true;
  return { ...draft, reach };
}

/** A detail typed in its box: emptied, its tick (and the phone's WhatsApp) goes off. */
export function editContact(draft, key, value) {
  const contact = { ...draft.contact, [key]: value };
  if (value.trim() !== '') return { ...draft, contact };
  const reach = { ...draft.reach, [key]: false };
  if (key === 'phone') reach.whatsapp = false;
  return { ...draft, contact, reach };
}

export function editLink(draft, link, value) {
  return { ...draft, links: { ...draft.links, [link]: value } };
}

/** What is wrong with each box, in the business's own words: `{ instagram: '…', phone: '…' }`, empty when nothing is. */
export function reachProblems(draft) {
  const problems = {};
  for (const link of GYM_PAGE_LINKS) {
    const read = readPageLink(link, draft.links[link]);
    if (!read.ok) problems[link] = sayReply(pageLinkWords(link, read.problem));
  }
  const { address, phone, email } = draft.contact;
  if (address.trim().length > GYM_POSTAL_ADDRESS_MAX_CHARS) problems.address = `Keep the address to ${GYM_POSTAL_ADDRESS_MAX_CHARS} characters.`;
  const phoneProblem = phone.trim() === '' ? null : gymContactPhoneProblem(phone);
  if (phoneProblem !== null) problems.phone = say(GYM_CONTACT_WORDS[phoneProblem]);
  if (email.trim() !== '' && cleanGymContactEmail(email) === null) problems.email = GYM_CONTACT_WORDS.bad_contact_email;
  return problems;
}

/** Every box whose words cannot be saved as typed, each said under its own box: the links and details (Q9-a) and the
 *  business's own words (Q9-b). Save waits until none is left. `today` is the business's own day. */
export function draftProblems(draft, page, today) {
  // A box's own problem (a blank, a missing title) is said before a payment detail in it: both hold Save.
  return { ...paymentProblems(draft), ...reachProblems(draft), ...ownWordsProblems(draft, page, today), ...sectionProblems(draft), ...coachProblems(draft) };
}

/** Under the Website box, where the address kept leaves out what was typed after a "?" (which can name one page of a
 *  site): the address the website will link to, so nobody finds out only after Save. Null otherwise. */
export function websiteNote(draft) {
  const typed = draft.links.website.trim().split('#')[0] ?? '';
  const read = readPageLink('website', typed);
  return read.ok && read.url !== null && typed.includes('?') ? `Your website will link to ${read.url}, without the part after the ?.` : null;
}

/** The links as the server keeps them, where they read: what the draft's website shows. */
const keptLinks = (draft) =>
  Object.fromEntries(
    GYM_PAGE_LINKS.map((link) => {
      const read = readPageLink(link, draft.links[link]);
      return [link, read.ok ? read.url : null];
    }),
  );

export function reachChanged(draft, page) {
  const saved = pageDraft(page);
  return Object.keys(NO_REACH).some((key) => draft.reach[key] !== saved.reach[key]);
}

export function linksChanged(draft, page) {
  const saved = pageDraft(page);
  return GYM_PAGE_LINKS.some((link) => draft.links[link].trim() !== saved.links[link]);
}

/** The details changed here, as Settings' own save takes them (`contactPhone`, …); null when none changed. */
export function contactPatch(draft, page) {
  const saved = pageDraft(page).contact;
  const patch = {};
  if (draft.contact.address.trim() !== saved.address.trim()) patch.postalAddress = draft.contact.address.trim() === '' ? null : draft.contact.address.trim();
  if (draft.contact.phone.trim() !== saved.phone.trim()) patch.contactPhone = draft.contact.phone.trim() === '' ? null : draft.contact.phone.trim();
  if (draft.contact.email.trim() !== saved.email.trim()) patch.contactEmail = draft.contact.email.trim() === '' ? null : draft.contact.email.trim();
  return Object.keys(patch).length === 0 ? null : patch;
}

export const contactChanged = (draft, page) => contactPatch(draft, page) !== null;

/** The number WhatsApp's button carries, or null where visitors get no button. For the number Settings holds, the server's
 *  own reading of it with the business's country. For one typed here and not saved yet, its digits where the server could
 *  read it: written with its country code, or the business has a country. Saving brings the server's own reading. */
export function whatsappDigits(draft, page, gym) {
  const typed = draft.contact.phone.trim();
  if (typed === '') return null;
  if (typed === (page?.contact?.phone ?? '').trim()) return page?.contact?.whatsapp ?? null;
  const digits = typed.replace(/[^0-9]/g, '');
  return digits.length >= 7 && digits.length <= 15 && (typed.startsWith('+') || Boolean(gym?.country)) ? digits : null;
}

/** Get in touch as a visitor would read it with the draft saved: what Settings holds, each only while ticked. */
function previewReach(draft, page, gym) {
  const text = (key) => (draft.reach[key] && draft.contact[key].trim() !== '' ? draft.contact[key].trim() : null);
  const phone = text('phone');
  return {
    address: text('address'),
    phone,
    whatsapp: phone !== null && draft.reach.whatsapp ? whatsappDigits(draft, page, gym) : null,
    email: text('email'),
  };
}

/** What a question fills in when it opens, where the website has nothing there yet (Q3): the first headline and About us of
 *  the business's kind (Kd's own list, 2026-12-10), or every live membership ticked. It stays only if the owner presses Next
 *  with it in place; Skip puts back what was there, so a skipped question, or the questions skipped, never publishes words
 *  or memberships the business did not choose. The draft itself, unchanged, where there is nothing to fill. */
export function askDraft(key, draft, page, gym) {
  const ideas = pageSuggestions(gym);
  if (key === 'headline' && draft.headline === '' && ideas.headlines.length > 0) return { ...draft, headline: ideas.headlines[0] };
  if (key === 'about' && draft.about === '' && ideas.about.length > 0) return { ...draft, about: ideas.about[0] };
  const lines = (page?.memberships ?? []).map((m) => m.typeId);
  if (key === 'memberships' && draft.memberships.length === 0 && lines.length > 0) return { ...draft, memberships: lines };
  return draft;
}

/** What the box that asks before leaving offers to save (33f-ii), by whether visitors can see the website: its button and the
 *  line that says what the button does. A website not published is only ever kept, never put online. */
export function leaveSaveWords(page) {
  if (!page.shown) return { button: 'Save for later', line: 'Save for later keeps them, and nobody sees your website until you press Publish.' };
  if (page.takenDownAt) return { button: 'Save changes', line: 'Save changes keeps them. Your website stays offline until KWAZO puts it back.' };
  return { button: 'Save changes', line: 'Save changes puts them on your website now.' };
}

// ── THE PAGE'S PARTS (Q3) ─────────────────────────────────────────────────────

/** The page's parts in its order (`pageParts`, which the public page draws by). */
export const partsOf = pageParts;

export function partsChanged(draft, page) {
  return draft.parts.join() !== partsOf(page).join();
}

/** The part moved one place up (`by` -1) or down (1); at an end it stays. */
export function movePart(draft, part, by) {
  const at = draft.parts.indexOf(part);
  const to = at + by;
  if (at < 0 || to < 0 || to >= draft.parts.length) return draft;
  const parts = [...draft.parts];
  [parts[at], parts[to]] = [parts[to], parts[at]];
  return { ...draft, parts };
}

export function hidePart(draft, part) {
  return { ...draft, parts: draft.parts.filter((p) => p !== part) };
}

/** A hidden part put back where Add section stands: at the end of the page's parts, or just above Opening hours when they
 *  end the page, so they stay just above Get in touch. A section of the business's own too (Q10). */
export function showPart(draft, part) {
  if (draft.parts.includes(part) || !(GYM_PAGE_PARTS.includes(part) || sectionOf(draft, part) !== null)) return draft;
  const parts = [...draft.parts];
  parts.splice(parts[parts.length - 1] === 'hours' ? parts.length - 1 : parts.length, 0, part);
  return { ...draft, parts };
}

/** The parts not on the website: the named ones, then the business's own sections. */
export function hiddenParts(draft) {
  return [...GYM_PAGE_PARTS, ...draft.sections.map((one) => one.id)].filter((part) => !draft.parts.includes(part));
}

// ── THE LOOK AND COLOUR (Q3) ──────────────────────────────────────────────────

export function lookChanged(draft, page) {
  const saved = lookOf(page);
  return draft.look !== saved.look || draft.colour !== saved.colour;
}

/** The page as visitors would see it with the draft saved: what Your page draws. `hours` are the business's opening
 *  hours, or null while they load. */
export function previewPage(draft, page, gym, hours) {
  const ticked = new Set(draft.memberships);
  // The coaches visitors would see (Q11): none while the part is hidden.
  const team = draft.parts.includes('coaches') ? draft.coaches.filter((c) => coachSeen(c, page)).map(tidyCoach) : [];
  const today = gymToday(gym?.timezone);
  const offerSeen = draft.offer !== null && offerShows(draft.offer, today) && oneLine(draft.offer.title) !== '';
  return {
    name: gym?.name ?? '',
    city: gym?.city ?? null,
    country: gym?.country ?? null,
    orgType: gym?.orgType ?? 'gym',
    headline: tidyHeadline(draft.headline),
    about: draft.about.trim(),
    facilities: inOrder(draft.facilities),
    ownFacilities: [...draft.ownFacilities],
    hours,
    // In the page's own order, as the server lists them.
    memberships: (page?.memberships ?? [])
      .filter((m) => ticked.has(m.typeId))
      .map((m) => ({ typeId: m.typeId, name: m.name, description: m.description, ask: m.ask, free: m.free, price: m.price, amount: m.amount, per: m.per, details: m.details, online: m.online === true })),
    look: draft.look,
    colour: draft.colour,
    parts: [...draft.parts],
    robotCheckKey: null,
    reach: previewReach(draft, page, gym),
    links: keptLinks(draft),
    // As typed and tidied, so a blank still to fill is seen where it would be (Q9-b); the offer only while visitors see it.
    highlights: keptHighlights(draft),
    questions: keptQuestions(draft),
    offer: offerSeen ? keptOffer(draft) : null,
    // The business's own sections, a title still to write included (Q10): the parts say which are drawn.
    sections: keptSections(draft),
    // The coaches visitors would see, and the next seven days of Classes with their coaches' names (Q11).
    coaches: team.map(({ id, name, role, words }) => ({ id, name, role, words })),
    timetable: draft.parts.includes('classes') ? previewTimetable(page?.timetable, team) : null,
    // Your website only: how many coaches visitors do not see yet (not ticked as agreed, or no longer on the staff).
    coachesUnseen: draft.coaches.length - team.length,
    // Your website only: an offer visitors do not see, and why (its last day has passed, or it has no title yet).
    offerUnseen: draft.offer === null || offerSeen ? null : { ended: offerEnded(draft.offer, today), ends: draft.offer.ends },
  };
}

/** What Your website draws: the page as visitors would see it, and in `team` its coaches with those visitors do not see yet, each
 *  marked `waiting`. Nothing made for a visitor is built from it: a card and the website itself never have `team`. */
export function builderPage(draft, page, gym, hours) {
  const waiting = new Set(coachesWaiting(draft, page).map((c) => c.id));
  const team = draft.parts.includes('coaches') ? draft.coaches.filter((c) => waiting.has(c.id) || coachSeen(c, page)) : [];
  const unnamed = `New ${coachesWords(gym?.orgType).one}`;
  return {
    ...previewPage(draft, page, gym, hours),
    team: team.map(tidyCoach).map(({ id, name, role, words }) => ({ id, name: name === '' ? unnamed : name, role, words, waiting: waiting.has(id) })),
  };
}

/** The website as visitors see it now, from the business's saved page as staff read it (Q4): what Your card is made from,
 *  so a card never prints what the website hides. Its photos as the server shows them: the top photo, and a part's while the
 *  part is shown; its logo. */
export function livePage(page, gym) {
  const seen = previewPage(pageDraft(page), page, gym, null);
  const photos = (page?.photos ?? []).filter((photo) => photo.place === 'main' || seen.parts.includes(photo.place));
  return { ...seen, photos, logo: page?.logo ? { id: page.logo.id } : null };
}

// ── THE LOGO (Q2) ─────────────────────────────────────────────────────────────

export function chooseLogo(draft, prepared) {
  return {
    ...draft,
    logo: { id: null, base64: prepared.base64, smallBase64: prepared.smallBase64 ?? null, preview: prepared.preview, width: prepared.width, height: prepared.height },
  };
}

export function removeLogo(draft) {
  return { ...draft, logo: null };
}

/** A new logo chosen over the saved one, dropped: the saved one again, and nothing else in the draft changed. */
export function keepSavedLogo(draft, page) {
  return { ...draft, logo: pageDraft(page).logo };
}

/** What Save does about the logo: `set` a new one, `remove` the page's, or nothing. */
export function logoPlan(draft, page) {
  if (draft.logo !== null && draft.logo.id === null) return 'set';
  if (draft.logo === null && page?.logo) return 'remove';
  return null;
}

export function logoChanged(draft, page) {
  return logoPlan(draft, page) !== null;
}

/** After a refused save: a logo picked or removed here waits for the next Save; one left as it was is the server's now. */
export function keptLogo(draft, serverPage) {
  return draft.logo === null || draft.logo.id === null ? draft.logo : pageDraft(serverPage).logo;
}

// ── MEMBERSHIPS ON THE PAGE (Q1) ──────────────────────────────────────────────

/** Above the memberships. */
export const MEMBERSHIPS_HINT = 'Tick the memberships to show on your website. Turn on Online payment to let visitors pay when they join.';

/** A line visitors could pay for online: neither free nor a trial. */
export const payableOnline = (m) => m.ask !== 'trial' && !m.free;

const ONLINE_ON = 'Visitors choose: pay online when they join, or pay at the front desk.';
const ONLINE_OFF = 'Visitors send their details and pay at the front desk.';

/** What a membership's Online payment says on Your website (Q4; Kd, 2026-12-19): its tag, the line under it, whether this
 *  person gets the switch and whether it is held off, and the button to the place to fix it. The switch is the website's
 *  own, saved with it; Sell in the app is the app's. `on`: the switch in the draft. `sale`: Square's state
 *  (`squareSellState`), null while unknown. `reconnect`: Square must be connected again to take payments.
 *  `maySwitch`: this person may change the website. A saved line says On only when the server says visitors can pay. */
export function onlinePayment(m, { on, sale, canConnect, maySwitch, reconnect = false }) {
  if (m.free) return { switch: false, tag: null, line: 'Free: nothing to pay.', locked: false, button: null };
  if (m.ask === 'trial') return { switch: false, tag: null, line: 'A trial: visitors book it and pay at the front desk.', locked: false, button: null };
  const tagOf = (yes) => (yes ? { words: 'On', tone: 'good' } : { words: 'Off', tone: 'plain' });
  if (!maySwitch) return { switch: false, tag: tagOf(m.online === true), line: m.online ? ONLINE_ON : ONLINE_OFF, locked: false, button: null };
  // Saved on, and visitors still cannot pay: the server's reason, never a guess.
  if (on && m.payOnline && m.online !== true) return notWorking(m.whyNotOnline ?? null, { sale, canConnect, reconnect });
  if (sale !== null && sale !== 'ready') {
    const hint = squareFirst(sale, canConnect);
    // One already on can still be turned off, whatever Square's state.
    if (on) return waitingForSquare(hint);
    return { switch: true, tag: tagOf(false), line: hint.text, locked: true, button: hint.button };
  }
  return { switch: true, tag: tagOf(on), line: on ? ONLINE_ON : ONLINE_OFF, locked: false, button: null };
}

const waitingForSquare = (hint) => ({ switch: true, tag: { words: 'Waiting for Square', tone: 'warn' }, line: "Visitors can't pay online until Square is set up.", locked: false, button: hint.button });

/** A saved line switched on that visitors cannot pay for, by the server's reason (`whyNotOnline`). */
function notWorking(why, { sale, canConnect, reconnect }) {
  const said = (line, button = null) => ({ switch: true, tag: { words: 'Not working', tone: 'warn' }, line, locked: false, button });
  if (why === 'currency') return said("Visitors can't pay for it online: its price isn't in your Square account's currency.");
  if (why === 'plan') return said("Visitors can't pay for it online until this business has a plan.");
  if (sale !== null && sale !== 'ready') return waitingForSquare(squareFirst(sale, canConnect));
  if (reconnect) return canConnect ? said("Visitors can't pay for it online until you reconnect Square.", 'Reconnect Square') : said("Visitors can't pay for it online until the owner reconnects Square.");
  return said("Visitors can't pay for it online right now.", canConnect ? 'Open Payments' : null);
}

/** Square still to set up, for Online payment: what it says, and the button to the place to do it for whoever may. */
function squareFirst(sale, canConnect) {
  if (sale === 'connect') return canConnect ? { text: 'Connect Square to take payments online.', button: 'Connect Square' } : { text: 'The owner can connect Square to take payments online.', button: null };
  if (sale === 'location') return canConnect ? { text: 'Choose your Square location to take payments online.', button: 'Choose location' } : { text: 'The owner can choose your Square location to take payments online.', button: null };
  if (sale === 'country') return { text: "Online payment isn't available in your country yet.", button: null };
  return { text: "Online payment isn't available yet.", button: null };
}

export function togglePayOnline(draft, typeId) {
  const on = draft.payOnline.includes(typeId);
  return { ...draft, payOnline: on ? draft.payOnline.filter((id) => id !== typeId) : [...draft.payOnline, typeId] };
}

export function payOnlineChanged(draft, page) {
  const saved = pageDraft(page).payOnline;
  return draft.payOnline.length !== saved.length || draft.payOnline.some((id) => !saved.includes(id));
}

/** The switches this Save changed, and only those, so a page loaded before another Save never undoes it. */
export function payOnlineChange(draft, page) {
  const saved = pageDraft(page).payOnline;
  return { on: draft.payOnline.filter((id) => !saved.includes(id)), off: saved.filter((id) => !draft.payOnline.includes(id)) };
}

export function toggleMembership(draft, typeId) {
  const on = draft.memberships.includes(typeId);
  return { ...draft, memberships: on ? draft.memberships.filter((id) => id !== typeId) : [...draft.memberships, typeId] };
}

export function membershipsChanged(draft, page) {
  const saved = pageDraft(page).memberships;
  return draft.memberships.length !== saved.length || draft.memberships.some((id) => !saved.includes(id));
}

/** After a refused save, the ticks kept only for lines the price list still has. */
export function liveMemberships(draft, page) {
  const live = new Set((page?.memberships ?? []).map((m) => m.typeId));
  return { ...draft, memberships: draft.memberships.filter((id) => live.has(id)), payOnline: draft.payOnline.filter((id) => live.has(id)) };
}

// ── PHOTOS (20c-iv-b; each in its place, Q3) ──────────────────────────────────

/** The draft's photos in one place, in the page's order. */
export const photosIn = (draft, place) => draft.photos.filter((photo) => photo.place === place);

/** Room left in a place: one at the top, three in a part or a section (Kd, 2026-12-09: "2 3 photo for each section"). */
export const roomIn = (draft, place) => Math.max(0, photosPerSpot(place) - photosIn(draft, place).length);

/** Adds photos the browser has shrunk to a place, up to its own count. `{ draft, left }`: how many did not fit. */
export function addPhotos(draft, prepared, place) {
  const taken = prepared
    .slice(0, roomIn(draft, place))
    .map((photo) => ({ key: photo.key, id: null, place, uploadKey: photo.uploadKey, base64: photo.base64, smallBase64: photo.smallBase64 ?? null, preview: photo.preview }));
  return { draft: { ...draft, photos: [...draft.photos, ...taken] }, left: prepared.length - taken.length };
}

export function removePhoto(draft, key) {
  return { ...draft, photos: draft.photos.filter((photo) => photo.key !== key) };
}

/** A photo moved one place earlier (`by` -1) or later (1) among its own place's photos; at an end it stays. */
export function movePhoto(draft, key, by) {
  const photo = draft.photos.find((p) => p.key === key);
  if (photo === undefined) return draft;
  const same = photosIn(draft, photo.place);
  const other = same[same.indexOf(photo) + by];
  if (other === undefined) return draft;
  const photos = [...draft.photos];
  const a = photos.indexOf(photo);
  const b = photos.indexOf(other);
  [photos[a], photos[b]] = [photos[b], photos[a]];
  return { ...draft, photos };
}

/** A part's photo made the big one at the top: the one there before takes its place in that part, so no part has more
 *  than it shows. */
export function makeTopPhoto(draft, key) {
  const photo = draft.photos.find((p) => p.key === key);
  // A section's photos stay in it (Q10): Save removes a section with its photos before it moves any. The wheel's stay on it: their small
  // copies are a card's.
  if (photo === undefined || photo.place === 'main' || photo.place === 'wheel' || !isPhotoPlace(photo.place)) return draft;
  return {
    ...draft,
    photos: draft.photos.map((p) => (p.key === key ? { ...p, place: 'main' } : p.place === 'main' ? { ...p, place: photo.place } : p)),
  };
}

/** What Save sends for the photos, in this order: the removals first (so a full place can be swapped for others), the
 *  kept ones' new places when any moved (so the new ones fit where they go), then the new ones, then the order, when the
 *  page's own order after the adds (new ones at the end) is not the draft's. */
export function photoPlan(draft, page) {
  const saved = page?.photos ?? [];
  const kept = draft.photos.filter((p) => p.id !== null);
  const keptIds = new Set(kept.map((p) => p.id));
  // A section removed takes its photos with it in the words' save (Q10): they are not removed again one by one.
  const gone = new Set((page?.sections ?? []).map((one) => one.id).filter((id) => sectionOf(draft, id) === null));
  // A coach removed likewise takes their photo with them (Q11).
  for (const c of page?.coaches ?? []) if (coachOf(draft, c.id) === null) gone.add(coachSpot(c.id));
  const remove = saved.filter((p) => !keptIds.has(p.id) && !gone.has(p.place)).map((p) => p.id);
  const add = draft.photos.filter((p) => p.id === null);
  const move = kept.some((p) => saved.find((one) => one.id === p.id)?.place !== p.place);
  const keptOrder = move ? kept.map((p) => p.id) : saved.map((p) => p.id).filter((id) => keptIds.has(id));
  const serverOrder = [...keptOrder, ...add.map((p) => p.key)];
  return { remove, move, kept: arranged({ photos: kept }, {}), add, reorder: serverOrder.join() !== draft.photos.map((p) => p.key).join() };
}

/** After a Save that stopped part way: where a place holds one photo (the top, a coach), a new one picked here still takes the
 *  saved one's place, as it did when it was picked. */
export function newPhotoReplaces(draft) {
  const picked = new Set(draft.photos.filter((p) => p.id === null && photosPerSpot(p.place) === 1).map((p) => p.place));
  return { ...draft, photos: draft.photos.filter((p) => p.id === null || !picked.has(p.place)) };
}

/** After a Save that stopped part way: the new photos the server does not have yet. One
 *  it kept whose reply was lost is known by its upload key, so it is not listed twice. */
export function unsentPhotos(draft, serverPage) {
  const kept = new Set((serverPage?.photos ?? []).map((p) => p.uploadKey));
  return draft.photos.filter((p) => p.id === null && !kept.has(p.uploadKey));
}

/** The draft's photos in order with their places, each new photo's key replaced by the id the server gave it. */
export function arranged(draft, idsByKey) {
  return draft.photos.map((p) => ({ id: p.id ?? idsByKey[p.key], place: p.place }));
}

/** The facilities in the list's own order, so a draft ticked in any order compares equal. */
const inOrder = (facilities) => GYM_FACILITIES.filter((key) => facilities.includes(key));

export function toggleFacility(draft, key) {
  const has = draft.facilities.includes(key);
  return { ...draft, facilities: inOrder(has ? draft.facilities.filter((f) => f !== key) : [...draft.facilities, key]) };
}

/** "Add a facility": the list's own tick when the words are the list's, else one of the
 *  gym's own, never twice. `{ draft, problem }`; `problem` is what to say instead. */
export function addFacility(draft, typed) {
  const read = typedFacility(typed);
  if (read === null) return { draft, problem: null };
  if (read.kind === 'listed') {
    const facilities = draft.facilities.includes(read.facility) ? draft.facilities : inOrder([...draft.facilities, read.facility]);
    return { draft: { ...draft, facilities }, problem: null };
  }
  if (draft.ownFacilities.some((name) => name.toLowerCase() === read.name.toLowerCase())) return { draft, problem: null };
  // Payment details never go on a website (Q6).
  const payment = paymentDetailIn(read.name);
  if (payment !== null) return { draft, problem: sayReply(paymentDetailWords(payment)) };
  if (read.name.length > GYM_PAGE_MAX_OWN_FACILITY_CHARS) {
    return { draft, problem: `Keep it to ${GYM_PAGE_MAX_OWN_FACILITY_CHARS} characters.` };
  }
  if (draft.ownFacilities.length >= GYM_PAGE_MAX_OWN_FACILITIES) {
    return { draft, problem: `You can add up to ${GYM_PAGE_MAX_OWN_FACILITIES} of your own. Untick one to add another.` };
  }
  return { draft: { ...draft, ownFacilities: [...draft.ownFacilities, read.name] }, problem: null };
}

export function removeOwnFacility(draft, name) {
  return { ...draft, ownFacilities: draft.ownFacilities.filter((own) => own !== name) };
}

/** The headline as the server keeps it: one line, its spaces tidied. */
export const tidyHeadline = (typed) => typed.replace(/\s+/g, ' ').trim();

export function pageRequest(draft, page = null) {
  const body = {
    shown: draft.shown,
    headline: tidyHeadline(draft.headline),
    about: draft.about.trim(),
    facilities: inOrder(draft.facilities),
    ownFacilities: [...draft.ownFacilities],
  };
  // Whether visitors could see it when this window read it: the server never switches a website by a Save that did not ask to.
  if (page !== null) body.shownWas = page.shown;
  // The memberships go only when their ticks changed: a line archived elsewhere never refuses a save of "About us".
  if (page !== null && membershipsChanged(draft, page)) body.shownMemberships = [...draft.memberships];
  // Online payment, likewise (Q4): only the switches changed, which the server checks may be.
  if (page !== null && payOnlineChanged(draft, page)) body.payOnline = payOnlineChange(draft, page);
  // The look and colour, likewise only when changed (Q3): the server keeps them when they are left out.
  if (page !== null && lookChanged(draft, page)) {
    body.look = draft.look;
    body.colour = draft.colour;
  }
  // The parts and their order, likewise (Q3).
  if (page !== null && partsChanged(draft, page)) body.parts = [...draft.parts];
  // The ticks and the links, likewise (Q9-a): the links as typed, each read again by the server.
  if (page !== null && reachChanged(draft, page)) body.reach = { ...draft.reach };
  if (page !== null && linksChanged(draft, page)) body.links = Object.fromEntries(GYM_PAGE_LINKS.map((link) => [link, draft.links[link].trim()]));
  // The business's own words, likewise (Q9-b): tidied as the server keeps them, an empty one left out.
  if (page !== null && highlightsChanged(draft, page)) body.highlights = keptHighlights(draft);
  if (page !== null && questionsChanged(draft, page)) body.questions = keptQuestions(draft);
  if (page !== null && offerChanged(draft, page)) body.offer = keptOffer(draft);
  // The sections, likewise (Q10): every one kept, and by id those removed here, which go with their photos, and those added
  // here. So a Save from this window never removes a section added in another one since this page was loaded, nor puts back
  // one removed in another.
  if (page !== null && sectionsChanged(draft, page)) {
    body.sections = keptSections(draft);
    const kept = new Set(body.sections.map((one) => one.id));
    const loaded = (page.sections ?? []).map((one) => one.id);
    const removed = loaded.filter((id) => !kept.has(id));
    const added = body.sections.map((one) => one.id).filter((id) => !loaded.includes(id));
    if (removed.length > 0) body.sectionsRemoved = removed;
    if (added.length > 0) body.sectionsAdded = added;
  }
  // The coaches, likewise (Q11): every one kept, and by id those removed here, with their photos, and those added here.
  if (page !== null && coachesChanged(draft, page)) {
    body.coaches = keptCoaches(draft);
    const kept = new Set(body.coaches.map((c) => c.id));
    const loaded = (page.coaches ?? []).map((c) => c.id);
    const removed = loaded.filter((id) => !kept.has(id));
    const added = body.coaches.map((c) => c.id).filter((id) => !loaded.includes(id));
    if (removed.length > 0) body.coachesRemoved = removed;
    if (added.length > 0) body.coachesAdded = added;
  }
  return body;
}

/** Whether the page's words, ticks, look, parts or switch changed (what `setGymPage` saves). */
export function fieldsChanged(draft, page) {
  return (
    membershipsChanged(draft, page) ||
    payOnlineChanged(draft, page) ||
    lookChanged(draft, page) ||
    partsChanged(draft, page) ||
    reachChanged(draft, page) ||
    linksChanged(draft, page) ||
    highlightsChanged(draft, page) ||
    questionsChanged(draft, page) ||
    offerChanged(draft, page) ||
    sectionsChanged(draft, page) ||
    coachesChanged(draft, page) ||
    JSON.stringify(pageRequest(draft)) !== JSON.stringify(pageRequest(pageDraft(page)))
  );
}

export function photosChanged(draft, page) {
  const at = (p) => `${p.key ?? p.id}:${p.place}`;
  return draft.photos.map(at).join() !== (page?.photos ?? []).map(at).join();
}

export function pageChanged(draft, page) {
  return fieldsChanged(draft, page) || photosChanged(draft, page) || logoChanged(draft, page) || contactChanged(draft, page);
}
