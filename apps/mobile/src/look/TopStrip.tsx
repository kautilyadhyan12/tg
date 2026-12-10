// Behind the phone's clock and battery once a page has moved (ROADMAP Stage 5 item 41b-ii). A page runs from the very top
// of the phone, its own picture under the clock; scrolled, its boxes and words slid under the clock and battery and both
// were printed over each other (every iPhone's pictures, and Android's the same). The page's own colour now comes in behind
// them as the page's picture leaves, and is gone again at the top: the picture still runs edge to edge there.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours, sizes } from "./colours";
import { Txt } from "./Txt";

/** How much of the strip shows, from 0 to 1 in tenths, when a page is scrolled `y`. `foot`: how far down the page its own
 *  picture reaches (0 for a page with none, whose first box starts clear of the clock, `sizes.edge` under it). `top`: how
 *  tall the phone's clock and battery are. None while the picture still runs under the clock; all of it once the picture's
 *  foot, or the first box, reaches the clock's foot; coming in over the strip's own height before that. */
export function stripShown(y: number, foot: number, top: number): number {
  if (top <= 0 || !Number.isFinite(y)) return 0;
  const full = Math.max(foot - top, sizes.edge);
  const from = Math.max(0, full - top);
  if (y <= from) return 0;
  if (y >= full) return 1;
  return Math.round(((y - from) / (full - from)) * 10) / 10;
}

interface TopStrip {
  /** Told each scroll, with how far the page is scrolled. */
  scrolled: (y: number) => void;
  /** The scroller's own `onScroll`, where nothing else listens (with `scrollEventThrottle` {@link STRIP_THROTTLE}). */
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** The `onLayout` of the page's own top, its picture or drawing at the top of the scroller: how far down it reaches. */
  measure: (e: LayoutChangeEvent) => void;
  /** Drawn after the scroller, under anything held at the page's top (its ✕, its back, its bar). */
  strip: ReactNode;
}

/** How often, in milliseconds, a page that draws the strip hears its scroll. */
export const STRIP_THROTTLE = 32;

/** A page whose ✕ or Back stays where it is while the page scrolls: the strip reaches under it, a bar holding the page's
 *  title beside it, so the button never lies on the boxes (as the gym pages' own bars, Leaderboard's). */
export interface StripBar {
  /** How far under the phone's clock the bar reaches: the button's gap above it, the button, a gap under it. */
  below: number;
  title: string;
  /** Room kept clear at the bar's sides for the buttons held there. */
  left: number;
  right: number;
}

/** For one scrolling page: what to tell the strip, and the strip itself. Only the strip is drawn again as it comes in. */
export function useTopStrip(bar?: StripBar): TopStrip {
  const insets = useSafeAreaInsets();
  const at = useRef({ y: 0, foot: 0 });
  const tell = useRef<(shown: number) => void>(() => undefined);
  // Where there is no clock bar and no button held, there is nothing to cover.
  const top = insets.top <= 0 && bar === undefined ? 0 : insets.top + (bar?.below ?? 0);
  const again = useCallback(() => {
    tell.current(stripShown(at.current.y, at.current.foot, top));
  }, [top]);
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
  const title = bar?.title;
  const left = bar?.left ?? 0;
  const right = bar?.right ?? 0;
  const strip = useMemo(() => <Strip tell={tell} top={top} title={title} left={left} right={right} />, [top, title, left, right]);
  return { scrolled, onScroll, measure, strip };
}

function Strip({ tell, top, title, left, right }: { tell: RefObject<(shown: number) => void>; top: number; title: string | undefined; left: number; right: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    tell.current = setShown;
    return () => {
      tell.current = () => undefined;
    };
  }, [tell]);
  if (top <= 0) return null;
  return (
    <View testID="top-strip" pointerEvents="none" aria-hidden style={[styles.strip, title === undefined ? null : [styles.bar, { paddingLeft: left, paddingRight: right }], { height: top, opacity: shown }]}>
      {title === undefined ? null : (
        <Txt kind="h3" numberOfLines={1}>
          {title}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colours.page },
  // As the gym pages' bars: the title level with the button, a line under it.
  bar: { justifyContent: "flex-end", paddingBottom: 8 + (sizes.press - 20) / 2, borderBottomWidth: 1, borderBottomColor: colours.lineStrong },
});
