// Behind the phone's clock and battery once a page has moved (ROADMAP Stage 5 item 41b-ii). A page runs from the very top
// of the phone, its own picture under the clock; scrolled, its boxes and words slid under the clock and battery and both
// were printed over each other (every iPhone's pictures, and Android's the same). The page's own colour comes in behind
// them, and is gone again at the top, where the picture still runs edge to edge.
//
// When it comes (21j, Kd 2026-12-13: "whenver i scroll even a little bit ... somekind of black thing appear in top"): never
// over the picture. The picture slides up under the clock with a soft shade behind the clock; its words and buttons fade
// as they near the clock, so nothing is printed over it; and the page's colour comes over the last of the picture's foot,
// where every page picture already runs into the page's black. A page with no picture has it over its first 16 points,
// as before: there it is the page's colour over the page's colour.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clockShade, colours, sizes } from "./colours";
import { Txt } from "./Txt";

/** How far, in points, the page's colour comes over a picture's foot before the foot reaches the strip's: a page picture
 *  darkens toward the page's black over its foot (`pictureFadeUnderWords` from its last fifth, `pictureFadeLight` from its
 *  last seventh), so it comes over what is already dark. A picture whose own black is shorter says so
 *  ({@link useStripBlackFoot}), and it comes over that alone. A bar's title takes the second half, once the picture's own
 *  title has gone. */
export const STRIP_COMES = 40;
/** The least it comes over, however short a picture's own black: never at once. */
const STRIP_COMES_LEAST = 12;
/** How far, at most, a picture's words and buttons take to fade as they near the clock; those that rest nearer the clock
 *  than this fade over what is left. */
export const WORDS_FADE = 24;
/** How far down the soft shade behind the clock runs past the clock's foot. */
const SHADE_BELOW = 40;

const tenths = (share: number) => Math.round(Math.max(0, Math.min(1, share)) * 10) / 10;

/** How much of something shows, from 0 to 1 in tenths, when a page is scrolled `y`: none while `foot`, how far down the
 *  page what it waits for reaches, is more than `over` below the strip's foot (`height` down the phone); all of it once
 *  that foot has reached the strip's; coming in over the `over` points before. With `foot` 0 (no picture) it comes in over
 *  the page's first `sizes.edge` of scrolling. */
export function stripShown(y: number, foot: number, height: number, over = height): number {
  if (height <= 0 || !Number.isFinite(y)) return 0;
  const full = Math.max(foot - height, sizes.edge);
  const from = Math.max(0, full - over);
  if (y <= from) return 0;
  if (y >= full) return 1;
  return tenths((y - from) / (full - from));
}

/** What the strip shows at a scroll `y`, for a page whose picture reaches `foot` down it (0: no picture), under a strip
 *  `height` tall whose first `clock` is the phone's own clock and battery; the page's colour comes over the picture's last
 *  `over` points. `ground`: the page's colour; `title`: a bar's title; `shade`: the soft shade behind the clock while the
 *  picture is under it. */
export function stripNow(y: number, foot: number, height: number, clock: number, over = STRIP_COMES): { ground: number; title: number; shade: number } {
  if (foot <= 0) return { ground: stripShown(y, 0, height), title: stripShown(y, 0, height), shade: 0 };
  const comes = Math.max(STRIP_COMES_LEAST, Math.min(STRIP_COMES, over));
  const ground = stripShown(y, foot, height, comes);
  const title = stripShown(y, foot, height, comes / 2);
  const shade = clock <= 0 || !Number.isFinite(y) ? 0 : tenths(Math.min(1, y / clock) * (1 - ground));
  return { ground, title, shade };
}

/** How much of a picture's words or button shows, from 0 to 1 in tenths, when the page is scrolled `y`: `at` is how far
 *  down the page its top rests. It is gone before it reaches the strip's foot (`edge`), or, for what rests beside the
 *  page's held ✕ or Back (above the bar's foot), before it reaches the clock's foot (`clock`); it fades over the
 *  {@link WORDS_FADE} points before, or over the room it rests in where that is less. */
export function wordsShown(y: number, at: number, clock: number, edge: number): number {
  if (!Number.isFinite(y)) return 1;
  const limit = at >= edge + WORDS_FADE / 2 ? edge : clock;
  const room = at - limit;
  if (room <= 0) return 1;
  return tenths((at - y - limit) / Math.min(WORDS_FADE, room));
}

/** Below this much shown, a picture's button takes no press: it is nearly gone under the phone's clock, where a finger
 *  that pulls down the phone's own notifications would otherwise press it (21j's worst thing). */
export const PRESSED_FROM = 0.5;

/** The page's scroll, told to what lies on its picture. */
interface StripScroll {
  clock: number;
  edge: number;
  y: () => number;
  /** Where the page's picture starts, down the page. */
  top: () => number;
  /** Tells `heard` each scroll and each measure; gives back how to stop. */
  listen: (heard: () => void) => () => void;
  /** Tells every listener again: something on the picture has moved. */
  again: () => void;
  /** How many points of the picture's foot its own fade has made the page's black. */
  blackFoot: (points: number) => void;
}

const Scroll = createContext<StripScroll | null>(null);

interface TopStrip {
  /** Told each scroll, with how far the page is scrolled. */
  scrolled: (y: number) => void;
  /** The scroller's own `onScroll`, where nothing else listens (with `scrollEventThrottle` {@link STRIP_THROTTLE}). */
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** The `onLayout` of the page's own picture at the top of the scroller: how far down it reaches. {@link StripPicture}
   *  is the picture's frame that tells it. */
  measure: (e: LayoutChangeEvent, covered?: number) => void;
  /** Drawn after the scroller, under anything held at the page's top (its ✕, its back, its bar). */
  strip: ReactNode;
  scroll: StripScroll;
}

/** How often, in milliseconds, a page that draws the strip hears its scroll. */
export const STRIP_THROTTLE = 32;

/** A page whose ✕ or Back stays where it is while the page scrolls: the strip reaches under it, a bar holding the page's
 *  title beside it, so the button never lies on the boxes (as the gym pages' own bars, Leaderboard's). */
export interface StripBar {
  /** The held button's gap under the phone's clock, and the bar's under the button: the bar reaches the button's
   *  `sizes.press` and both gaps under the clock. */
  above: number;
  under: number;
  /** The title, level with the button on its row, at every size of the phone's text (41b-ii's round one, L3). */
  title: string;
  /** "centre" as a page opened over a tab names itself in its own bar; "start", beside Back, as the gym pages' bars. */
  align: "centre" | "start";
  /** Room kept clear at the bar's sides for the buttons held there. */
  left: number;
  right: number;
}

/** For one scrolling page: what to tell the strip, and the strip itself. Only the strip, and what fades on the picture,
 *  is drawn again as the page scrolls. */
export function useTopStrip(bar?: StripBar): TopStrip {
  const insets = useSafeAreaInsets();
  const at = useRef({ y: 0, foot: 0, top: 0, black: STRIP_COMES });
  const heard = useRef(new Set<() => void>());
  const clock = Math.max(0, insets.top);
  // Where there is no clock bar and no button held, there is nothing to cover.
  const height = clock <= 0 && bar === undefined ? 0 : clock + (bar === undefined ? 0 : bar.above + sizes.press + bar.under);
  const tellAll = useCallback(() => {
    for (const one of heard.current) one();
  }, []);
  const scrolled = useCallback(
    (y: number) => {
      at.current.y = y;
      tellAll();
    },
    [tellAll],
  );
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrolled(e.nativeEvent.contentOffset.y);
    },
    [scrolled],
  );
  const measure = useCallback(
    (e: LayoutChangeEvent, covered = 0) => {
      at.current.top = e.nativeEvent.layout.y;
      at.current.foot = e.nativeEvent.layout.y + Math.max(0, e.nativeEvent.layout.height - covered);
      tellAll();
    },
    [tellAll],
  );
  const scroll = useMemo<StripScroll>(
    () => ({
      clock,
      edge: height,
      y: () => at.current.y,
      top: () => at.current.top,
      listen: (one) => {
        heard.current.add(one);
        return () => {
          heard.current.delete(one);
        };
      },
      again: tellAll,
      blackFoot: (points) => {
        at.current.black = points;
        tellAll();
      },
    }),
    [clock, height, tellAll],
  );
  const shown = useCallback(() => stripNow(at.current.y, at.current.foot, height, clock, at.current.black), [height, clock]);
  // The bar's title row, held as plain values so a page drawn again with the same bar keeps the same strip.
  const rowTop = bar === undefined ? 0 : clock + bar.above;
  const title = bar?.title;
  const align = bar?.align ?? "start";
  const left = bar?.left ?? 0;
  const right = bar?.right ?? 0;
  const strip = useMemo(
    () => <Strip scroll={scroll} shown={shown} height={height} clock={clock} row={title === undefined ? null : { top: rowTop, title, align, left, right }} />,
    [scroll, shown, height, clock, rowTop, title, align, left, right],
  );
  return { scrolled, onScroll, measure, strip, scroll };
}

/** The frame round a page's own picture at the top of its scroller: it tells the strip how far down the picture reaches,
 *  and what lies on the picture ({@link FadesAtTop}) how far the page is scrolled. `covered`: how much of the picture's foot
 *  the page's own boxes lie over (the Gym tab's card, 44a): the strip counts the picture's foot from there, so a box never
 *  slides under the phone's clock bare. */
export function StripPicture({ strip, covered = 0, style, testID, children }: { strip: TopStrip; covered?: number; style?: StyleProp<ViewStyle>; testID?: string; children: ReactNode }) {
  return (
    <Scroll.Provider value={strip.scroll}>
      <View
        testID={testID}
        style={style}
        onLayout={(e) => {
          strip.measure(e, covered);
        }}
      >
        {children}
      </View>
    </Scroll.Provider>
  );
}

/** Said by a page's own picture whose fade makes only its last `points` the page's black (a workout's own picture, an
 *  exercise's): the page's colour comes over those alone, never over the picture's own ground (21j's round one, L2). */
export function useStripBlackFoot(points: number) {
  const scroll = useContext(Scroll);
  useEffect(() => {
    scroll?.blackFoot(points);
    // Gone (a workout's next exercise drawn with a page picture), the page's colour comes over the usual 40 again.
    return () => {
      scroll?.blackFoot(STRIP_COMES);
    };
  }, [scroll, points]);
}

/** A group laid out on a page's own picture, its lines each fading on its own as it nears the clock: a hero's title first,
 *  its tabs, lower, only when they reach it. Each {@link FadesAtTop} inside is measured from the picture's top through it. */
export function OnPicture({ style, testID, children }: { style?: StyleProp<ViewStyle>; testID?: string; children: ReactNode }) {
  const scroll = useContext(Scroll);
  const at = useRef(0);
  const inside = useMemo<StripScroll | null>(() => (scroll === null ? null : { ...scroll, top: () => scroll.top() + at.current }), [scroll]);
  return (
    <Scroll.Provider value={inside}>
      <View
        testID={testID}
        style={style}
        pointerEvents="box-none"
        onLayout={(e) => {
          at.current = e.nativeEvent.layout.y;
          scroll?.again();
        }}
      >
        {children}
      </View>
    </Scroll.Provider>
  );
}

/** Words or a button lying on a page's own picture near where it scrolls under the phone's clock: they fade as they near
 *  it and take no press once nearly gone. Placed by `style` as the View it replaces; outside a {@link StripPicture} (a
 *  picture that never scrolls) it is that View. */
export function FadesAtTop({ style, testID, children }: { style?: StyleProp<ViewStyle>; testID?: string; children: ReactNode }) {
  const scroll = useContext(Scroll);
  const rest = useRef<number | null>(null);
  const [shown, setShown] = useState(1);
  useEffect(() => {
    if (scroll === null) return undefined;
    const again = () => {
      if (rest.current !== null) setShown(wordsShown(scroll.y(), scroll.top() + rest.current, scroll.clock, scroll.edge));
    };
    again();
    return scroll.listen(again);
  }, [scroll]);
  if (scroll === null) {
    return (
      <View testID={testID} style={style}>
        {children}
      </View>
    );
  }
  return (
    <View
      testID={testID}
      style={[style, { opacity: shown }]}
      pointerEvents={shown < PRESSED_FROM ? "none" : "box-none"}
      onLayout={(e) => {
        rest.current = e.nativeEvent.layout.y;
        setShown(wordsShown(scroll.y(), scroll.top() + rest.current, scroll.clock, scroll.edge));
      }}
    >
      {children}
    </View>
  );
}

interface Row {
  top: number;
  title: string;
  align: StripBar["align"];
  left: number;
  right: number;
}

type Shown = ReturnType<typeof stripNow>;

function Strip({ scroll, shown, height, clock, row }: { scroll: StripScroll; shown: () => Shown; height: number; clock: number; row: Row | null }) {
  const [now, setNow] = useState<Shown>(shown);
  useEffect(() => {
    const again = () => {
      const next = shown();
      setNow((was) => (was.ground === next.ground && was.title === next.title && was.shade === next.shade ? was : next));
    };
    again();
    return scroll.listen(again);
  }, [scroll, shown]);
  if (height <= 0) return null;
  return (
    <>
      {clock <= 0 ? null : (
        <View
          testID="top-shade"
          pointerEvents="none"
          aria-hidden
          style={[styles.shade, { height: clock + SHADE_BELOW, opacity: now.shade, experimental_backgroundImage: clockShade(clock, SHADE_BELOW) }]}
        />
      )}
      <View testID="top-strip" pointerEvents="none" aria-hidden style={[styles.strip, row === null ? null : styles.bar, { height, opacity: now.ground }]}>
        {row === null ? null : (
          <View
            testID="top-strip-title"
            style={[styles.row, { top: row.top, left: row.left, right: row.right, alignItems: row.align === "centre" ? "center" : "flex-start", opacity: now.title }]}
          >
            <Txt kind="h3" numberOfLines={1}>
              {row.title}
            </Txt>
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  shade: { position: "absolute", top: 0, left: 0, right: 0 },
  strip: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colours.page },
  // As the gym pages' bars: a line under it; its title on the held button's own row, level with it.
  bar: { borderBottomWidth: 1, borderBottomColor: colours.lineStrong },
  row: { position: "absolute", height: sizes.press, justifyContent: "center" },
});
