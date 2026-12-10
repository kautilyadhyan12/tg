// The website's photos in the console (ROADMAP 20c-iv-b; Q3, each part with its own): what the draft does, what Save
// sends, and how a picked photo is made ready. Pure, with a fake window for the drawing, as `utils/shrinkPhoto.test.js`
// does.
import { describe, expect, it } from 'vitest';
import { GYM_PAGE_PHOTO_MAX_BYTES, GYM_PAGE_PHOTOS_PER_PLACE } from '@app/shared';
import {
  addPhotos,
  arranged,
  makeTopPhoto,
  movePhoto,
  pageChanged,
  pageDraft,
  photoPlan,
  photosChanged,
  removePhoto,
  roomIn,
  setPhotoFocus,
  unsentPhotos,
} from './gymPageView';
import { pickProblem, preparePagePhoto, preparePostPhoto } from './gymPagePhotos';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
/** The middle of a photo: what always shows until the business chooses. */
const M = { x: 50, y: 50 };
/** A saved website with these `[id, place, focus?]` photos. */
const page = (photos) => ({
  shown: true,
  about: '',
  facilities: [],
  ownFacilities: [],
  photos: photos.map(([id, place, focus = M]) => ({ id, width: 800, height: 600, place, focus })),
  slug: 's',
  mayChange: true,
});
const fresh = (key) => ({ key, uploadKey: `k-${key}`, base64: `b64-${key}`, preview: `blob:${key}` });
const at = (draft) => draft.photos.map((p) => [p.key, p.place]);

describe('the draft', () => {
  it('the top holds one, and each part three (Kd, 2026-12-09: "2 3 photo for each section")', () => {
    expect(GYM_PAGE_PHOTOS_PER_PLACE).toEqual({ main: 1, about: 3, memberships: 3, facilities: 3 });
  });

  it('adds new photos to their own part, up to its own count, and says how many did not fit', () => {
    const saved = page([
      [A, 'about'],
      [B, 'about'],
      [C, 'facilities'],
    ]);
    const added = addPhotos(pageDraft(saved), [fresh('new-1'), fresh('new-2'), fresh('new-3')], 'about');
    expect(added.draft.photos.filter((p) => p.place === 'about')).toHaveLength(3);
    expect(added.draft.photos.at(-1)).toEqual({ key: 'new-1', id: null, place: 'about', focus: M, uploadKey: 'k-new-1', base64: 'b64-new-1', preview: 'blob:new-1' });
    expect(added.left).toBe(2);
    // Each part's room is its own.
    expect(roomIn(added.draft, 'about')).toBe(0);
    expect(roomIn(added.draft, 'facilities')).toBe(2);
    expect(roomIn(added.draft, 'memberships')).toBe(3);
    expect(roomIn(added.draft, 'main')).toBe(1);
  });

  it('moving within a part, making one the big photo and removing change only the draft, and count as a change to save', () => {
    const saved = page([
      [A, 'main'],
      [B, 'facilities'],
      [C, 'facilities'],
    ]);
    let draft = pageDraft(saved);
    expect(pageChanged(draft, saved)).toBe(false);
    draft = movePhoto(draft, C, -1);
    expect(draft.photos.map((p) => p.key)).toEqual([A, C, B]);
    expect(photosChanged(draft, saved)).toBe(true);
    // At the end of its part it stays: it never moves into another part.
    expect(movePhoto(draft, C, -1)).toBe(draft);
    draft = makeTopPhoto(draft, B);
    // B is the big one; A, the big one before, takes B's place in Facilities, so no part has more than it shows.
    expect(at(draft)).toEqual([
      [A, 'facilities'],
      [C, 'facilities'],
      [B, 'main'],
    ]);
    draft = removePhoto(draft, A);
    expect(draft.photos.map((p) => p.key)).toEqual([C, B]);
    expect(pageChanged(draft, saved)).toBe(true);
    expect(pageChanged(pageDraft(saved), saved)).toBe(false);
  });

  it('a photo made the big one with none there leaves its part one fewer; the big one already changes nothing', () => {
    const saved = page([
      [A, 'about'],
      [B, 'about'],
    ]);
    expect(at(makeTopPhoto(pageDraft(saved), B))).toEqual([
      [A, 'about'],
      [B, 'main'],
    ]);
    const top = pageDraft(page([[A, 'main']]));
    expect(makeTopPhoto(top, A)).toBe(top);
  });
});

describe('after a Save that stopped part way', () => {
  it('a new photo the server kept (its reply lost) is known by its upload key and not listed again', () => {
    const saved = page([[A, 'about']]);
    const draft = addPhotos(pageDraft(saved), [fresh('new-1'), fresh('new-2')], 'about').draft;
    const server = { ...saved, photos: [...saved.photos, { id: B, width: 800, height: 600, place: 'about', uploadKey: 'k-new-1' }] };
    expect(unsentPhotos(draft, server).map((p) => p.key)).toEqual(['new-2']);
    expect(unsentPhotos(draft, saved).map((p) => p.key)).toEqual(['new-1', 'new-2']);
  });
});

describe('what Save sends', () => {
  it('nothing, when nothing changed', () => {
    const saved = page([
      [A, 'main'],
      [B, 'about'],
    ]);
    expect(photoPlan(pageDraft(saved), saved)).toMatchObject({ remove: [], move: false, add: [], reorder: false });
  });

  it('a removal alone needs no new order: the rest close up as they were', () => {
    const saved = page([
      [A, 'about'],
      [B, 'about'],
      [C, 'about'],
    ]);
    expect(photoPlan(removePhoto(pageDraft(saved), B), saved)).toMatchObject({ remove: [B], move: false, add: [], reorder: false });
  });

  it('new photos at the end of their part need no new order; one moved earlier does, with the ids the server gave', () => {
    const saved = page([[A, 'about']]);
    const withNew = addPhotos(pageDraft(saved), [fresh('new-1')], 'about').draft;
    expect(photoPlan(withNew, saved)).toMatchObject({ remove: [], move: false, reorder: false });
    const first = movePhoto(withNew, 'new-1', -1);
    const plan = photoPlan(first, saved);
    expect(plan.add.map((p) => [p.key, p.place])).toEqual([['new-1', 'about']]);
    expect(plan.reorder).toBe(true);
    expect(arranged(first, { 'new-1': C })).toEqual([
      { id: C, place: 'about', focus: M },
      { id: A, place: 'about', focus: M },
    ]);
  });

  it('a full part can swap photos: the removals go first, so three never becomes four', () => {
    const saved = page([
      [A, 'facilities'],
      [B, 'facilities'],
      [C, 'facilities'],
    ]);
    const swapped = addPhotos(removePhoto(pageDraft(saved), B), [fresh('new-1')], 'facilities').draft;
    const plan = photoPlan(swapped, saved);
    expect(plan.remove).toEqual([B]);
    expect(plan.add.map((p) => p.key)).toEqual(['new-1']);
    expect(plan).toMatchObject({ move: false, reorder: false });
  });

  it('a photo given a new part: the kept ones are placed before any new one is added, the big one swapped in that one step', () => {
    const saved = page([
      [A, 'main'],
      [B, 'facilities'],
      [C, 'facilities'],
    ]);
    const draft = addPhotos(makeTopPhoto(pageDraft(saved), C), [fresh('new-1')], 'about').draft;
    const plan = photoPlan(draft, saved);
    expect(plan.move).toBe(true);
    expect(plan.kept).toEqual([
      { id: A, place: 'facilities', focus: M },
      { id: B, place: 'facilities', focus: M },
      { id: C, place: 'main', focus: M },
    ]);
    expect(plan.add.map((p) => [p.key, p.place])).toEqual([['new-1', 'about']]);
    expect(plan.reorder).toBe(false);
  });

  it('a new order of photos the website already has', () => {
    const saved = page([
      [A, 'main'],
      [B, 'facilities'],
      [C, 'facilities'],
    ]);
    expect(photoPlan(movePhoto(pageDraft(saved), C, -1), saved)).toMatchObject({ remove: [], move: false, add: [], reorder: true });
  });
});

describe('the point of a photo that always shows (Kd, 2026-12-10: "i picked a 9:16 photo the photo was cuted")', () => {
  it('the draft starts from the saved point, and from the middle when the website sent none', () => {
    const saved = page([
      [A, 'main', { x: 40, y: 10 }],
      [B, 'about'],
    ]);
    expect(pageDraft(saved).photos.map((p) => p.focus)).toEqual([{ x: 40, y: 10 }, M]);
    const older = { ...saved, photos: [{ id: C, width: 800, height: 600, place: 'about' }] };
    expect(pageDraft(older).photos[0].focus).toEqual(M);
  });

  it('a point is whole percentages held to the photo, whatever the tap or key gave', () => {
    const draft = pageDraft(page([[A, 'main']]));
    const cases = [
      [{ x: 33.3, y: 66.6 }, { x: 33, y: 67 }],
      [{ x: -20, y: 140 }, { x: 0, y: 100 }],
      [{ x: 100, y: 0 }, { x: 100, y: 0 }],
      [{ x: Number.NaN, y: 12 }, { x: 50, y: 12 }],
      [{ x: Infinity, y: -Infinity }, { x: 50, y: 50 }],
    ];
    for (const [given, kept] of cases) expect(setPhotoFocus(draft, A, given).photos[0].focus, JSON.stringify(given)).toEqual(kept);
    // Another photo's key changes nothing.
    expect(setPhotoFocus(draft, B, { x: 0, y: 0 }).photos[0].focus).toEqual(M);
  });

  it('a new point is a change that waits for Save, and the same point chosen again is none', () => {
    const saved = page([
      [A, 'main', { x: 40, y: 10 }],
      [B, 'about'],
    ]);
    const moved = setPhotoFocus(pageDraft(saved), A, { x: 40, y: 80 });
    expect(photosChanged(moved, saved)).toBe(true);
    expect(pageChanged(moved, saved)).toBe(true);
    const back = setPhotoFocus(moved, A, { x: 40, y: 10 });
    expect(photosChanged(back, saved)).toBe(false);
    expect(pageChanged(back, saved)).toBe(false);
  });

  it("Save sends a kept photo's new point with every kept photo's place, and a new photo's with the photo", () => {
    const saved = page([
      [A, 'main'],
      [B, 'about'],
    ]);
    const draft = addPhotos(setPhotoFocus(pageDraft(saved), A, { x: 20, y: 5 }), [fresh('new-1')], 'about').draft;
    const pointed = setPhotoFocus(draft, 'new-1', { x: 90, y: 90 });
    const plan = photoPlan(pointed, saved);
    expect(plan).toMatchObject({ remove: [], move: true, reorder: false });
    expect(plan.kept).toEqual([
      { id: A, place: 'main', focus: { x: 20, y: 5 } },
      { id: B, place: 'about', focus: M },
    ]);
    expect(plan.add.map((p) => [p.key, p.focus])).toEqual([['new-1', { x: 90, y: 90 }]]);
    // No point changed and nothing moved: the kept ones are not sent at all.
    expect(photoPlan(pageDraft(saved), saved)).toMatchObject({ remove: [], move: false, add: [], reorder: false });
  });
});

/** A window whose picture decodes and whose canvas hands back a JPEG of the sizes given,
 *  one per quality tried. */
function fakeDom({ decodes = true, sizes = [1000] } = {}) {
  const qualities = [];
  const made = [];
  let n = 0;
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ set fillStyle(_v) {}, fillRect: () => undefined, drawImage: () => undefined }),
    toBlob: (cb, _type, quality) => {
      qualities.push(quality);
      const size = sizes[Math.min(n, sizes.length - 1)];
      n += 1;
      cb(new Blob([new Uint8Array(size)], { type: 'image/jpeg' }));
    },
  };
  class Image {
    decode() {
      if (!decodes) return Promise.reject(new Error('EncodingError'));
      this.naturalWidth = 4032;
      this.naturalHeight = 3024;
      return Promise.resolve();
    }
  }
  const dom = {
    Image,
    document: { createElement: () => canvas },
    URL: { createObjectURL: () => { made.push('blob'); return `blob:${made.length}`; }, revokeObjectURL: () => undefined },
    crypto: { randomUUID: () => `11111111-1111-4111-8111-${String(made.length).padStart(12, '0')}` },
  };
  return { dom, canvas, qualities };
}

describe('a picked photo made ready', () => {
  it('a phone photo is drawn at most 2,000 px on its longest side and sent as base64', async () => {
    const { dom, canvas, qualities } = fakeDom({ sizes: [900_000] });
    const ready = await preparePagePhoto(new Blob(['raw']), dom);
    expect([canvas.width, canvas.height]).toEqual([2000, 1500]);
    expect(qualities).toEqual([0.85]);
    expect(atob(ready.base64)).toHaveLength(900_000);
    expect(ready.preview).toMatch(/^blob:/);
    expect(ready.key).toMatch(/^new-\d+$/);
    // Its own key for the server, so a lost reply never makes a second copy.
    expect(ready.uploadKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('a photo still over 2 MB is drawn again at lower quality, and refused after the third', async () => {
    const fits = fakeDom({ sizes: [GYM_PAGE_PHOTO_MAX_BYTES + 1, GYM_PAGE_PHOTO_MAX_BYTES] });
    await preparePagePhoto(new Blob(['raw']), fits.dom);
    expect(fits.qualities).toEqual([0.85, 0.7]);
    const never = fakeDom({ sizes: [GYM_PAGE_PHOTO_MAX_BYTES + 1] });
    await expect(preparePagePhoto(new Blob(['raw']), never.dom)).rejects.toThrow('too_big');
    expect(never.qualities).toEqual([0.85, 0.7, 0.55]);
  });

  it('a photo for a post is drawn at most 1,600 px on its longest side and has to fit in 1 MB', async () => {
    const wide = fakeDom({ sizes: [700_000] });
    const ready = await preparePostPhoto(new Blob(['raw']), wide.dom);
    expect([wide.canvas.width, wide.canvas.height]).toEqual([1600, 1200]);
    expect(wide.qualities).toEqual([0.85]);
    expect(atob(ready.base64)).toHaveLength(700_000);
    // What fits the gym page's 2 MB is drawn again for a post.
    const heavy = fakeDom({ sizes: [1_048_576 + 1, 1_048_576] });
    await preparePostPhoto(new Blob(['raw']), heavy.dom);
    expect(heavy.qualities).toEqual([0.85, 0.7]);
    const never = fakeDom({ sizes: [1_048_576 + 1] });
    await expect(preparePostPhoto(new Blob(['raw']), never.dom)).rejects.toThrow('too_big');
    expect(never.qualities).toEqual([0.85, 0.7, 0.55]);
  });

  it('a photo the browser cannot open (a HEIC on Windows, a renamed file) is unreadable', async () => {
    await expect(preparePagePhoto(new Blob(['raw']), fakeDom({ decodes: false }).dom)).rejects.toThrow('unreadable');
  });

  it('says which photos were not added and why, by name', () => {
    expect(pickProblem({ unreadable: [], tooBig: [], left: 0 })).toBeNull();
    expect(pickProblem({ unreadable: ['IMG_2041.HEIC'], tooBig: [], left: 0 })).toBe('We couldn\'t open “IMG_2041.HEIC”. Choose a JPEG, PNG or WebP photo.');
    expect(pickProblem({ unreadable: ['a.heic', 'b.heic', 'c.heic', 'd.heic'], tooBig: ['pano.jpg'], left: 2, place: 'facilities' })).toBe(
      'We couldn\'t open “a.heic”, “b.heic”, “c.heic” and 1 more. Choose a JPEG, PNG or WebP photo. “pano.jpg” is too large even made smaller. Choose a smaller photo. Facilities shows up to 3 photos, so 2 photos were not added.',
    );
    expect(pickProblem({ unreadable: ['a.heic', 'b.heic'], tooBig: [], left: 1, place: 'about' })).toBe(
      'We couldn\'t open “a.heic” and “b.heic”. Choose a JPEG, PNG or WebP photo. About us shows up to 3 photos, so 1 photo was not added.',
    );
    expect(pickProblem({ unreadable: [], tooBig: [], left: 1, place: 'memberships' })).toBe('Memberships shows up to 3 photos, so 1 photo was not added.');
    expect(pickProblem({ unreadable: [], tooBig: [], left: 1, place: 'main' })).toBe('The top of your website has one big photo, so 1 photo was not added.');
  });
});
