// The business's own words (Q9-b): Why choose us, the special offer and the questions and answers, in the draft, in what
// Save sends and in what Your website draws. THE WORST THING: an offer still on the website after its last day, so someone
// comes in for a price the business no longer gives. So the first tests: the preview draws the offer through its last day in
// the business's own time zone and never after, and an ended offer is said to be ended.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GYM_PAGE_MAX_HIGHLIGHTS, GYM_PAGE_MAX_QUESTIONS, OWN_WORDS } from '@app/shared';
import {
  addHighlight,
  addQuestion,
  draftProblems,
  editHighlight,
  editOffer,
  editQuestion,
  hasHighlight,
  hasQuestion,
  moveItem,
  offerEnded,
  ownWordsProblems,
  pageChanged,
  pageDraft,
  pageRequest,
  previewPage,
  problemPart,
  removeHighlight,
  removeOffer,
  removeQuestion,
  startOffer,
} from './gymPageView';

const NONE = { address: false, phone: false, whatsapp: false, email: false };
const PAGE = { shown: true, headline: '', about: '', facilities: [], ownFacilities: [], photos: [], reach: NONE, highlights: [], offer: null, questions: [] };
const LA = { name: 'Venice Strength', city: 'Los Angeles', orgType: 'gym', timezone: 'America/Los_Angeles' };
const INDIA = { name: 'Indiranagar Fitness', city: 'Bengaluru', orgType: 'gym', timezone: 'Asia/Kolkata' };
const OFFER = { title: 'No joining fee in January', line: 'Join before the end of the month.', ends: '2027-01-31' };
const draft = (over = {}, page = PAGE) => ({ ...pageDraft(page), ...over });

afterEach(() => {
  vi.useRealTimers();
});

describe('the worst thing: the offer comes off by itself after its last day, in the business’s own time zone', () => {
  it.each([
    // 31 Jan in Bengaluru ends at 18:30 UTC.
    ['Bengaluru, the last minute of its last day', INDIA, '2027-01-31T18:29:00Z', true],
    ['Bengaluru, the first minute after', INDIA, '2027-01-31T18:30:00Z', false],
    // 31 Jan in Los Angeles ends at 08:00 UTC the next day.
    ['Los Angeles, when it is already 1 Feb in Bengaluru', LA, '2027-01-31T18:30:00Z', true],
    ['Los Angeles, the last minute of its last day', LA, '2027-02-01T07:59:00Z', true],
    ['Los Angeles, the first minute after', LA, '2027-02-01T08:00:00Z', false],
  ])('%s', (_name, gym, now, shown) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
    const page = { ...PAGE, offer: OFFER };
    const drawn = previewPage(pageDraft(page), page, gym, null);
    expect(drawn.offer).toEqual(shown ? OFFER : null);
    expect(drawn.offerUnseen).toEqual(shown ? null : { ended: true, ends: '2027-01-31' });
  });

  it('an offer with no title yet is not drawn, and Your website says it shows once it has one', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    const d = startOffer(draft(), '2027-01-10');
    const drawn = previewPage(d, PAGE, INDIA, null);
    expect(drawn.offer).toBeNull();
    expect(drawn.offerUnseen).toEqual({ ended: false, ends: '2027-01-17' });
    expect(previewPage(draft(), PAGE, INDIA, null).offerUnseen).toBeNull();
  });

  it('an ended offer kept as it was saved stops nothing else being saved; changed, it must have a new last day', () => {
    const page = { ...PAGE, offer: OFFER };
    const today = '2027-02-03';
    expect(offerEnded(OFFER, today)).toBe(true);
    expect(offerEnded(OFFER, '2027-01-31')).toBe(false);
    expect(offerEnded(null, today)).toBe(false);
    // Kept as it was: nothing to fix, and Save does not send it.
    const kept = draft({ about: 'Open every day.' }, page);
    expect(ownWordsProblems(kept, page, today)).toEqual({});
    expect(pageRequest(kept, page)).not.toHaveProperty('offer');
    // Its title changed: the last day must be today or later.
    const changed = editOffer(kept, 'title', 'No joining fee in February');
    expect(ownWordsProblems(changed, page, today)).toEqual({ 'offer-ends': OWN_WORDS.offer_past });
    const moved = editOffer(changed, 'ends', '2027-02-28');
    expect(ownWordsProblems(moved, page, today)).toEqual({});
    expect(pageRequest(moved, page).offer).toEqual({ ...OFFER, title: 'No joining fee in February', ends: '2027-02-28' });
  });
});

describe('the special offer', () => {
  const today = '2027-01-10';

  it('starts with empty words and its last day a week on; removed, Save sends none', () => {
    const page = { ...PAGE, offer: OFFER };
    expect(startOffer(draft(), today).offer).toEqual({ title: '', line: '', ends: '2027-01-17' });
    expect(startOffer(draft(), '2027-12-28').offer.ends).toBe('2028-01-04');
    const gone = removeOffer(draft({}, page));
    expect(gone.offer).toBeNull();
    expect(pageRequest(gone, page).offer).toBeNull();
    expect(editOffer(draft(), 'title', 'x').offer).toBeNull();
  });

  it.each([
    ['no title', { title: '  ', line: 'Join this month.', ends: '2027-01-31' }, { offer: OWN_WORDS.offer_needs_title }],
    ['a blank to fill in', { title: 'Join for [price]', line: '', ends: '2027-01-31' }, { offer: OWN_WORDS.blank }],
    ['a blank in its line', { title: 'Join this month', line: 'Only [price] a month', ends: '2027-01-31' }, { offer: OWN_WORDS.blank }],
    ['yesterday', { ...OFFER, ends: '2027-01-09' }, { 'offer-ends': OWN_WORDS.offer_past }],
    ['today', { ...OFFER, ends: today }, {}],
    ['a year from today', { ...OFFER, ends: '2028-01-10' }, {}],
    ['a year and a day', { ...OFFER, ends: '2028-01-11' }, { 'offer-ends': OWN_WORDS.offer_far }],
  ])('%s', (_name, offer, problems) => {
    expect(ownWordsProblems(draft({ offer }), PAGE, today)).toEqual(problems);
  });
});

describe('Why choose us', () => {
  const IDEA = { title: 'Strength equipment', line: 'Free weights, racks and resistance machines' };

  it('an idea is added only when pressed, once, and never past four', () => {
    let d = draft();
    expect(hasHighlight(d, IDEA)).toBe(false);
    d = addHighlight(d, IDEA);
    expect(d.highlights).toEqual([IDEA]);
    expect(hasHighlight(d, IDEA)).toBe(true);
    for (let i = 0; i < 6; i += 1) d = addHighlight(d);
    expect(d.highlights).toHaveLength(GYM_PAGE_MAX_HIGHLIGHTS);
  });

  it('edits, moves and removes one highlight, the others as they were', () => {
    const d = draft({ highlights: [IDEA, { title: 'Parking', line: '' }, { title: 'Sauna', line: '' }] });
    expect(editHighlight(d, 1, 'line', 'Free, behind the building').highlights[1]).toEqual({ title: 'Parking', line: 'Free, behind the building' });
    expect(moveItem(d, 'highlights', 2, -1).highlights.map((h) => h.title)).toEqual(['Strength equipment', 'Sauna', 'Parking']);
    expect(moveItem(d, 'highlights', 0, -1)).toBe(d);
    expect(moveItem(d, 'highlights', 2, 1)).toBe(d);
    expect(removeHighlight(d, 0).highlights.map((h) => h.title)).toEqual(['Parking', 'Sauna']);
  });

  it.each([
    ['an idea with its blank still in', { title: 'Extended access', line: 'Open [days and opening hours]' }, OWN_WORDS.blank],
    ['a line with no title', { title: ' ', line: 'Free weights' }, OWN_WORDS.needs_title],
    ['empty boxes: dropped, nothing to fix', { title: '', line: ' ' }, undefined],
    ['the blank filled in', { title: 'Extended access', line: 'Open 5am to 11pm, every day' }, undefined],
  ])('%s', (_name, highlight, problem) => {
    expect(ownWordsProblems(draft({ highlights: [IDEA, highlight] }), PAGE, '2027-01-10')['highlight-1']).toBe(problem);
  });

  it('Save sends them tidied, empty ones left out, and only when they changed', () => {
    const d = draft({ highlights: [{ title: '  Sauna  ', line: 'Open  all day ' }, { title: '', line: '' }] });
    expect(pageRequest(d, PAGE).highlights).toEqual([{ title: 'Sauna', line: 'Open all day' }]);
    expect(pageChanged(draft({ highlights: [{ title: '', line: '' }] }), PAGE)).toBe(false);
    expect(pageRequest(draft(), PAGE)).not.toHaveProperty('highlights');
  });
});

describe('FAQ: the questions and answers', () => {
  const IDEA = { question: 'Can I visit the gym before joining?', answer: 'Yes. We offer [gym tours]. Arrange your visit by [how to book].' };

  it('an idea is added only when pressed, once, and never past eight', () => {
    let d = addQuestion(draft(), IDEA);
    expect(hasQuestion(d, IDEA)).toBe(true);
    for (let i = 0; i < 10; i += 1) d = addQuestion(d);
    expect(d.questions).toHaveLength(GYM_PAGE_MAX_QUESTIONS);
    expect(removeQuestion(d, 0).questions).toHaveLength(GYM_PAGE_MAX_QUESTIONS - 1);
  });

  it.each([
    ['an idea with its blanks still in', IDEA, OWN_WORDS.blank],
    ['no answer', { question: 'Do you have parking?', answer: '  ' }, OWN_WORDS.needs_answer],
    ['an answer with no question', { question: '', answer: 'Yes, free.' }, OWN_WORDS.needs_question],
    ['filled in', { question: 'Can I visit before joining?', answer: 'Yes. Ask at the front desk for a free tour.' }, undefined],
  ])('%s', (_name, question, problem) => {
    expect(ownWordsProblems(draft({ questions: [question] }), PAGE, '2027-01-10')['question-0']).toBe(problem);
  });

  it('an answer keeps its lines; Save sends the questions only when they changed', () => {
    const d = editQuestion(draft({ questions: [{ question: 'Hours?', answer: '' }] }), 0, 'answer', 'Weekdays 6am to 10pm.\n\n\n\nWeekends 8am to 6pm.');
    expect(pageRequest(d, PAGE).questions).toEqual([{ question: 'Hours?', answer: 'Weekdays 6am to 10pm.\n\nWeekends 8am to 6pm.' }]);
    expect(pageRequest(draft(), PAGE)).not.toHaveProperty('questions');
  });
});

describe('where each problem is said, and the bar’s button that opens it', () => {
  it.each([
    ['highlight-0', 'highlights'],
    ['highlight-3', 'highlights'],
    ['question-7', 'faq'],
    ['offer', 'offer'],
    ['offer-ends', 'offer'],
    ['website', 'contact'],
    ['instagram', 'contact'],
    ['phone', 'contact'],
  ])('%s is in %s', (key, part) => {
    expect(problemPart(key)).toBe(part);
  });

  it('every problem is listed together: a link, a highlight, a question and the offer', () => {
    const d = draft({
      links: { ...pageDraft(PAGE).links, website: 'not a website' },
      highlights: [{ title: '', line: 'Free weights' }],
      questions: [{ question: 'Parking?', answer: '' }],
      offer: { title: '', line: '', ends: '2027-01-31' },
    });
    expect(Object.keys(draftProblems(d, PAGE, '2027-01-10')).sort()).toEqual(['highlight-0', 'offer', 'question-0', 'website']);
  });
});

describe('payment details in the website’s words (Q6; Kd, 2026-12-12)', () => {
  it('each box with one says what was found under it; a box’s own problem is said first; the bar opens its part', async () => {
    const { draftProblems, pageDraft, paymentProblems, problemPart } = await import('./gymPageView');
    const page = { shown: false, headline: '', about: '', facilities: [], ownFacilities: [], photos: [], slug: 's', mayChange: true };
    const draft = {
      ...pageDraft(page),
      headline: 'IFSC SBIN0000691',
      about: 'Pay to ironfit@okaxis',
      highlights: [{ title: 'Pay [here]', line: '4100 2800 0000 1007' }],
      questions: [{ question: 'How do I pay?', answer: 'rzp.io/l/ironfit' }],
    };
    const found = paymentProblems(draft);
    expect(Object.keys(found).sort()).toEqual(['about', 'headline', 'highlight-0', 'question-0']);
    expect(found.about).toBe('“ironfit@okaxis” looks like a UPI ID. Payment details can\'t go on your website. Members pay at your front desk or through KWAZO.');
    const all = draftProblems(draft, page, '2026-12-12');
    expect(all['highlight-0']).toBe(OWN_WORDS.blank);
    expect(all['question-0']).toContain('looks like a payment link.');
    expect(problemPart('headline')).toBe('top');
    expect(problemPart('about')).toBe('about');
    expect(problemPart('own-facilities')).toBe('facilities');
    expect(paymentProblems({ ...pageDraft(page), about: 'We accept UPI, cards and cash. Call 98765 43210.' })).toEqual({});
  });

  it('a facility of its own holding a payment detail is not added, and says why', async () => {
    const { addFacility, pageDraft } = await import('./gymPageView');
    const draft = pageDraft({ shown: false, about: '', facilities: [], ownFacilities: [], photos: [] });
    const added = addFacility(draft, 'Pay 9876543210@ybl');
    expect(added.draft).toBe(draft);
    expect(added.problem).toContain('looks like a UPI ID.');
    expect(addFacility(draft, 'Boxing ring').draft.ownFacilities).toEqual(['Boxing ring']);
  });
});
