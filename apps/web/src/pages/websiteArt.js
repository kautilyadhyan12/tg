// KWAZO's own drawings on a business's website, one set for each kind of business (ROADMAP Stage 2 item 29, Q13; Kd,
// 2026-12-10: "go with whatever picture i gave you or if some pictures can be used for different business use them").
// Made small by `apps/web/tools/website-art.mjs` from Kd's pictures; each set is held to its size limit per visit by
// `websiteArt.test.js`. They are drawings and made-up rooms, never photos of a place, and none opens as one: a visitor never takes
// one for the business's own.
import { LIES } from './websiteDotGrids';
import { CARDS } from './websiteRing';

/** Every drawing in the folder, by its own path there: `comic/gym/1-720`. */
const FILES = Object.fromEntries(
  Object.entries(import.meta.glob(['../assets/website/*/*/*.webp', '../assets/website/*/*/*.world'], { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [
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

/** The small picture beside a style's name where the business picks its look, of its own kind; undefined where a style has none. */
export const styleThumb = (look, orgType) => file(look, artKind(orgType), 'thumb');

/** A wide picture as a computer is sent it, and the middle of it, all a phone's window could show. */
const wideAndPhone = (style, kind, n) => ({ phone: file(style, kind, `${n}-phone`), src: file(style, kind, `${n}-wide`) });

/** Pull-back's pictures, from one thing in the place to the whole of it: three, or two for a kind that has only two. */
export function pullSteps(orgType) {
  const kind = artKind(orgType);
  return [1, 2, 3].map((n) => wideAndPhone('pull', kind, n)).filter((art) => art.src !== undefined);
}

/** X-ray's: the room, and the same room as its plan. */
export function xrayRoom(orgType) {
  const kind = artKind(orgType);
  return { room: wideAndPhone('xray', kind, 1), plan: wideAndPhone('xray', kind, 2) };
}

/** Paper cutouts': the comic's six drawings small enough to be taped down together, and six things cut out of paper, a kind with
 *  fewer using them again. */
export function paperPieces(orgType) {
  const kind = artKind(orgType);
  const cuts = [1, 2, 3, 4, 5, 6].map((n) => file('cutouts', kind, `cut${n}`)).filter((src) => src !== undefined);
  return { drawn: Array.from({ length: COMIC_PANELS }, (_, i) => file('cutouts', kind, `${i + 1}`)), cuts: Array.from({ length: 6 }, (_, i) => cuts[i % cuts.length]) };
}

/** Liquid's dots: the poster of the first screen (`wide` on a computer, `phone`) and the row of the band. Each has its `grid`, a
 *  point a dot, that the page's code draws the flow from, and the two pictures it arrives with: the figure's dots (`shape`) and the
 *  colour's round it (`flow`). */
export function dotPictures(orgType) {
  const kind = artKind(orgType);
  return Object.fromEntries(['wide', 'phone', 'row', 'rowphone'].map((name) => [name, Object.fromEntries(['grid', 'shape', 'flow'].map((part) => [part, file('liquid', kind, `${name}-${part}`)]))]));
}

/** Flyover's: the place seen from above, and the drawing of each stop, for a computer. */
export function flyoverPlace(orgType) {
  const kind = artKind(orgType);
  return { place: wideAndPhone('flyover', kind, 'place'), stops: Object.fromEntries(['about', 'memberships', 'facilities', 'visit'].map((stop) => [stop, file('flyover', kind, stop)])) };
}

/** 3D gallery's: the ring's cards in the order they go round, and the last picture. */
export function galleryCards(orgType) {
  const kind = artKind(orgType);
  return { cards: Array.from({ length: CARDS }, (_, i) => wideAndPhone('gallery', kind, i + 1)), close: wideAndPhone('gallery', kind, 'close') };
}

/** Dots': the poster of the first screen (`wide` on a computer, `phone`) and the row of the band. Each has its `light`, a point a dot, that the
 *  page's code draws the figure from, and the two pictures it arrives with: the figure's dots (`figure`), and the sun's and the field's
 *  behind it (`sun`). `low`: the kind's figure lies down. */
export function fieldPictures(orgType) {
  const kind = artKind(orgType);
  return { low: LIES.includes(kind), ...Object.fromEntries(['wide', 'phone', 'row', 'rowphone'].map((name) => [name, Object.fromEntries(['light', 'figure', 'sun'].map((part) => [part, file('dots', kind, `${name}-${part}`)]))])) };
}

/** A 3D world's (Showroom's or Drive's): the world itself and the light in it, the still pictures of it (`own`: where the business's colour goes), and
 *  KWAZO's pictures for the places where the business has no photos: 3D gallery's, a phone's copies small enough for a wall. */
const worldOf = (style, orgType) => {
  const kind = artKind(orgType);
  const still = (name) => ({ phone: file(style, kind, `${name}-phone`), wide: file(style, kind, `${name}-wide`), ownPhone: file(style, kind, `${name}-own-phone`), ownWide: file(style, kind, `${name}-own-wide`) });
  return {
    world: file(style, kind, 'place'),
    light: file(style, kind, 'light'),
    stills: { first: still('first'), band: still('band'), close: still('close') },
    photos: HUNG.map((n) => ({ phone: file('showroom', kind, `wall${n}`), src: file('gallery', kind, `${n}-wide`) })),
  };
};
/** 3D gallery's pictures in the order they hang, the whole rooms first. */
const HUNG = [2, 5, 7, 8, 10, 4, 6, 1, 9, 3];
export const showroomPlace = (orgType) => worldOf('showroom', orgType);
export const townPlace = (orgType) => worldOf('drive', orgType);
