// KWAZO's own drawings on a business's website, one set for each kind of business (ROADMAP Stage 2 item 29, Q13; Kd,
// 2026-12-10: "go with whatever picture i gave you or if some pictures can be used for different business use them").
// Made small by `apps/web/tools/website-art.mjs` from Kd's pictures; each set is held to its size limit per visit by
// `websiteArt.test.js`. They are drawings, never photos, so a visitor never takes one for the business's own place.

const FILES = import.meta.glob('../assets/website/*/*/*.webp', { eager: true, query: '?url', import: 'default' });

/** The kinds of business with drawings of their own (`orgTypeSchema`'s, but the clinic). */
export const ART_KINDS = ['gym', 'studio', 'crossfit_box', 'yoga_studio', 'pilates_studio', 'personal_trainer'];
/** A kind with none of its own is drawn with the nearest kind's: a clinic works one to one, as a personal trainer does. */
const NEAREST = { clinic: 'personal_trainer' };

/** Whose drawings a business of this kind is drawn with; a kind this web does not know, a gym's. */
export function artKind(orgType) {
  if (ART_KINDS.includes(orgType)) return orgType;
  return Object.hasOwn(NEAREST, orgType ?? '') ? NEAREST[orgType] : 'gym';
}

/** The widths each drawing is kept at. A phone is sent the smaller one, which is sharp at its width; a computer picks by
 *  how wide the drawing is drawn. */
export const ART_WIDTHS = [720, 1100];
/** Under this width the page's window is a phone's (gymPage.css's 760 px). */
export const PHONE_MEDIA = '(max-width: 759px)';

const file = (style, kind, name) => FILES[`../assets/website/${style}/${kind}/${name}.webp`];

/** The comic's panels, in the story's order: arriving, greeted at the desk, the floor, coached, a close-up, leaving. */
export const COMIC_PANELS = 6;

/** The comic's panels for a business of this kind, each `{ phone, src, srcSet }`. */
export function comicPanels(orgType) {
  const kind = artKind(orgType);
  return Array.from({ length: COMIC_PANELS }, (_, i) => ({
    phone: file('comic', kind, `${i + 1}-${ART_WIDTHS[0]}`),
    src: file('comic', kind, `${i + 1}-${ART_WIDTHS[0]}`),
    srcSet: ART_WIDTHS.map((w) => `${file('comic', kind, `${i + 1}-${w}`)} ${w}w`).join(', '),
  }));
}

/** The small drawing beside Comic where the business picks its look: the first panel of its own kind. */
export const comicThumb = (orgType) => file('comic', artKind(orgType), 'thumb');
