import { useRef, useState, type ReactNode, type RefObject } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBottomRoom } from "./BottomRoom";
import { colours, shadows, sizes } from "./colours";

/** A tab's page: the near-black page, its boxes one under another. `top` is its own picture, edge to
 *  edge from the top of the phone; a page with none starts clear of the phone's own top bar. `scroller` lets the page take the person to one of its boxes (another page's
 *  button that opens "the exact place"); `onDrag` says the person has started to scroll it themselves.
 *  `room`: space kept free at its foot for what stays over the page there (the Running page's START);
 *  the run's bar, while a run is put away, keeps its own (`BottomRoom`), and the larger of the two is kept.
 *  `bar` (63f, Kd 2026-12-01): what stays at the top while the rest scrolls (the Library's tabs, search and chips). It
 *  sits under the picture, goes up with it, and stays once it reaches the phone's top bar, on the page's own colour;
 *  `onCovered` says, as the page scrolls, how far down the boxes under it the bar's foot reaches (0 until it stays). */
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
  bar?: ReactNode;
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
  // Where the bar sits when the page is not scrolled; it stays from there on.
  const barAt = useRef<number | null>(null);
  const [stuck, setStuck] = useState(false);
  const stuckNow = useRef(false);
  const watching = onScrolled !== undefined || bar !== undefined;
  const scrolled = (y: number) => {
    onScrolled?.(y);
    const at = barAt.current;
    if (bar === undefined || at === null) return;
    const now = y > at;
    if (now !== stuckNow.current) {
      stuckNow.current = now;
      setStuck(now);
    }
    onCovered?.(Math.max(0, y - at));
  };
  return (
    <ScrollView
      ref={scroller}
      testID={bar === undefined ? undefined : "page-with-bar"}
      style={styles.page}
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={onDrag}
      // The bar is the child after the picture: a missing picture is no child at all.
      stickyHeaderIndices={bar === undefined ? undefined : [hasTop ? 1 : 0]}
      scrollEventThrottle={watching ? 16 : undefined}
      onScroll={watching ? (e) => { scrolled(e.nativeEvent.contentOffset.y); } : undefined}
    >
      {top}
      {bar === undefined ? null : (
        <View
          testID="page-bar"
          onLayout={(e) => {
            barAt.current = e.nativeEvent.layout.y;
          }}
          // Its top reaches up under the phone's top bar, so that once it stays the page's colour runs behind the clock;
          // under a picture it starts that much higher, so nothing moves where the page is not scrolled.
          style={[
            styles.bar,
            { paddingTop: insets.top + (hasTop ? sizes.gap : sizes.edge), marginTop: hasTop ? -insets.top : 0 },
            stuck ? styles.barStuck : null,
          ]}
        >
          {/* React Native moves the stuck child's own style onto its wrapper: the gap between the bar's lines is kept here. */}
          <View style={styles.barLines}>{bar}</View>
        </View>
      )}
      <View
        testID="page-boxes"
        style={[styles.boxes, { paddingTop: bar !== undefined ? sizes.gap - BAR_FOOT : top === undefined ? insets.top + sizes.edge : sizes.gap, paddingBottom: 24 + below }]}
      >
        {children}
      </View>
    </ScrollView>
  );
}

/** The bar's own room under its last line: with the boxes' own, a box's gap from the bar is the page's gap. */
const BAR_FOOT = 10;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colours.page },
  bar: { paddingHorizontal: sizes.edge, paddingBottom: BAR_FOOT, borderBottomWidth: 1, borderBottomColor: "transparent" },
  barLines: { gap: sizes.gap },
  barStuck: { backgroundColor: colours.page, borderBottomColor: colours.line, boxShadow: shadows.lift },
  boxes: { paddingHorizontal: sizes.edge, paddingBottom: 24, gap: sizes.gap },
});
