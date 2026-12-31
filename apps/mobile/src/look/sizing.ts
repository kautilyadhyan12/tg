// How the look fits phones of every size (Kd, 2026-10-28: other phones, foldables, the iPhone Duo).
// Pure, so tested alone.
import { sizes } from "./colours";

/** The widest a form is drawn (21h-iii-a): a box from the bottom, the sign-in box, setup's questions, a row of buttons. On a
 *  tablet or an opened folding phone a form stays this wide in the middle, as Google's boxes from the bottom do (640). Wider
 *  than any phone, so a phone's form is as it was. */
export const READABLE_MOST = 640;

/** A form's column: as wide as the page, up to `READABLE_MOST`, in the middle. */
export const READABLE = { width: "100%", maxWidth: READABLE_MOST, alignSelf: "center" } as const;

/** The widest a page's boxes are drawn (21h-iii-a, Kd's click-through: a 640 column left half a tablet empty). On a wide
 *  screen the page uses the screen, its boxes two to four a row (`acrossFor`), with a margin only past this; its own picture
 *  runs edge to edge. Wider than any phone, so a phone's page is as it was. */
export const PAGE_MOST = 1040;

/** A page's column: as wide as the page, up to `PAGE_MOST`, in the middle. */
export const PAGE_COLUMN = { width: "100%", maxWidth: PAGE_MOST, alignSelf: "center" } as const;

/** A whole page's insides, its head and its list, in the column (a page over the app that draws its own, 21h-iii-a). */
export const PAGE_FILL = { flex: 1, width: "100%", maxWidth: PAGE_MOST, alignSelf: "center" } as const;

/** How far a page's boxes stand from the page's sides, and words laid over its picture with them: the page's edge on a phone;
 *  on a wide screen, in line with the column (`most` wide: a page's, or a form's), so a title sits over the boxes it heads. */
export function columnSide(pageWidth: number, most: number = PAGE_MOST): number {
  return Math.max(sizes.edge, (pageWidth - most) / 2 + sizes.edge);
}

/** How many boxes a row of the page holds (21h-iii-a): on a phone, as it always has (`phone`); on a wide screen as many as
 *  fit at `least` points each, never fewer than a phone's and never more than `most`. */
export function acrossFor(pageWidth: number, phone: number, least: number, most: number): number {
  if (!(pageWidth > READABLE_MOST)) return phone;
  const inside = Math.min(pageWidth, PAGE_MOST) - sizes.edge * 2;
  const fit = Math.floor((inside + sizes.gap) / (least + sizes.gap));
  return Math.max(phone, Math.min(most, fit));
}

/** How much of what the phone keeps clear at a side (its camera's hole on a phone-shaped big screen, the opened iPhone Duo's
 *  clock) the page still keeps clear itself: none where the column's own margin is already wider, so the page's colour and
 *  picture run to the screen's edge there (21h-iii-a: a black band ran down a tablet's side). */
export function sideKept(windowWidth: number, inset: number): number {
  if (!(inset > 0)) return 0;
  const margin = Math.max(0, (windowWidth - PAGE_MOST) / 2);
  return margin >= inset + sizes.edge ? 0 : inset;
}

/** The Dashboard's Today (43h, as drawn on Kd's phone, 432 wide): the plate `PLATE` wide, a fine line, and three rows beside
 *  it, each a picture and its number. On a narrower phone the rows' pictures and the gaps are smaller, so a number like
 *  "12,345" or "1h 31m" keeps its room at the phone's text size; where even that is too little, the rows go under the plate. */
export const TODAY = { plate: 156, rows: 208, number: 19, widest: 3.6 } as const;
export function todayShape(pageWidth: number, fontScale: number): { under: boolean; picture: number; gap: number; beside: number } {
  const inside = Math.min(pageWidth, PAGE_MOST) - sizes.edge * 2;
  const words = TODAY.number * TODAY.widest * Math.min(Math.max(fontScale, 1), MOST_TEXT_GROWTH);
  const drawn = { picture: 66, gap: 14, beside: 17 };
  const small = { picture: 44, gap: 10, beside: 10 };
  const fits = (s: typeof drawn) => inside - TODAY.plate - 1 - s.beside * 2 - s.picture - s.gap >= words;
  if (fits(drawn)) return { under: false, ...drawn };
  if (fits(small)) return { under: false, ...small };
  return { under: true, ...drawn };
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

/** The least share of a page's own picture its band may show drawn across a wide screen (21h-iii-a); under it the picture
 *  stands whole at the band's right instead (`pictureTopSplit`). */
export const PICTURE_TOP_LEAST_SHOWN = 0.6;

/** On a wide screen, how wide a page's own picture is drawn standing whole at the right of its band (21h-iii-a, Kd: pictures
 *  cut, pictures in a box): where drawn across the screen its band would show under `PICTURE_TOP_LEAST_SHOWN` of it (the
 *  camera page's squat showed the top of a head, an exercise's photo a chest). The page's colour runs from the left under the
 *  page's words, into the picture. Null where it runs edge to edge, as on every phone. `tall` is the picture's own shape for
 *  the width, `band` how much of it a phone shows. */
export function pictureTopSplit(width: number, screenHeight: number, tall: number, band: number): number | null {
  if (!(width > READABLE_MOST) || !(tall > 0)) return null;
  const bandHeight = pictureTopHeight(width, screenHeight, band);
  if (bandHeight / (width * tall) >= PICTURE_TOP_LEAST_SHOWN) return null;
  return Math.round(Math.min(width, bandHeight / tall));
}

/** The top of a page inside the Gym tab is one line (Kd at 44a's click-through, 2026-12-23: "that symbol then the texts and
 *  the logo on right all need to be in single line"): the Back button, the place's name over the page's title, and the page's
 *  sticker on its shelf. `BACK_TOP`: Back's gap under the phone's clock; `TOP_ROW`: the line's height, more with the largest
 *  text; `SHELF`: the shelf under it. */
export const BACK_TOP = 16;
export const TOP_ROW = 76;
export const SHELF = 9;
/** How tall that top is under a clock strip `clock` tall. */
export const stickerTopHeight = (clock: number): number => Math.round(clock + TOP_ROW + SHELF);

/** The widest a page's sticker is drawn in the line, so the title keeps its room. */
export const STICKER_WIDEST = 132;

/** How a page's sticker stands on its shelf: its picture's side, and how far the picture's right and foot lie from the
 *  top's, so that the sticker itself stands on the shelf 12 from the side, whatever empty room its picture has. */
export function stickerOnShelf(stands: { width: number; height: number; right: number; foot: number }): { side: number; right: number; bottom: number; wide: number } {
  const side = Math.round(Math.min((TOP_ROW - 2) / stands.height, STICKER_WIDEST / stands.width));
  return { side, right: Math.round(12 - stands.right * side), bottom: Math.round(SHELF - 2 - stands.foot * side), wide: Math.round(stands.width * side) };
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

/** How far down a whole picture starts so that what is at its very top (the Dashboard's face) is clear of the phone's clock
 *  and battery (Kd, 2026-12-21: "fce is geting cuted by the battery"): nearly all of the phone's own strip, whose icons
 *  end a little above its foot. 0 on a phone with no strip. */
export function underClock(strip: number): number {
  return Math.max(0, Math.round(strip - 8));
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

/** Room an iPad's own three buttons need at the top left of a window, measured on iPadOS 27.2: they reach 77 points down once
 *  pressed, and a page's ✕ began at 45. */
export const IPAD_BUTTONS = 32;

/** How much lower a page's top stands: an iPad opens the iPhone app in a window of its own, narrower than its screen, and
 *  draws the window's buttons over the place of a page's ✕, so pressing ✕ opened them and the page never closed (41p). None
 *  on an iPhone, nor where the iPad shows the app alone, which has no such buttons. */
export function ipadButtons(system: string | undefined, window: number, screen: number): number {
  return system === "iPadOS" && window < screen ? IPAD_BUTTONS : 0;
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

/** The pass's badge (44a, as drawn on Kd's phone, 432 × 960): how far down the screen it hangs on its strap, less on a
 *  short phone so its words stay on screen, and the white it keeps each side of the code. */
export const BADGE_HANGS = 168;
export const BADGE_SIDE = 16;
export function badgeHangs(screenHeight: number): number {
  return Math.round(Math.max(110, Math.min(BADGE_HANGS, screenHeight * (BADGE_HANGS / 960))));
}

/** The most of the screen's height a receipt in the middle box takes before it scrolls, so its title and Done stay
 *  on screen. */
export const RECEIPT_MOST = 0.6;

/** The most of the screen's height a question in the middle box takes before it scrolls (Report's reasons and its
 *  note), so its title and buttons stay on screen. */
export const ASK_MOST = 0.6;

/** The camera screen (53a; its look 53p, Kd's drawing of 2026-12-24), read from 2 to 3 metres: the count's numerals and the
 *  reference clip in the top corners, as drawn on Kd's phone (432 × 960), never taking more of a short or opened phone's
 *  height than they took there, so the person below them stays in view. The clip keeps its own shape (9 by 16), so none of it
 *  is cut. `laneFoot`: how far over the bar at the foot the torch's lane ends, clear of the one line that is said there. */
export const CAMERA_DIGITS = 112;
export const CAMERA_TILE = { width: 108, height: 192 } as const;
export const CAMERA_LANE_FOOT = 236;
export function cameraSizes(screenHeight: number): { digits: number; tile: { width: number; height: number }; laneFoot: number } {
  const digits = Math.round(Math.min(CAMERA_DIGITS, screenHeight * (CAMERA_DIGITS / 960)));
  const tall = Math.round(Math.min(CAMERA_TILE.height, screenHeight * (CAMERA_TILE.height / 960)));
  return { digits, tile: { width: Math.round((tall * CAMERA_TILE.width) / CAMERA_TILE.height), height: tall }, laneFoot: Math.round(Math.min(CAMERA_LANE_FOOT, screenHeight * (CAMERA_LANE_FOOT / 960))) };
}

/** Whether the camera screen is on a phone lying on its side (53q-i): wider than tall, shorter than Android's own line for a big
 *  screen (a tablet or an opened folding phone keeps the upright look, which has the height it needs), and wide enough for the
 *  count, the person and the clip beside each other (a share of split screen is not). */
export const SIDE_TALLEST = 600;
export const SIDE_LEAST_WIDE = 560;
export const lyingOnSide = (screen: { width: number; height: number }): boolean => screen.width > screen.height && screen.height < SIDE_TALLEST && screen.width >= SIDE_LEAST_WIDE;

/** The camera screen with the phone on its side, as drawn (53q-i, 914 × 411), less on a shorter phone: the count's numerals; the
 *  clip in its own shape, a wide one or a tall one, so none of it is cut; and the room at each side that the words at the foot and
 *  the bar leave free, for the count and its lane at the left and the clip and the set's name at the right, as much at both so that
 *  they stand in the middle. */
export const CAMERA_SIDE = { digits: 74, wide: { width: 166, height: 94 }, tall: { width: 76, height: 135 }, beside: 184, foot: 540 } as const;
export function cameraSideSizes(screen: { width: number; height: number }, clip: { width: number; height: number } | null): { digits: number; tile: { width: number; height: number }; beside: number } {
  const share = Math.min(1, screen.height / 411);
  const drawn = clip !== null && clip.width > clip.height ? CAMERA_SIDE.wide : CAMERA_SIDE.tall;
  return {
    digits: Math.round(CAMERA_SIDE.digits * share),
    tile: { width: Math.round(drawn.width * share), height: Math.round(drawn.height * share) },
    beside: Math.round(Math.max(CAMERA_SIDE.beside * share, (screen.width - CAMERA_SIDE.foot) / 2)),
  };
}

/** How wide the camera clip's tab is ("Follow along" under it): the clip's own width, or as much wider as keeps its words from
 *  being drawn smaller than 12 points, and larger than that at the phone's larger text sizes. The words are 6.16 of their
 *  size wide (Inter Bold, read from the font's file); the arrow and the room beside them take 26. */
export const FOLLOW_TAB = { words: 6.17, least: 12, beside: 26 } as const;
export function followTabWide(clip: number, fontScale: number): number {
  const growth = Math.max(1, Math.min(fontScale, MOST_TEXT_GROWTH) / 1.15);
  return Math.max(clip, Math.ceil(FOLLOW_TAB.words * FOLLOW_TAB.least * growth) + FOLLOW_TAB.beside);
}

/** The carved numerals' own measures (Cinzel ExtraBold, read from the font's file), shares of the size they are set in: how
 *  tall a digit stands, the room over and under the line it stands on, and how wide the widest digit and a ":" are. */
export const CARVED = { tall: 0.714, ascent: 0.976, descent: 0.372, digit: 0.672, colon: 0.236 } as const;
/** The size that draws `text` in carved numerals `tall` points high, or as high as `room` points across let them be. Every digit
 *  is given the widest one's room, so the numerals keep their size while the count has as many places (59 seconds to 1:00 has
 *  one more, and a colon). */
export function carvedSize(text: string, tall: number, room: number): number {
  const across = Array.from(text).reduce((sum, ch) => sum + (ch === ":" ? CARVED.colon : CARVED.digit), 0);
  return Math.max(1, Math.floor(Math.min(tall / CARVED.tall, across > 0 ? room / across : Infinity)));
}

/** Follow along's timer (53b-ii, Kd's drawing of 2026-11-27): "00:30" takes five places where the camera's count takes two,
 *  so its digits are smaller, and "Camera off · Tap to turn on" fits beside them on his phone; on a short or opened phone
 *  never more of its height than on his. */
export const FOLLOW_DIGITS = 72;
export const followDigits = (screenHeight: number): number => Math.round(Math.min(FOLLOW_DIGITS, screenHeight * (FOLLOW_DIGITS / 960)));

/** Follow along and a rest with the phone on its side (53q-ii, as drawn on Kd's phone, 960 × 432): the timer's digits, bigger than the
 *  phone's height would give them upright, since nothing stands over or under them; and how wide the words and buttons stand at the left
 *  of the clip. Less on a shorter or a narrower phone. */
export const BESIDE_CLIP = { digits: 84, panel: 336, height: 432, share: 0.44 } as const;
export const besideClip = (screen: { width: number; height: number }): { digits: number; panel: number } => ({
  digits: Math.round(BESIDE_CLIP.digits * Math.min(1, screen.height / BESIDE_CLIP.height)),
  panel: Math.round(Math.min(BESIDE_CLIP.panel, screen.width * BESIDE_CLIP.share)),
});

/** How wide a thing for sale stands on its shelf (44b, as drawn on Kd's phone), less on a narrower phone so the words beside
 *  it keep their room; and how wide it stands alone on its own page. */
export const SHOP_THING = { shelf: 168, alone: 290, tall: 152 / 200 } as const;
export function shopThingWide(pageWidth: number, alone = false): number {
  const inside = Math.min(pageWidth, PAGE_MOST) - sizes.edge * 2;
  return Math.round(alone ? Math.min(SHOP_THING.alone, inside * 0.74) : Math.min(SHOP_THING.shelf, inside * 0.42));
}

/** The size a price is printed in on a thing for sale: the carved font's own widths (read from its file; a letter as its
 *  widest, so never too wide), as large as `most`, less where a long price would run off the thing. */
export function printedSize(text: string, most: number, room: number): number {
  const across = Array.from(text).reduce((sum, ch) => sum + (/[0-9]/.test(ch) ? CARVED.digit : /[.,'’\s]/.test(ch) ? 0.26 : /[A-Z]/.test(ch) ? 0.96 : 0.75), 0);
  return across > 0 ? Math.min(most, room / across) : most;
}

/** A name printed on a thing for sale, cut with "…" past what fits there. */
export const printedName = (name: string, most: number): string => {
  const letters = Array.from(name.trim());
  return letters.length <= most ? letters.join("") : `${letters.slice(0, most - 1).join("").trimEnd()}…`;
};
