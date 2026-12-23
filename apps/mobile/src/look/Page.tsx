import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBottomRoom } from "./BottomRoom";
import { colours, shadows, sizes } from "./colours";
import { PAGE_COLUMN, PAGE_MOST } from "./sizing";
import { STRIP_THROTTLE, StripPicture, useTopStrip } from "./TopStrip";

/** A tab's page: the near-black page, its boxes one under another. `top` is its own picture, edge to
 *  edge from the top of the phone; a page with none starts clear of the phone's own top bar. `scroller` lets the page take the person to one of its boxes (another page's
 *  button that opens "the exact place"); `onDrag` says the person has started to scroll it themselves.
 *  `room`: space kept free at its foot for what stays over the page there (the Running page's START);
 *  the run's bar, while a run is put away, keeps its own (`BottomRoom`), and the larger of the two is kept.
 *  `bar` (63f, Kd 2026-12-01): what stays at the top while the rest scrolls (the Library's tabs, search and chips). It
 *  sits under the picture and goes up with it; once it reaches the phone's top bar the same bar, fixed over the page on
 *  the page's own colour, takes its place. Never React Native's sticky header: it only moves its header on the screen, so
 *  a finger that moves a little while pressing was judged against the header's old place and every press was lost (Kd's
 *  click-through). The bar is drawn twice, `bar(shown)` for each copy, so a copy can put itself where the other was when
 *  it comes into view. `onCovered` says, as the page scrolls, how far down the boxes the fixed bar's foot reaches.
 *  Its look and who may press it follow one state, always together: shown by the phone alone (65b's first fix) it was seen
 *  in one place while presses went to another for as long as the app was busy (round one's review). The page checks again
 *  where it is when a scroll comes to rest, and a screen must not keep the app busy as the page crosses the line (the
 *  Library's cards were all drawn again there, which left the bar over its picture for about a second: Kd's "the bar is
 *  like stuck", 65b).
 *  Scrolled, the page's own colour comes in behind the phone's clock and battery, so the boxes never print over them
 *  (`TopStrip`, 41b-ii): over a picture only at its foot, its words fading as they near the clock (21j); the fixed bar,
 *  once it has taken over, lies over the strip. */
export function Page({
  top,
  bar,
  children,
  scroller,
  onDrag,
  onScrolled,
  onCovered,
  barUp,
  room = 0,
  over = 0,
}: {
  top?: ReactNode;
  /** How far the page's boxes come up over the foot of its picture (the Gym tab's card, 44a). */
  over?: number;
  bar?: (shown: boolean) => ReactNode;
  children: ReactNode;
  scroller?: RefObject<ScrollView | null>;
  onDrag?: () => void;
  /** How far the page is scrolled, for a page that moves a box into view by what is hidden of it. */
  onScrolled?: (y: number) => void;
  onCovered?: (y: number) => void;
  /** Filled with a press that scrolls the page until its bar is at the top of the screen, just short of the fixed bar taking
   *  its place: a search typed in it then shows what it finds over the keyboard (21e-iv-b, Kd's click-through: "the exercises
   *  does not appear" as he typed). Nothing where the fixed bar already shows. */
  barUp?: { current: (() => void) | null };
  room?: number;
}) {
  const insets = useSafeAreaInsets();
  const below = Math.max(room, useBottomRoom());
  const hasTop = top !== undefined && top !== null && top !== false;
  // The bar in the page starts clear of the phone's top bar only where there is no picture; the fixed one always does.
  const flowTop = hasTop ? sizes.gap : insets.top + sizes.edge;
  const keptTop = insets.top + (hasTop ? sizes.gap : sizes.edge);
  // Where the bar sits in the page, and how tall it is; the fixed one takes over where the two lie on each other.
  const barAt = useRef<number | null>(null);
  const [barHeight, setBarHeight] = useState(0);
  const [viewHeight, setViewHeight] = useState(0);
  const [stuck, setStuck] = useState(false);
  const stuckNow = useRef(false);
  const strip = useTopStrip();
  const ownScroller = useRef<ScrollView | null>(null);
  const scroll = scroller ?? ownScroller;
  useEffect(() => {
    if (barUp === undefined) return undefined;
    barUp.current = () => {
      if (barAt.current === null || stuckNow.current) return;
      scroll.current?.scrollTo({ y: Math.max(0, keptFrom(barAt.current, keptTop, flowTop) - BAR_UP_SHORT), animated: true });
    };
    return () => {
      barUp.current = null;
    };
  }, [barUp, scroll, keptTop, flowTop]);
  const scrolled = (y: number) => {
    strip.scrolled(y);
    onScrolled?.(y);
    if (bar === undefined || barAt.current === null) return;
    const from = barAt.current - (keptTop - flowTop);
    const now = y > keptFrom(barAt.current, keptTop, flowTop);
    if (now !== stuckNow.current) {
      stuckNow.current = now;
      setStuck(now);
    }
    onCovered?.(Math.max(0, y - from));
  };
  const settled = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrolled(e.nativeEvent.contentOffset.y);
  };
  const page = (
    <ScrollView
      ref={scroll}
      testID={bar === undefined ? undefined : "page-with-bar"}
      style={styles.page}
      keyboardShouldPersistTaps="handled"
      // A search being typed in one bar is never left behind in the other as they change over.
      keyboardDismissMode={bar === undefined ? undefined : "on-drag"}
      onLayout={bar === undefined ? undefined : (e) => { setViewHeight(e.nativeEvent.layout.height); }}
      onScrollBeginDrag={onDrag}
      scrollEventThrottle={bar !== undefined ? 16 : STRIP_THROTTLE}
      onScroll={settled}
      onScrollEndDrag={bar === undefined ? undefined : settled}
      onMomentumScrollEnd={bar === undefined ? undefined : settled}
    >
      {hasTop ? (
        <StripPicture strip={strip} covered={over} testID="page-top">
          {top}
        </StripPicture>
      ) : null}
      {bar === undefined ? null : (
        <View
          testID="page-bar"
          onLayout={(e) => {
            barAt.current = e.nativeEvent.layout.y;
            setBarHeight(e.nativeEvent.layout.height);
          }}
          aria-hidden={stuck}
          pointerEvents={stuck ? "none" : "auto"}
          style={[styles.bar, { paddingTop: flowTop }]}
        >
          <View testID="page-bar-lines" style={styles.barLines}>{bar(!stuck)}</View>
        </View>
      )}
      <View
        testID="page-boxes"
        style={[
          styles.boxes,
          { paddingTop: bar !== undefined ? sizes.gap - BAR_FOOT : hasTop ? sizes.gap : insets.top + sizes.edge, paddingBottom: 24 + below },
          over > 0 ? { marginTop: -over } : null,
          // Room to scroll the bar past the line whatever the list holds, so a search typed there never drops it back.
          bar !== undefined && viewHeight > 0 ? { minHeight: viewHeight - (keptTop - flowTop) - barHeight + LINE_SLACK } : null,
        ]}
      >
        {children}
      </View>
    </ScrollView>
  );
  if (bar === undefined) {
    return (
      <View style={styles.page}>
        {page}
        {strip.strip}
      </View>
    );
  }
  return (
    <View style={styles.page}>
      {page}
      {strip.strip}
      <View
        testID="page-bar-kept"
        aria-hidden={!stuck}
        pointerEvents={stuck ? "auto" : "none"}
        style={[styles.bar, styles.kept, { paddingTop: keptTop, opacity: stuck ? 1 : 0 }]}
      >
        <View testID="page-bar-lines" style={styles.barLines}>{bar(stuck)}</View>
      </View>
    </View>
  );
}

/** Where the page, scrolled past it, has the fixed bar take over: where the bar in the page reaches the fixed one's place,
 *  less `LINE_SLACK`, since within a point of the line counts as there (the two bars lie on each other, and Android rounds
 *  where it stops). */
export function keptFrom(barY: number, keptTop: number, flowTop: number): number {
  return barY - (keptTop - flowTop) - LINE_SLACK;
}

/** The bar's own room under its last line: with the boxes' own, a box's gap from the bar is the page's gap. */
const BAR_FOOT = 10;
/** How near the line the page may stop and the fixed bar still be the one shown. */
const LINE_SLACK = 1;
/** How far short of the line `barUp` stops: Android's rounding of where a scroll ends, past the line, had the fixed bar take
 *  over, and the box being typed in, now hidden, lost what was typed (21e-iv-b's walk, Kd's phone). */
const BAR_UP_SHORT = 3;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  bar: { paddingHorizontal: sizes.edge, paddingBottom: BAR_FOOT, borderBottomWidth: 1, borderBottomColor: "transparent" },
  // On a wide screen the bar's lines and the boxes stay a column in the middle; the page's colour and picture run across.
  barLines: { ...PAGE_COLUMN, maxWidth: PAGE_MOST - sizes.edge * 2, gap: sizes.gap },
  kept: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colours.page, borderBottomColor: colours.line, boxShadow: shadows.lift },
  boxes: { ...PAGE_COLUMN, paddingHorizontal: sizes.edge, paddingBottom: 24, gap: sizes.gap },
});
