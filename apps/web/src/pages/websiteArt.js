// KWAZO's own drawings on a business's website, one set for each kind of business (ROADMAP Stage 2 item 29, Q13; Kd,
// 2026-12-10: "go with whatever picture i gave you or if some pictures can be used for different business use them").
// Made small by `apps/web/tools/website-art.mjs` from Kd's pictures; each set is held to its size limit per visit by
// `websiteArt.test.js`. They are drawings, never photos, so a visitor never takes one for the business's own place.

/** Every drawing in the folder, by its own path there: `comic/gym/1-720`. */
const FILES = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/website/*/*/*.webp', { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [
    path.slice(path.indexOf('/website/') + '/website/'.length, path.lastIndexOf('.')),
    url,
  ]),
);

/** The kinds of business with drawings of their own (`orgTypeSchema`'s, but the clinic). */
export const ART_KINDS = ['gym', 'studio', 'crossfit_box', 'yoga_studio', 'pilates_studio', 'personal_trainer'];
/** A kind with none of its own is drawn with the nearest kind's: a clinic works one to one, as a personal trainer does. */
const NEAREST = { clinic: 'personal_trainer' };

/** Whose drawings a business of this kind is drawn with; a kind this web does not know, a gym's. */
export function artKind(orgType) {
  if (ART_KINDS.includes(orgType)) return orgType;
  return Object.hasOwn(NEAREST, orgType ?? '') ? NEAREST[orgType] : 'gym';
}

/** The widths each drawing is kept at: a phone is sent the smaller one, a computer the larger, one file each wherever on the
 *  page the drawing comes again, so no visitor fetches a drawing twice. */
export const ART_WIDTHS = [720, 1100];
/** Under this width the page's window is a phone's (gymPage.css's 760 px). */
export const PHONE_MEDIA = '(max-width: 759px)';

const file = (style, kind, name) => FILES[[style, kind, name].join('/')];

/** The comic's panels, in the story's order: arriving, greeted at the desk, the floor, coached, a close-up, leaving. */
export const COMIC_PANELS = 6;

/** Where the people are in the first drawing, for a kind whose are lower than the others': what a computer's wide first panel
 *  keeps in sight (`object-position`). */
const FIRST_AT = { crossfit_box: '50% 78%', personal_trainer: '50% 55%' };

/** The comic's panels for a business of this kind, each `{ phone, src }`: a phone's file and a computer's; the first with its
 *  `at`, where it has one. */
export function comicPanels(orgType) {
  const kind = artKind(orgType);
  const [small, large] = ART_WIDTHS;
  return Array.from({ length: COMIC_PANELS }, (_, i) => ({ phone: file('comic', kind, `${i + 1}-${small}`), src: file('comic', kind, `${i + 1}-${large}`), at: i === 0 ? FIRST_AT[kind] : undefined }));
}

/** The small drawing beside Comic where the business picks its look: the first panel of its own kind. */
export const comicThumb = (orgType) => file('comic', artKind(orgType), 'thumb');
