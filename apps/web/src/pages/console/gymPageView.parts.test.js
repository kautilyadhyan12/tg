// The website's parts (Q3): moved, hidden and shown again in the draft, and sent with Save only when they changed; and the
// draft the questions start from.
import { describe, expect, it } from 'vitest';
import { GYM_PAGE_PARTS } from '@app/shared';
import { pageParts } from '../gymPageLooks';
import { askDraft, hiddenParts, hidePart, movePart, pageDraft, pageRequest, showPart } from './gymPageView';

const PAGE = { shown: false, headline: '', about: '', facilities: [], ownFacilities: [], photos: [], slug: 'canal-street-gym', mayChange: true, setUp: true };
const draftOf = (parts) => ({ ...pageDraft({ ...PAGE, parts }), parts });
const GYM = { name: 'Canal Street Gym', city: 'Leeds', orgType: 'gym' };

describe('the parts, as the website reads them', () => {
  it.each([
    ['a website saved before parts existed: every part, in the first order', undefined, [...GYM_PAGE_PARTS]],
    ['the order the business gave', ['hours', 'about'], ['hours', 'about']],
    ['nothing shown', [], []],
    ['a part the app does not know is left out, the old Photos part included (photos now sit in each part)', ['about', 'kids', 'photos'], ['about']],
    ['a part twice is drawn once', ['about', 'about', 'hours'], ['about', 'hours']],
    ['not a list', 'about', [...GYM_PAGE_PARTS]],
  ])('%s', (_name, parts, drawn) => {
    expect(pageParts({ parts })).toEqual(drawn);
  });

  it('the parts are About us, Why choose us, Memberships, Facilities, Questions and answers and Opening hours', () => {
    expect(GYM_PAGE_PARTS).toEqual(['about', 'highlights', 'memberships', 'facilities', 'faq', 'hours']);
  });
});

describe('moving, hiding and showing again', () => {
  const ALL = ['about', 'memberships', 'facilities', 'hours'];

  it('moves a part one place, and never past either end', () => {
    expect(movePart(draftOf(ALL), 'facilities', -1).parts).toEqual(['about', 'facilities', 'memberships', 'hours']);
    expect(movePart(draftOf(ALL), 'facilities', 1).parts).toEqual(['about', 'memberships', 'hours', 'facilities']);
    expect(movePart(draftOf(ALL), 'about', -1).parts).toEqual(ALL);
    expect(movePart(draftOf(ALL), 'hours', 1).parts).toEqual(ALL);
    // A hidden part has no place to move from.
    expect(movePart(draftOf(['about']), 'hours', -1).parts).toEqual(['about']);
  });

  it('hides a part, and lists what is hidden in the first order', () => {
    const hid = hidePart(hidePart(draftOf([...GYM_PAGE_PARTS]), 'facilities'), 'about');
    expect(hid.parts).toEqual(['highlights', 'memberships', 'faq', 'hours']);
    expect(hiddenParts(hid)).toEqual(['about', 'facilities']);
    // A website of the four first parts lists the two new ones as hidden, to show when the business wants them.
    expect(hiddenParts(draftOf(ALL))).toEqual(['highlights', 'faq']);
  });

  it.each([
    ['at the end', ['about', 'memberships'], 'facilities', ['about', 'memberships', 'facilities']],
    ['above Opening hours when they end the website', ['about', 'hours'], 'facilities', ['about', 'facilities', 'hours']],
    ['Opening hours themselves, at the end', ['about', 'facilities'], 'hours', ['about', 'facilities', 'hours']],
    ['into a website with nothing shown', [], 'about', ['about']],
    ['a part already shown: nothing changes', ['about', 'hours'], 'about', ['about', 'hours']],
    ['a part the app does not know: nothing changes', ['about'], 'photos', ['about']],
  ])('shows again %s', (_name, parts, part, after) => {
    expect(showPart(draftOf(parts), part).parts).toEqual(after);
  });
});

describe('what Save sends', () => {
  it('the parts only when they changed, and then all of them in order', () => {
    const page = { ...PAGE, parts: ['about', 'memberships', 'facilities', 'hours'] };
    expect(pageRequest(pageDraft(page), page)).not.toHaveProperty('parts');
    const moved = movePart(pageDraft(page), 'facilities', -1);
    expect(pageRequest(moved, page).parts).toEqual(['about', 'facilities', 'memberships', 'hours']);
    // Moved and moved back: nothing to send.
    expect(pageRequest(movePart(moved, 'facilities', 1), page)).not.toHaveProperty('parts');
    expect(pageRequest(hidePart(pageDraft(page), 'hours'), page).parts).toEqual(['about', 'memberships', 'facilities']);
    expect(pageRequest({ ...pageDraft(page), parts: [] }, page).parts).toEqual([]);
  });

  it('the headline always, tidied to one line', () => {
    expect(pageRequest({ ...pageDraft(PAGE), headline: '  Strength \n  in   Leeds ' }, PAGE).headline).toBe('Strength in Leeds');
    expect(pageRequest(pageDraft(PAGE), PAGE).headline).toBe('');
  });
});

describe('what a question fills in when it opens (round one, H2: only its own field, only while it is open)', () => {
  const fresh = { ...PAGE, setUp: false };
  const at = (key, page = fresh, gym = GYM) => askDraft(key, pageDraft(page), page, gym);

  it('the draft before any question is the website as saved: nothing filled in, nothing ticked, not published', () => {
    const lines = [
      { typeId: 'a', shown: false },
      { typeId: 'b', shown: false },
    ];
    expect(pageDraft({ ...fresh, memberships: lines })).toMatchObject({ headline: '', about: '', memberships: [], shown: false });
  });

  it('every membership ticked when none is, at its own question only; the ticked ones kept when some are', () => {
    const lines = [
      { typeId: 'a', shown: false },
      { typeId: 'b', shown: false },
    ];
    expect(at('memberships', { ...fresh, memberships: lines }).memberships).toEqual(['a', 'b']);
    expect(at('about', { ...fresh, memberships: lines }).memberships).toEqual([]);
    expect(at('memberships', { ...fresh, memberships: [{ typeId: 'a', shown: false }, { typeId: 'b', shown: true }] }).memberships).toEqual(['b']);
  });

  it("the business's first headline and About us, each at its own question, when it has none; its own words when it has", () => {
    expect(at('headline')).toMatchObject({ headline: 'A fully equipped gym in Leeds', about: '' });
    expect(at('about').about).toMatch(/^We provide a well-equipped training environment in Leeds,/);
    expect(at('about').headline).toBe('');
    const own = { ...fresh, headline: 'Open all night', about: 'Our own words.' };
    expect(at('headline', own)).toMatchObject({ headline: 'Open all night', about: 'Our own words.' });
    expect(at('about', own)).toMatchObject({ headline: 'Open all night', about: 'Our own words.' });
    // A town not given: the line without it.
    expect(at('headline', fresh, { ...GYM, city: null }).headline).toBe('A fully equipped gym');
  });

  it('the questions with nothing to offer leave the draft as it is, the same one', () => {
    const draft = pageDraft(fresh);
    for (const key of ['logo', 'main', 'facilities', 'look']) expect(askDraft(key, draft, fresh, GYM)).toBe(draft);
  });
});
