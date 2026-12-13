// The website's parts (Q3): moved, hidden and shown again in the draft, and sent with Save only when they changed; and the
// draft the questions start from.
import { describe, expect, it } from 'vitest';
import { GYM_PAGE_PARTS } from '@app/shared';
import { pageParts } from '../gymPageLooks';
import {
  addSection,
  askDraft,
  draftProblems,
  editSection,
  hasSection,
  hiddenParts,
  hidePart,
  makeTopPhoto,
  movePart,
  pageDraft,
  pageRequest,
  photoPlan,
  previewPage,
  rebaseSections,
  removeSection,
  sectionProblems,
  showPart,
} from './gymPageView';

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

  it('the parts are About us, Why choose us, Memberships, Classes, Facilities, the coaches, FAQ and Opening hours', () => {
    expect(GYM_PAGE_PARTS).toEqual(['about', 'highlights', 'memberships', 'classes', 'facilities', 'coaches', 'faq', 'hours']);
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
    expect(hid.parts).toEqual(['highlights', 'memberships', 'classes', 'coaches', 'faq', 'hours']);
    expect(hiddenParts(hid)).toEqual(['about', 'facilities']);
    // A website of the four first parts lists the newer ones as hidden, to show when the business wants them.
    expect(hiddenParts(draftOf(ALL))).toEqual(['highlights', 'classes', 'coaches', 'faq']);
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

describe('sections of the business’s own (Q10)', () => {
  const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const LADIES = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const NEW = '33333333-cccc-4ccc-8ccc-cccccccccccc';
  const P1 = '44444444-dddd-4ddd-8ddd-dddddddddddd';
  const P2 = '55555555-eeee-4eee-8eee-eeeeeeeeeeee';
  const P3 = '66666666-ffff-4fff-8fff-ffffffffffff';
  const SAVED = {
    ...PAGE,
    sections: [
      { id: KIDS, title: 'Kids classes', words: 'Saturdays.' },
      { id: LADIES, title: 'Ladies hours', words: '' },
    ],
    parts: ['about', KIDS, 'hours'],
    photos: [
      { id: P1, width: 800, height: 600, place: KIDS, uploadKey: P1 },
      { id: P2, width: 800, height: 600, place: 'about', uploadKey: P2 },
      { id: P3, width: 800, height: 600, place: 'main', uploadKey: P3 },
    ],
  };
  const saved = () => pageDraft(SAVED);

  it('the worst thing: a section removed leaves the parts, its own photos and what Save sends, and nothing else of the website', () => {
    const draft = removeSection(saved(), KIDS);
    expect(draft.sections.map((one) => one.id)).toEqual([LADIES]);
    expect(draft.parts).toEqual(['about', 'hours']);
    expect(draft.photos.map((p) => p.id)).toEqual([P2, P3]);
    // Every section kept is sent, and the one removed named, so the server removes it, with its photos, and nothing else.
    expect(pageRequest(draft, SAVED)).toMatchObject({ sections: [{ id: LADIES, title: 'Ladies hours', words: '' }], sectionsRemoved: [KIDS], parts: ['about', 'hours'] });
    // Its photo is not removed again one by one; a photo the business removed itself still is.
    expect(photoPlan(draft, SAVED).remove).toEqual([]);
    const both = { ...draft, photos: draft.photos.filter((p) => p.id !== P2) };
    expect(photoPlan(both, SAVED).remove).toEqual([P2]);
    // A hidden one removed: the parts did not name it, and stay as they were.
    const hidden = removeSection(saved(), LADIES);
    expect(pageRequest(hidden, SAVED)).toMatchObject({ sections: [{ id: KIDS, title: 'Kids classes', words: 'Saturdays.' }], sectionsRemoved: [LADIES] });
    expect(pageRequest(hidden, SAVED)).not.toHaveProperty('parts');
    // The preview has neither.
    const shown = previewPage(draft, SAVED, GYM, null);
    expect(shown.sections.map((one) => one.id)).toEqual([LADIES]);
    expect(shown.parts).not.toContain(KIDS);
  });

  it.each([
    ['at the end', ['about', 'memberships'], ['about', 'memberships', NEW]],
    ['above Opening hours when they end the website', ['about', 'hours'], ['about', NEW, 'hours']],
    ['into a website with nothing shown', [], [NEW]],
  ])('adds one %s, with the title of an idea or none', (_name, parts, after) => {
    const added = addSection({ ...saved(), parts }, 'Personal training', () => NEW);
    expect(added.id).toBe(NEW);
    expect(added.draft.parts).toEqual(after);
    expect(added.draft.sections.at(-1)).toEqual({ id: NEW, title: 'Personal training', words: '' });
    expect(addSection(saved(), undefined, () => NEW).draft.sections.at(-1).title).toBe('');
  });

  it('a seventh is not added; the id is the browser’s own', () => {
    let draft = { ...saved(), sections: [] };
    for (let i = 0; i < 6; i++) draft = addSection(draft, `Section ${i + 1}`).draft;
    expect(draft.sections).toHaveLength(6);
    for (const one of draft.sections) expect(one.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(draft.sections.map((one) => one.id)).size).toBe(6);
    const seventh = addSection(draft, 'Seventh', () => NEW);
    expect(seventh.id).toBeNull();
    expect(seventh.draft).toBe(draft);
  });

  it.each([
    ['no title', '', true],
    ['spaces only', '   ', true],
    ['a line break only', '\n', true],
    ['a title', 'Kids classes', false],
    ['one letter', 'K', false],
  ])('%s: Save waits for one, the box named', (_name, title, waits) => {
    const draft = editSection(saved(), LADIES, 'title', title);
    expect(sectionProblems(draft)).toEqual(waits ? { [`section-${LADIES}`]: 'Give this section a title, or remove it.' } : {});
    expect(Object.keys(draftProblems(draft, SAVED, '2026-12-11')).includes(`section-${LADIES}`)).toBe(waits);
  });

  it('hidden ones are listed with the hidden parts; shown again from there, one goes where Add section stands', () => {
    expect(hiddenParts(saved())).toEqual(['highlights', 'memberships', 'classes', 'facilities', 'coaches', 'faq', LADIES]);
    expect(showPart(saved(), LADIES).parts).toEqual(['about', KIDS, LADIES, 'hours']);
    // Not one of the business's sections: nothing changes.
    expect(showPart(saved(), NEW).parts).toEqual(['about', KIDS, 'hours']);
  });

  it('Save sends the sections only when they changed, each tidied as the server keeps it', () => {
    expect(pageRequest(saved(), SAVED)).not.toHaveProperty('sections');
    const typed = editSection(editSection(saved(), KIDS, 'title', '  Kids \n classes '), KIDS, 'words', 'Saturdays.');
    expect(pageRequest(typed, SAVED)).not.toHaveProperty('sections');
    const changed = editSection(saved(), KIDS, 'words', 'Saturdays.\n\n\n\nAges 6 to 12.  ');
    expect(pageRequest(changed, SAVED).sections[0]).toEqual({ id: KIDS, title: 'Kids classes', words: 'Saturdays.\n\nAges 6 to 12.' });
    // Nothing removed here: none is named removed, so a section another window added since is never taken (round one, H).
    expect(pageRequest(changed, SAVED)).not.toHaveProperty('sectionsRemoved');
    const added = addSection(saved(), 'Boxing', () => NEW).draft;
    expect(pageRequest(added, SAVED)).not.toHaveProperty('sectionsRemoved');
    // One added here is named added, so a section removed in another window is never put back (re-check, H).
    expect(pageRequest(added, SAVED).sectionsAdded).toEqual([NEW]);
    expect(pageRequest(changed, SAVED)).not.toHaveProperty('sectionsAdded');
    // Only against the page as loaded: one added here and removed again is named neither way.
    const undone = pageRequest(removeSection(removeSection(added, NEW), KIDS), SAVED);
    expect(undone.sectionsRemoved).toEqual([KIDS]);
    expect(undone).not.toHaveProperty('sectionsAdded');
    // Once saved, the page as loaded has it: the next Save does not name it added again.
    const after = { ...SAVED, sections: [...SAVED.sections, { id: NEW, title: 'Boxing', words: '' }] };
    expect(pageRequest(editSection(added, NEW, 'words', 'Pads.'), after)).not.toHaveProperty('sectionsAdded');
  });

  // Second re-check, H: after a refused Save the builder reads the page again; pressing Save again must do only what this
  // window did, never remove a section another window added nor put back one it removed.
  describe('a Save refused, then pressed again: this window\u2019s sections merged with the page as it now is', () => {
    const BOXING = { id: NEW, title: 'Boxing', words: 'Pads.' };
    const BOXING_PHOTO = { id: '77777777-aaaa-4aaa-8aaa-777777777777', width: 800, height: 600, place: NEW, uploadKey: 'b' };
    const merged = (draft, fresh) => {
      const kept = rebaseSections({ ...draft, photos: pageDraft(fresh).photos }, SAVED, fresh);
      return { kept, sent: pageRequest(kept, fresh) };
    };

    it('added in another window: it comes in, shown where that window put it, with its photo; the next Save keeps it', () => {
      const fresh = { ...SAVED, sections: [...SAVED.sections, BOXING], parts: ['about', KIDS, NEW, 'hours'], photos: [...SAVED.photos, BOXING_PHOTO] };
      const typed = editSection(saved(), KIDS, 'words', 'Saturday mornings.');
      const { kept, sent } = merged(typed, fresh);
      expect(kept.sections.map((one) => [one.id, one.words])).toEqual([
        [KIDS, 'Saturday mornings.'],
        [LADIES, ''],
        [NEW, 'Pads.'],
      ]);
      expect(kept.parts).toEqual(['about', KIDS, NEW, 'hours']);
      expect(kept.photos.map((p) => p.id)).toContain(BOXING_PHOTO.id);
      expect(sent).not.toHaveProperty('sectionsRemoved');
      expect(sent).not.toHaveProperty('sectionsAdded');
      expect(sent.sections.map((one) => one.id)).toEqual([KIDS, LADIES, NEW]);
      expect(photoPlan(kept, fresh).remove).toEqual([]);
    });

    it('removed in another window: it leaves this one, its place and its photos with it; the next Save does not send it', () => {
      const fresh = { ...SAVED, sections: [SAVED.sections[1]], parts: ['about', 'hours'], photos: SAVED.photos.filter((p) => p.place !== KIDS) };
      // This window had moved Kids classes up and changed its words.
      const typed = editSection({ ...saved(), parts: [KIDS, 'about', 'hours'] }, KIDS, 'words', 'Saturday mornings.');
      const { kept, sent } = merged(typed, fresh);
      expect(kept.sections.map((one) => one.id)).toEqual([LADIES]);
      expect(kept.parts).toEqual(['about', 'hours']);
      expect(kept.photos.map((p) => p.place)).not.toContain(KIDS);
      expect(sent).not.toHaveProperty('sections');
      expect(sent).not.toHaveProperty('sectionsAdded');
    });

    it('this window\u2019s own changes stay: one added here, one removed here, and words typed here', () => {
      const fresh = { ...SAVED, sections: [...SAVED.sections, BOXING], parts: ['about', KIDS, NEW, 'hours'], photos: [...SAVED.photos, BOXING_PHOTO] };
      const ADDED = '88888888-bbbb-4bbb-8bbb-888888888888';
      const typed = editSection(removeSection(addSection(saved(), 'Swimming', () => ADDED).draft, LADIES), ADDED, 'words', 'Lanes.');
      const { kept, sent } = merged(typed, fresh);
      expect(kept.sections.map((one) => one.id)).toEqual([KIDS, NEW, ADDED]);
      expect(sent.sectionsRemoved).toEqual([LADIES]);
      expect(sent.sectionsAdded).toEqual([ADDED]);
      expect(kept.parts).toContain(ADDED);
      expect(kept.parts).toContain(NEW);
    });

    it('nothing changed elsewhere: the draft is as it was', () => {
      const typed = editSection(saved(), KIDS, 'words', 'Saturday mornings.');
      expect(rebaseSections(typed, SAVED, SAVED)).toEqual(typed);
    });
  });

  it('a section’s photos stay in it: none is made the big photo, and an idea already added shows so, by any capitals', () => {
    const draft = saved();
    expect(makeTopPhoto(draft, draft.photos[0].key)).toBe(draft);
    expect(makeTopPhoto(draft, draft.photos[1].key).photos.map((p) => [p.id, p.place])).toEqual([
      [P1, KIDS],
      [P2, 'main'],
      [P3, 'about'],
    ]);
    expect(hasSection(draft, 'kids classes')).toBe(true);
    expect(hasSection(draft, 'Kids yoga')).toBe(false);
  });
});
