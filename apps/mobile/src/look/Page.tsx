import { useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Animated, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBottomRoom } from "./BottomRoom";
import { colours, shadows, sizes } from "./colours";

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
 *  The fixed bar is shown and hidden by the phone itself from where the page is scrolled (65b): moved by the app's own
 *  code, it lagged behind a thumb's flick back to the top while the app was busy, and stayed over the page's picture for
 *  about a second (Kd's click-through: "the bar is like stuck"). Only its look moves there; who may press it still follows
 *  the app, which checks again when a scroll comes to rest. */
export function Page({
  top,
  bar,
  children,
  scroller,
  onDrag,
  onScrolled,
  onCovered,
  room = 0,
}: {
  top?: ReactNode;
  bar?: (shown: boolean) => ReactNode;
  children: ReactNode;
  scroller?: RefObject<ScrollView | null>;
  onDrag?: () => void;
  /** How far the page is scrolled, for a page that moves a box into view by what is hidden of it. */
  onScrolled?: (y: number) => void;
  onCovered?: (y: number) => void;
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
  const [barY, setBarY] = useState<number | null>(null);
  const [barHeight, setBarHeight] = useState(0);
  // Where the page is scrolled, followed by the phone itself, and from it how much of the fixed bar shows: none until the
  // page passes the line where the two bars lie on each other, then all of it.
  const scrollY = useRef(new Animated.Value(0)).current;
  const keptShown = useMemo(() => {
    if (barY === null) return 0;
    const at = keptFrom(barY, keptTop, flowTop);
    return scrollY.interpolate({ inputRange: [at, at + KEPT_FADE], outputRange: [0, 1], extrapolate: "clamp" });
  }, [barY, keptTop, flowTop, scrollY]);
  const [viewHeight, setViewHeight] = useState(0);
  const [stuck, setStuck] = useState(false);
  const stuckNow = useRef(false);
  const scrolled = (y: number) => {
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
  const onScroll =
    bar !== undefined
      ? Animated.event<NativeScrollEvent>([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true, listener: settled })
      : onScrolled !== undefined
        ? settled
        : undefined;
  const page = (
    <Animated.ScrollView
      {...(scroller === undefined ? {} : { ref: scroller })}
      testID={bar === undefined ? undefined : "page-with-bar"}
      style={styles.page}
      keyboardShouldPersistTaps="handled"
      // A search being typed in one bar is never left behind in the other as they change over.
      keyboardDismissMode={bar === undefined ? undefined : "on-drag"}
      onLayout={bar === undefined ? undefined : (e) => { setViewHeight(e.nativeEvent.layout.height); }}
      onScrollBeginDrag={onDrag}
      scrollEventThrottle={bar !== undefined ? 16 : onScrolled !== undefined ? 32 : undefined}
      onScroll={onScroll}
      onScrollEndDrag={bar === undefined ? undefined : settled}
      onMomentumScrollEnd={bar === undefined ? undefined : settled}
    >
      {top}
      {bar === undefined ? null : (
        <View
          testID="page-bar"
          onLayout={(e) => {
            barAt.current = e.nativeEvent.layout.y;
            setBarY(e.nativeEvent.layout.y);
            setBarHeight(e.nativeEvent.layout.height);
          }}
          aria-hidden={stuck}
          pointerEvents={stuck ? "none" : "auto"}
          style={[styles.bar, { paddingTop: flowTop }]}
        >
          <View style={styles.barLines}>{bar(!stuck)}</View>
        </View>
      )}
      <View
        testID="page-boxes"
        style={[
          styles.boxes,
          { paddingTop: bar !== undefined ? sizes.gap - BAR_FOOT : hasTop ? sizes.gap : insets.top + sizes.edge, paddingBottom: 24 + below },
          // Room to scroll the bar past the line whatever the list holds, so a search typed there never drops it back.
          bar !== undefined && viewHeight > 0 ? { minHeight: viewHeight - (keptTop - flowTop) - barHeight + LINE_SLACK } : null,
        ]}
      >
        {children}
      </View>
    </Animated.ScrollView>
  );
  if (bar === undefined) return page;
  return (
    <View style={styles.page}>
      {page}
      <Animated.View
        testID="page-bar-kept"
        aria-hidden={!stuck}
        pointerEvents={stuck ? "auto" : "none"}
        style={[styles.bar, styles.kept, { paddingTop: keptTop, opacity: keptShown }]}
      >
        <View style={styles.barLines}>{bar(stuck)}</View>
      </Animated.View>
    </View>
  );
}

/** Where the page, scrolled past it, has the fixed bar take over: where the bar in the page reaches the fixed one's place,
 *  less `LINE_SLACK`, since within a point of the line counts as there (the two bars lie on each other, and Android rounds
 *  where it stops). One line for the phone's own showing of it and for the app's own (who may press it). */
export function keptFrom(barY: number, keptTop: number, flowTop: number): number {
  return barY - (keptTop - flowTop) - LINE_SLACK;
}
/** Over how many points past that line the fixed bar comes in: half a point, so it is all there by the next point. */
export const KEPT_FADE = 0.5;

/** The bar's own room under its last line: with the boxes' own, a box's gap from the bar is the page's gap. */
const BAR_FOOT = 10;
/** How near the line the page may stop and the fixed bar still be the one shown. */
const LINE_SLACK = 1;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  bar: { paddingHorizontal: sizes.edge, paddingBottom: BAR_FOOT, borderBottomWidth: 1, borderBottomColor: "transparent" },
  barLines: { gap: sizes.gap },
  kept: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colours.page, borderBottomColor: colours.line, boxShadow: shadows.lift },
  boxes: { paddingHorizontal: sizes.edge, paddingBottom: 24, gap: sizes.gap },
});
