// The coaches on Your website (Q11): added, linked to a member of staff or typed, ticked as agreed, removed with their photo,
// merged after a refused Save, and sent with Save only when they changed. The first block is the worst thing the builder
// could do: show somebody in the preview, or name them on the timetable, when visitors would not see them.
import { describe, expect, it } from 'vitest';
import { COACH_WORDS, GYM_PAGE_MAX_COACHES, coachSpot } from '@app/shared';
import {
  addCoach,
  coachSeen,
  coachesChanged,
  draftProblems,
  editCoach,
  fieldsChanged,
  moveItem,
  newPhotoReplaces,
  pageDraft,
  pageRequest,
  photoPlan,
  pickCoachPerson,
  previewPage,
  problemPart,
  rebaseCoaches,
  rebaseSections,
  removeCoach,
  toggleCoachAgreed,
} from './gymPageView';

const SAM_ID = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const JO_ID = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NEW_ID = '33333333-cccc-4ccc-8ccc-cccccccccccc';
const SAM_USER = '44444444-dddd-4ddd-8ddd-dddddddddddd';
const KIM_USER = '55555555-eeee-4eee-8eee-eeeeeeeeeeee';
const LEFT_USER = '66666666-ffff-4fff-8fff-ffffffffffff';
const GYM = { name: 'Canal Street Gym', city: 'Leeds', orgType: 'gym', timezone: 'Europe/London' };

const SAM = { id: SAM_ID, staffUserId: SAM_USER, name: 'Sam O.', role: 'Head coach', words: 'Spin.', agreed: true, version: 3, onStaff: true };
const JO = { id: JO_ID, staffUserId: null, name: 'Jo', role: '', words: '', agreed: false, version: 1, onStaff: true };
const STAFF = [
  { userId: SAM_USER, name: 'Samira Okafor' },
  { userId: KIM_USER, name: 'Kim Lee' },
];
const TIMETABLE = {
  today: '2027-01-11',
  clockFormat: '24h',
  cutDays: [],
  kinds: [],
  classes: [
    { day: '2027-01-11', startMinute: 420, minutes: 45, name: 'Spin', cancelled: false, online: false, coachUserId: SAM_USER },
    { day: '2027-01-11', startMinute: 1080, minutes: 60, name: 'Boxing', cancelled: false, online: false, coachUserId: KIM_USER },
    { day: '2027-01-12', startMinute: 600, minutes: 30, name: 'Yoga', cancelled: false, online: true, coachUserId: LEFT_USER },
  ],
};
const PAGE = {
  shown: true,
  headline: '',
  about: '',
  facilities: [],
  ownFacilities: [],
  photos: [
    { id: 'p-sam', place: coachSpot(SAM_ID) },
    { id: 'p-jo', place: coachSpot(JO_ID) },
  ],
  slug: 'canal-street-gym',
  mayChange: true,
  setUp: true,
  parts: ['about', 'classes', 'coaches', 'hours'],
  coaches: [SAM, JO],
  staff: STAFF,
  timetable: TIMETABLE,
};
const draft = () => pageDraft(PAGE);
const shown = (d, page = PAGE) => previewPage(d, page, GYM, null);
const coachesOn = (d, page = PAGE) => shown(d, page).timetable.classes.map((c) => [c.name, c.coach]);

describe('the worst thing: nobody in the preview or on the timetable whom visitors would not see', () => {
  it('only a coach ticked as agreed, named, still on the staff and with their part shown', () => {
    expect(shown(draft()).coaches).toEqual([{ id: SAM_ID, name: 'Sam O.', role: 'Head coach', words: 'Spin.' }]);
    expect(shown(draft()).coachesUnseen).toBe(1);
    // Jo ticked: shown. Sam unticked: gone.
    expect(shown(toggleCoachAgreed(draft(), JO_ID)).coaches.map((c) => c.name)).toEqual(['Sam O.', 'Jo']);
    expect(shown(toggleCoachAgreed(draft(), SAM_ID)).coaches).toEqual([]);
    // The part hidden: nobody, and the timetable names nobody.
    const hidden = { ...draft(), parts: ['about', 'classes', 'hours'] };
    expect(shown(hidden).coaches).toEqual([]);
    expect(coachesOn(hidden)).toEqual([
      ['Spin', null],
      ['Boxing', null],
      ['Yoga', null],
    ]);
    // Sam has left the staff, as the server says: not shown, though ticked.
    const left = { ...PAGE, coaches: [{ ...SAM, onStaff: false }, JO] };
    expect(coachSeen(pageDraft(left).coaches[0], left)).toBe(false);
    expect(shown(pageDraft(left), left).coaches).toEqual([]);
    expect(coachesOn(pageDraft(left), left)).toEqual([
      ['Spin', null],
      ['Boxing', null],
      ['Yoga', null],
    ]);
    // Ticked with no name: nothing to show.
    expect(shown(editCoach(draft(), SAM_ID, 'name', '   ')).coaches).toEqual([]);
  });

  it('the timetable names a class’s coach only by the name the website shows them under, and never somebody it does not show', () => {
    // Sam is shown as "Sam O.", never by the account's own name; Kim coaches Boxing and is not on the website.
    expect(coachesOn(draft())).toEqual([
      ['Spin', 'Sam O.'],
      ['Boxing', null],
      ['Yoga', null],
    ]);
    expect(JSON.stringify(shown(draft()))).not.toContain('Samira');
    expect(JSON.stringify(shown(draft()))).not.toContain(KIM_USER);
    // Kim added and ticked: named on Boxing by the website's name for them.
    const added = addCoach(draft(), () => NEW_ID).draft;
    const kim = toggleCoachAgreed(editCoach(pickCoachPerson(added, NEW_ID, STAFF[1], STAFF), NEW_ID, 'name', 'Kim L.'), NEW_ID);
    expect(coachesOn(kim)).toEqual([
      ['Spin', 'Sam O.'],
      ['Boxing', 'Kim L.'],
      ['Yoga', null],
    ]);
    // Somebody picked who is not on the staff list (a stale draft) is not shown.
    const stranger = toggleCoachAgreed(pickCoachPerson(added, NEW_ID, { userId: LEFT_USER, name: 'Gone' }, STAFF), NEW_ID);
    expect(shown(stranger).coaches.map((c) => c.name)).toEqual(['Sam O.']);
    // Classes hidden: no timetable at all.
    expect(shown({ ...draft(), parts: ['about', 'coaches'] }).timetable).toBeNull();
  });

  it('a different person takes the tick off: the agreement was the last person’s', () => {
    const moved = pickCoachPerson(draft(), SAM_ID, STAFF[1], STAFF);
    expect(moved.coaches[0]).toMatchObject({ staffUserId: KIM_USER, agreed: false, name: 'Sam O.' });
    expect(shown(moved).coaches).toEqual([]);
    // Unlinked to somebody without an account: unticked too.
    expect(pickCoachPerson(draft(), SAM_ID, null, STAFF).coaches[0]).toMatchObject({ staffUserId: null, agreed: false });
    // The same person again: nothing changes, the tick stays.
    expect(pickCoachPerson(draft(), SAM_ID, STAFF[0], STAFF)).toEqual(draft());
  });
});

describe('adding, naming and removing', () => {
  it('a coach is added at the end, not ticked, and shows the part; twelve at most', () => {
    const hidden = { ...draft(), parts: ['about'] };
    const added = addCoach(hidden, () => NEW_ID);
    expect(added.id).toBe(NEW_ID);
    expect(added.draft.coaches.at(-1)).toEqual({ id: NEW_ID, staffUserId: null, name: '', role: '', words: '', agreed: false, version: null });
    expect(added.draft.parts).toEqual(['about', 'coaches']);
    let full = draft();
    for (let i = full.coaches.length; i < GYM_PAGE_MAX_COACHES; i++) full = addCoach(full, () => `${NEW_ID.slice(0, -2)}${String(i).padStart(2, '0')}`).draft;
    expect(full.coaches).toHaveLength(GYM_PAGE_MAX_COACHES);
    expect(addCoach(full, () => NEW_ID)).toEqual({ draft: full, id: null });
  });

  it('a person picked fills an empty name, or the last person’s, and never one the business typed', () => {
    const added = addCoach(draft(), () => NEW_ID).draft;
    const kim = pickCoachPerson(added, NEW_ID, STAFF[1], STAFF);
    expect(kim.coaches.at(-1).name).toBe('Kim Lee');
    // From Kim to Sam: Kim's name was the last person's, so Sam's takes its place.
    expect(pickCoachPerson(kim, NEW_ID, STAFF[0], STAFF).coaches.at(-1).name).toBe('Samira Okafor');
    // A name the business typed stays.
    const typed = editCoach(kim, NEW_ID, 'name', 'Coach K');
    expect(pickCoachPerson(typed, NEW_ID, STAFF[0], STAFF).coaches.at(-1).name).toBe('Coach K');
    // To somebody without an account: the last person's name is cleared, to type the new one.
    expect(pickCoachPerson(kim, NEW_ID, null, STAFF).coaches.at(-1).name).toBe('');
  });

  it('a coach with no name holds Save, said under their own box', () => {
    const added = addCoach(draft(), () => NEW_ID).draft;
    const problems = draftProblems(added, PAGE, '2027-01-11');
    expect(problems).toEqual({ [`coach-${NEW_ID}`]: COACH_WORDS.needs_name });
    expect(problemPart(`coach-${NEW_ID}`)).toBe('coaches');
    expect(draftProblems(editCoach(added, NEW_ID, 'name', 'Ana'), PAGE, '2027-01-11')).toEqual({});
  });

  it('a coach removed goes with their photo, which Save never removes on its own', () => {
    const gone = removeCoach(draft(), JO_ID);
    expect(gone.coaches.map((c) => c.id)).toEqual([SAM_ID]);
    expect(gone.photos.map((p) => p.id)).toEqual(['p-sam']);
    // The server removes Jo's photo with Jo, in the same Save.
    expect(photoPlan(gone, PAGE).remove).toEqual([]);
    // Sam's photo removed on its own is removed on its own.
    expect(photoPlan({ ...gone, photos: [] }, PAGE).remove).toEqual(['p-sam']);
  });
});

describe('Save', () => {
  it('sends the coaches only when they changed, tidied, with those removed and added named by id', () => {
    expect(coachesChanged(draft(), PAGE)).toBe(false);
    expect(pageRequest(draft(), PAGE)).not.toHaveProperty('coaches');
    // Spaces the server would tidy away are no change.
    expect(coachesChanged(editCoach(draft(), SAM_ID, 'name', '  Sam   O. '), PAGE)).toBe(false);
    const turned = moveItem(draft(), 'coaches', 0, 1);
    expect(fieldsChanged(turned, PAGE)).toBe(true);
    const body = pageRequest(turned, PAGE);
    expect(body.coaches.map((c) => c.id)).toEqual([JO_ID, SAM_ID]);
    expect(body).not.toHaveProperty('coachesRemoved');
    expect(body).not.toHaveProperty('coachesAdded');
    const changed = addCoach(removeCoach(draft(), JO_ID), () => NEW_ID).draft;
    const sent = pageRequest(editCoach(changed, NEW_ID, 'words', 'Line one  \n\n\n\nLine two'), PAGE);
    expect(sent).toMatchObject({ coachesRemoved: [JO_ID], coachesAdded: [NEW_ID] });
    expect(sent.coaches[1]).toEqual({ id: NEW_ID, staffUserId: null, name: '', role: '', words: 'Line one\n\nLine two', agreed: false, version: null });
    // What the browser does not keep is never sent: whether somebody is on the staff is the server's to say. Each coach goes
    // with the version this window loaded, so the server can refuse a Save from a window older than a change since.
    expect(sent.coaches[0]).not.toHaveProperty('onStaff');
    expect(sent.coaches[0]).toMatchObject({ id: SAM_ID, version: 3 });
  });

  it('after a refused Save: a coach removed elsewhere leaves with their photo, one added elsewhere comes in, this window’s stay', () => {
    const base = PAGE;
    const KAI = { id: NEW_ID, staffUserId: null, name: 'Kai', role: '', words: '', agreed: true, version: 1, onStaff: true };
    // Elsewhere: Jo removed, Kai added. Here: Sam's words changed.
    const fresh = { ...PAGE, coaches: [SAM, KAI], photos: [{ id: 'p-sam', place: coachSpot(SAM_ID) }] };
    const mine = editCoach(draft(), SAM_ID, 'words', 'Spin and strength.');
    const merged = rebaseCoaches({ ...mine, photos: pageDraft(fresh).photos }, base, fresh);
    expect(merged.coaches.map((c) => [c.name, c.words])).toEqual([
      ['Sam O.', 'Spin and strength.'],
      ['Kai', ''],
    ]);
    const again = pageRequest(merged, fresh);
    expect(again).not.toHaveProperty('coachesRemoved');
    expect(again).not.toHaveProperty('coachesAdded');
    // Here Jo was removed and a new one added; elsewhere nothing: both stay so, and the new one's unsent photo stays.
    const NEXT = '77777777-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const here = addCoach(removeCoach(draft(), JO_ID), () => NEXT).draft;
    const withPhoto = { ...here, photos: [...here.photos, { key: 'k1', id: null, place: coachSpot(NEXT), uploadKey: 'u1', base64: 'x', preview: 'blob:1' }] };
    const kept = rebaseCoaches(withPhoto, base, PAGE);
    expect(kept.coaches.map((c) => c.id)).toEqual([SAM_ID, NEXT]);
    expect(kept.photos.map((p) => p.key)).toEqual(['p-sam', 'k1']);
    // The sections' merge keeps the coaches' photos: they are not a section's.
    expect(rebaseSections(withPhoto, base, PAGE).photos.map((p) => p.key)).toEqual(['p-sam', 'k1']);
  });

  it('after a refused Save: only what this window changed is laid on a coach changed elsewhere; a tick taken off there is never put back', () => {
    // Elsewhere, after this window loaded: Sam's tick taken off and Sam's role changed; Jo ticked.
    const fresh = { ...PAGE, coaches: [{ ...SAM, agreed: false, role: 'Spin coach', version: 4 }, { ...JO, agreed: true, version: 2 }] };
    // Here: only Jo's words changed. Sam comes back as they now are, not as this window loaded them, and Jo keeps the tick.
    const mine = editCoach(draft(), JO_ID, 'words', 'Yoga on Sundays.');
    const merged = rebaseCoaches(mine, PAGE, fresh);
    expect(merged.coaches).toEqual([
      { id: SAM_ID, staffUserId: SAM_USER, name: 'Sam O.', role: 'Spin coach', words: 'Spin.', agreed: false, version: 4 },
      { id: JO_ID, staffUserId: null, name: 'Jo', role: '', words: 'Yoga on Sundays.', agreed: true, version: 2 },
    ]);
    // Pressing Save again sends the versions there now, so it is not refused, and Sam stays unticked.
    expect(pageRequest(merged, fresh).coaches.map((c) => [c.id, c.agreed, c.version])).toEqual([
      [SAM_ID, false, 4],
      [JO_ID, true, 2],
    ]);
    // Who a coach is and their tick go together: a tick given here stays where nobody changed them elsewhere, but a coach
    // made somebody else there keeps that, unticked, whatever was ticked here.
    const ticked = toggleCoachAgreed(draft(), JO_ID);
    expect(rebaseCoaches(ticked, PAGE, { ...PAGE, coaches: [SAM, { ...JO, role: 'Yoga', version: 2 }] }).coaches[1]).toMatchObject({ agreed: true, role: 'Yoga', version: 2 });
    const theirs = { ...PAGE, coaches: [SAM, { ...JO, staffUserId: KIM_USER, version: 2 }] };
    expect(rebaseCoaches(ticked, PAGE, theirs).coaches[1]).toMatchObject({ staffUserId: KIM_USER, agreed: false });
    // A name typed with spaces only is not a change here: the name given elsewhere is kept.
    const spaced = editCoach(draft(), SAM_ID, 'name', '  Sam   O. ');
    expect(rebaseCoaches(spaced, PAGE, { ...PAGE, coaches: [{ ...SAM, name: 'Samira', version: 4 }, JO] }).coaches[0]).toMatchObject({ name: 'Samira' });
  });

  it('a coach’s new photo, picked before a Save that stopped, still takes the saved one’s place', () => {
    const both = { ...draft(), photos: [...draft().photos, { key: 'k1', id: null, place: coachSpot(SAM_ID), uploadKey: 'u1', base64: 'x', preview: 'blob:1' }] };
    expect(newPhotoReplaces(both).photos.map((p) => p.key)).toEqual(['p-jo', 'k1']);
    // Where nothing new was picked, the saved photos stay.
    expect(newPhotoReplaces(draft())).toEqual(draft());
  });
});
