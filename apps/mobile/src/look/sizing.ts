// How the look fits phones of every size (Kd, 2026-10-28: other phones, foldables, the iPhone Duo).
// Pure, so tested alone.
import { sizes } from "./colours";

/** The widest what a page says and asks is drawn (21h-iii-a): its boxes, a box from the bottom, the tabs. On a tablet or an
 *  opened folding phone, turned either way, a page's own picture still runs edge to edge, and the rest stays this wide in
 *  the middle, never stretched across, as Google's guide for big screens asks (its boxes from the bottom stop at 640 too).
 *  Wider than any phone, so a phone's page is as it was. */
export const READABLE_MOST = 640;

/** A page's column: as wide as the page, up to `READABLE_MOST`, in the middle. */
export const READABLE = { width: "100%", maxWidth: READABLE_MOST, alignSelf: "center" } as const;

/** How far words laid over a page's own picture stand from the page's sides: the page's edge on a phone; on a wide screen,
 *  in line with the column under the picture, so the title sits over the boxes it heads. */
export function columnSide(pageWidth: number): number {
  return Math.max(sizes.edge, (pageWidth - READABLE_MOST) / 2 + sizes.edge);
}

/** The most of the screen's height a page's own picture takes. On a tall phone it never binds; on a
 *  wide screen (an opened Fold or iPhone Duo, a tablet, a phone on its side) the picture would
 *  otherwise fill the screen. */
export const PICTURE_TOP_MOST = 0.55;

/** Where a picture's or clip's floor line falls in a box it is shown whole in, centred (as `resizeMode="contain"` draws
 *  it), from the box's top (65a): the phone's floor colour runs round the picture from there down. */
export function floorLineIn(box: { width: number; height: number }, shape: { width: number; height: number }, at: number): number {
  const scale = Math.min(box.width / shape.width, box.height / shape.height);
  return (box.height - shape.height * scale) / 2 + at * scale;
}

/** The least share of a page's own picture its band shows on a wide screen (21h-iii-a). */
export const PICTURE_TOP_LEAST_SHOWN = 0.5;

/** How wide a page's own picture is drawn (21h-iii-a): edge to edge, as on every phone, unless the screen is so wide that
 *  its band, cut to its share of the screen's height, would show less than half the picture (a tablet on its side showed
 *  the camera page's squat as the top of a head); then only as wide as shows half, never narrower than the page's column,
 *  in the middle. `tall` is the picture's own shape for the width, `band` how much of it the page shows. */
export function pictureTopWidth(width: number, screenHeight: number, tall: number, band: number): number {
  if (width <= READABLE_MOST || !(tall > 0)) return width;
  const shown = (w: number): number => pictureTopHeight(w, screenHeight, band) / (w * tall);
  if (shown(width) >= PICTURE_TOP_LEAST_SHOWN) return width;
  const half = (screenHeight * PICTURE_TOP_MOST) / (tall * PICTURE_TOP_LEAST_SHOWN);
  return Math.round(Math.max(READABLE_MOST, Math.min(width, half)));
}

/** How tall a page's own picture is drawn: its shape for the phone's width, but never more than its
 *  share of the screen. */
export function pictureTopHeight(width: number, screenHeight: number, tall: number): number {
  return Math.round(Math.min(width * tall, screenHeight * PICTURE_TOP_MOST));
}

/** How a page's own top picture is fitted whole (31j): its box is its own shape for the phone's width, but never more than a
 *  page picture's share of the screen; the picture is drawn whole inside it, and `side` is the room left at each side, where
 *  the box is shorter than the picture's shape for the width. `most`: a smaller share, for a page that must fit one screen
 *  under it (KWAZO Pro, 21e-ii). */
export function wholeTopFit(width: number, screenHeight: number, shape: { width: number; height: number }, most = PICTURE_TOP_MOST): { height: number; side: number } {
  const height = Math.round(Math.min(width * (shape.height / shape.width), screenHeight * most));
  const drawn = Math.min(width, (height * shape.width) / shape.height);
  return { height, side: Math.max(0, Math.round((width - drawn) / 2)) };
}

/** The least height a whole picture is drawn at, however little room is left: a wide screen still shows the person. */
export const WHOLE_PICTURE_LEAST = 160;

/** How tall a whole picture is drawn under a page's top buttons (an exercise's own picture, 62a): its own shape for the
 *  phone's width, but the picture and the space above it never more than a page picture's share of the screen, and
 *  never under the least. The picture is fitted whole inside it, never cut. */
export function wholePictureHeight(width: number, screenHeight: number, picture: { width: number; height: number }, above: number): number {
  const own = (width * picture.height) / picture.width;
  const room = screenHeight * PICTURE_TOP_MOST - above;
  return Math.round(Math.max(WHOLE_PICTURE_LEAST, Math.min(own, room)));
}

/** The most of the screen's height an exercise's own picture or clip takes at the top of a workout (62b): measured on
 *  Kd's phone (432 × 960), the count, its target and weight, Next up and Set done all stay in view under it. */
export const WORKOUT_PICTURE_SHARE = 0.29;

/** How tall an exercise's own picture or clip is drawn at the top of a workout: its own shape for the phone's width, but
 *  never more than its share of the screen, and never under the least unless its own shape is smaller. Fitted whole. */
export function workoutPictureHeight(width: number, screenHeight: number, picture: { width: number; height: number }): number {
  const own = (width * picture.height) / picture.width;
  return Math.round(Math.min(own, Math.max(WHOLE_PICTURE_LEAST, screenHeight * WORKOUT_PICTURE_SHARE)));
}

/** The tallest an event's poster is drawn, before the share of the screen it may take. */
export const POSTER_TALLEST = 420;

/** How tall an event's poster box is in a card this wide: its own shape, but never past the tallest or a page
 *  picture's share of the screen. With the width not known yet, the most it could be. */
export function posterHeight(cardWidth: number | null, poster: { width: number; height: number }, screenHeight: number): number {
  const most = Math.min(POSTER_TALLEST, screenHeight * PICTURE_TOP_MOST);
  return Math.round(cardWidth === null ? most : Math.min(most, (cardWidth * poster.height) / poster.width));
}

/** How tall a page or box over the app is. It is drawn behind the phone's bars, so where the window leaves only them out
 *  (older Android) it takes the screen's height; where the app has a share of the screen (split screen), the window's. */
export function modalHeight(screen: number, window: number, bars: number): number {
  return screen - window <= bars ? screen : window;
}

/** How far the phone's own text-size setting may grow the app's words: the boxes are drawn to a size,
 *  and words past this would spill out of them. */
export const MOST_TEXT_GROWTH = 1.3;

/** How far a middle box's insides stand from the screen's sides: the page's edge, then its own padding. */
export const MIDDLE_INSET = sizes.edge * 2;

/** The most of the screen's height the pass's code takes, so its words and Close stay on screen. */
export const PASS_MOST = 0.5;

/** How wide the pass's code is drawn: the sheet's whole width, but never more than its share of the
 *  screen's height (an opened Fold, a phone on its side). */
export function passSide(width: number, screenHeight: number, edge: number): number {
  return Math.round(Math.max(0, Math.min(width - edge * 2, screenHeight * PASS_MOST)));
}

/** The most of the screen's height a receipt in the middle box takes before it scrolls, so its title and Done stay
 *  on screen. */
export const RECEIPT_MOST = 0.6;

/** The most of the screen's height a question in the middle box takes before it scrolls (Report's reasons and its
 *  note), so its title and buttons stay on screen. */
export const ASK_MOST = 0.6;

/** The camera screen (53a, Kd's drawing of 2026-11-26), read from 2 to 3 metres: the count's digits and the reference clip's
 *  tile in the top corners, as drawn on Kd's phone (432 × 960), never taking more of a short or opened phone's height than
 *  they took there, so the person below them stays in view. */
export const CAMERA_DIGITS = 112;
export const CAMERA_TILE = { width: 132, height: 235 } as const;
export function cameraSizes(screenHeight: number): { digits: number; tile: { width: number; height: number } } {
  const digits = Math.round(Math.min(CAMERA_DIGITS, screenHeight * (CAMERA_DIGITS / 960)));
  const tall = Math.round(Math.min(CAMERA_TILE.height, screenHeight * (CAMERA_TILE.height / 960)));
  return { digits, tile: { width: Math.round((tall * CAMERA_TILE.width) / CAMERA_TILE.height), height: tall } };
}

/** Follow along's timer (53b-ii, Kd's drawing of 2026-11-27): "00:30" takes five places where the camera's count takes two,
 *  so its digits are smaller, and "Camera off · Tap to turn on" fits beside them on his phone; on a short or opened phone
 *  never more of its height than on his. */
export const FOLLOW_DIGITS = 72;
export const followDigits = (screenHeight: number): number => Math.round(Math.min(FOLLOW_DIGITS, screenHeight * (FOLLOW_DIGITS / 960)));
