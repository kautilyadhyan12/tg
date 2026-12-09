// The page's parts on Your page (Q3): moved, hidden and added back in the draft, and sent with Save only when they changed.
import { describe, expect, it } from 'vitest';
import { GYM_PAGE_PARTS } from '@app/shared';
import { pageParts } from '../gymPageLooks';
import { hiddenParts, hidePart, movePart, pageDraft, pageRequest, setupDraft, showPart } from './gymPageView';

const PAGE = { shown: false, about: '', facilities: [], ownFacilities: [], photos: [], slug: 'canal-street-gym', mayChange: true, setUp: true };
const draftOf = (parts) => ({ ...pageDraft({ ...PAGE, parts }), parts });

describe('the parts, as the page reads them', () => {
  it.each([
    ['a page saved before parts existed: every part, in the first order', undefined, [...GYM_PAGE_PARTS]],
    ['the order the business gave', ['hours', 'about'], ['hours', 'about']],
    ['nothing shown', [], []],
    ['a part the app does not know is left out', ['about', 'kids', 'photos'], ['about', 'photos']],
    ['a part twice is drawn once', ['about', 'about', 'hours'], ['about', 'hours']],
    ['not a list', 'about', [...GYM_PAGE_PARTS]],
  ])('%s', (_name, parts, drawn) => {
    expect(pageParts({ parts })).toEqual(drawn);
  });
});

describe('moving, hiding and adding back', () => {
  const ALL = ['about', 'memberships', 'facilities', 'photos', 'hours'];

  it('moves a part one place, and never past either end', () => {
    expect(movePart(draftOf(ALL), 'facilities', -1).parts).toEqual(['about', 'facilities', 'memberships', 'photos', 'hours']);
    expect(movePart(draftOf(ALL), 'facilities', 1).parts).toEqual(['about', 'memberships', 'photos', 'facilities', 'hours']);
    expect(movePart(draftOf(ALL), 'about', -1).parts).toEqual(ALL);
    expect(movePart(draftOf(ALL), 'hours', 1).parts).toEqual(ALL);
    // A hidden part has no place to move from.
    expect(movePart(draftOf(['about']), 'hours', -1).parts).toEqual(['about']);
  });

  it('hides a part, and lists what is hidden in the first order', () => {
    const hid = hidePart(hidePart(draftOf(ALL), 'photos'), 'about');
    expect(hid.parts).toEqual(['memberships', 'facilities', 'hours']);
    expect(hiddenParts(hid)).toEqual(['about', 'photos']);
  });

  it.each([
    ['at the end', ['about', 'photos'], 'facilities', ['about', 'photos', 'facilities']],
    ['above Opening hours when they end the page, where Add section stands', ['about', 'hours'], 'photos', ['about', 'photos', 'hours']],
    ['Opening hours themselves, at the end', ['about', 'photos'], 'hours', ['about', 'photos', 'hours']],
    ['into a page with nothing shown', [], 'about', ['about']],
    ['a part already shown: nothing changes', ['about', 'hours'], 'about', ['about', 'hours']],
    ['a part the app does not know: nothing changes', ['about'], 'kids', ['about']],
  ])('adds back %s', (_name, parts, part, after) => {
    expect(showPart(draftOf(parts), part).parts).toEqual(after);
  });
});

describe('what Save sends', () => {
  it('the parts only when they changed, and then all of them in order', () => {
    const page = { ...PAGE, parts: ['about', 'memberships', 'facilities', 'photos', 'hours'] };
    expect(pageRequest(pageDraft(page), page)).not.toHaveProperty('parts');
    const moved = movePart(pageDraft(page), 'photos', -1);
    expect(pageRequest(moved, page).parts).toEqual(['about', 'memberships', 'photos', 'facilities', 'hours']);
    // Moved and moved back: nothing to send.
    expect(pageRequest(movePart(moved, 'photos', 1), page)).not.toHaveProperty('parts');
    expect(pageRequest(hidePart(pageDraft(page), 'hours'), page).parts).toEqual(['about', 'memberships', 'facilities', 'photos']);
    expect(pageRequest({ ...pageDraft(page), parts: [] }, page).parts).toEqual([]);
  });

  it('the first steps start the page on, with every membership ticked when none is', () => {
    const lines = [{ typeId: 'a', shown: false }, { typeId: 'b', shown: false }];
    expect(setupDraft({ ...PAGE, setUp: false, memberships: lines })).toMatchObject({ shown: true, memberships: ['a', 'b'] });
    // Some already ticked: those are kept as they are.
    expect(setupDraft({ ...PAGE, setUp: false, memberships: [{ typeId: 'a', shown: false }, { typeId: 'b', shown: true }] }).memberships).toEqual(['b']);
  });
});
