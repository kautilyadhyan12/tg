// Behind the phone's clock and battery once a page has moved (ROADMAP Stage 5 item 41b-ii). A page runs from the very top
// of the phone, its own picture under the clock; scrolled, its boxes and words slid under the clock and battery and both
// were printed over each other (every iPhone's pictures, and Android's the same). As an iPhone's own bars do, the page's
// own colour comes in behind them as soon as the page moves, and is gone again at the top, where the picture still runs
// edge to edge. Coming in only once the picture had gone was too late: the picture's own title, at its foot, sat under the
// clock first (the iPhone walk's My Workout, 41b-ii).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours, sizes } from "./colours";
import { Txt } from "./Txt";

/** How much of something shows, from 0 to 1 in tenths, when a page is scrolled `y`: none while `foot`, how far down the
 *  page what it waits for reaches, is still under the strip's foot (`height` down the phone); all of it once that foot has
 *  reached it, coming in over the strip's own height before that. With `foot` 0 (nothing to wait for) it comes in over
 *  the page's first `sizes.edge` of scrolling: the strip's ground. With the picture's foot: a bar's title, which comes as the
 *  picture's own title goes under the bar. */
export function stripShown(y: number, foot: number, height: number): number {
  if (height <= 0 || !Number.isFinite(y)) return 0;
  const full = Math.max(foot - height, sizes.edge);
  const from = Math.max(0, full - height);
  if (y <= from) return 0;
  if (y >= full) return 1;
  return Math.round(((y - from) / (full - from)) * 10) / 10;
}

interface TopStrip {
  /** Told each scroll, with how far the page is scrolled. */
  scrolled: (y: number) => void;
  /** The scroller's own `onScroll`, where nothing else listens (with `scrollEventThrottle` {@link STRIP_THROTTLE}). */
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** For a bar's title: the `onLayout` of the page's own picture at the top of the scroller, how far down it reaches. */
  measure: (e: LayoutChangeEvent) => void;
  /** Drawn after the scroller, under anything held at the page's top (its ✕, its back, its bar). */
  strip: ReactNode;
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

interface Shown {
  ground: number;
  title: number;
}

/** For one scrolling page: what to tell the strip, and the strip itself. Only the strip is drawn again as it comes in. */
export function useTopStrip(bar?: StripBar): TopStrip {
  const insets = useSafeAreaInsets();
  const at = useRef({ y: 0, foot: 0 });
  const tell = useRef<(shown: Shown) => void>(() => undefined);
  // Where there is no clock bar and no button held, there is nothing to cover.
  const height = insets.top <= 0 && bar === undefined ? 0 : insets.top + (bar === undefined ? 0 : bar.above + sizes.press + bar.under);
  const again = useCallback(() => {
    const { y, foot } = at.current;
    tell.current({ ground: stripShown(y, 0, height), title: stripShown(y, foot, height) });
  }, [height]);
  const scrolled = useCallback(
    (y: number) => {
      at.current.y = y;
      again();
    },
    [again],
  );
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrolled(e.nativeEvent.contentOffset.y);
    },
    [scrolled],
  );
  const measure = useCallback(
    (e: LayoutChangeEvent) => {
      at.current.foot = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
      again();
    },
    [again],
  );
  // The bar's title row, held as plain values so a page drawn again with the same bar keeps the same strip.
  const rowTop = bar === undefined ? 0 : insets.top + bar.above;
  const title = bar?.title;
  const align = bar?.align ?? "start";
  const left = bar?.left ?? 0;
  const right = bar?.right ?? 0;
  const strip = useMemo(
    () => <Strip tell={tell} height={height} row={title === undefined ? null : { top: rowTop, title, align, left, right }} />,
    [height, rowTop, title, align, left, right],
  );
  return { scrolled, onScroll, measure, strip };
}

interface Row {
  top: number;
  title: string;
  align: StripBar["align"];
  left: number;
  right: number;
}

function Strip({ tell, height, row }: { tell: RefObject<(shown: Shown) => void>; height: number; row: Row | null }) {
  const [ground, setGround] = useState(0);
  const [titleShown, setTitleShown] = useState(0);
  useEffect(() => {
    tell.current = (shown) => {
      setGround(shown.ground);
      setTitleShown(shown.title);
    };
    return () => {
      tell.current = () => undefined;
    };
  }, [tell]);
  if (height <= 0) return null;
  return (
    <View testID="top-strip" pointerEvents="none" aria-hidden style={[styles.strip, row === null ? null : styles.bar, { height, opacity: ground }]}>
      {row === null ? null : (
        <View
          testID="top-strip-title"
          style={[styles.row, { top: row.top, left: row.left, right: row.right, alignItems: row.align === "centre" ? "center" : "flex-start", opacity: titleShown }]}
        >
          <Txt kind="h3" numberOfLines={1}>
            {row.title}
          </Txt>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colours.page },
  // As the gym pages' bars: a line under it; its title on the held button's own row, level with it.
  bar: { borderBottomWidth: 1, borderBottomColor: colours.lineStrong },
  row: { position: "absolute", height: sizes.press, justifyContent: "center" },
});
