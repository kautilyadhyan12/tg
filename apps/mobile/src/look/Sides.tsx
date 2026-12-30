import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";
import { columnSide, lyingOnSide, sideKept } from "./sizing";

/** What a phone keeps clear at one side, in points: none unless it says a real amount. */
const side = (points: number): number => (Number.isFinite(points) && points > 0 ? points : 0);

/** The width a page is drawn in: the window's, less what the phone keeps clear at its sides for its own clock and battery.
 *  The opened iPhone Duo keeps 84 points on its right, measured on iOS 27.2 (41j-i); every other phone held upright keeps
 *  none, so a page there is as wide as the window, as before. */
export function pageWidth(window: number, sides: Pick<EdgeInsets, "left" | "right">): number {
  return Math.max(0, window - sideKept(window, side(sides.left)) - sideKept(window, side(sides.right)));
}

/** The page's own size: its width inside the phone's sides (`pageWidth`), the window's height, the phone's text size. What
 *  sizes itself from the screen's width reads it here, never from the window, or it would reach under the Duo's clock. */
export function usePageSize(): { width: number; height: number; fontScale: number } {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return { width: pageWidth(window.width, insets), height: window.height, fontScale: window.fontScale };
}

/** The phone's whole screen, for the one page whose own picture fills it from edge to edge the wide way too, the camera's (53q-i):
 *  its size, whether it is a phone's lying on its side (`lyingOnSide`), and how far that page reaches past its own sides (`kept`) to
 *  run under the phone's hole, so no strip of the page's colour stands beside the picture. What it draws over the picture keeps clear
 *  of the hole by itself. Any other page reads `usePageSize`. */
export function useWholeScreen(): { width: number; height: number; onSide: boolean; kept: { left: number; right: number } } {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return { width, height, onSide: lyingOnSide({ width, height }), kept: { left: sideKept(width, side(insets.left)), right: sideKept(width, side(insets.right)) } };
}

/** How far a page's column stands from the page's sides (`columnSide`): a row that runs off the page's side, a row of boxes
 *  that swipes sideways, reaches this far past the column, to the screen's edge, on a phone and on a tablet alike (21h-iii-a). */
export function useColumnSide(): number {
  return columnSide(usePageSize().width);
}

/** What the phone keeps clear at each side that the page no longer keeps itself (`sideKept`, on a wide screen): a control
 *  placed at the screen's edge (a page's ✕, the button across from it, a run map's top row) adds it, so it never lies under
 *  a camera's hole (21h-iii-a round one, L1). None on a phone. */
export function useFreedSides(): { left: number; right: number } {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const left = side(insets.left);
  const right = side(insets.right);
  return { left: left - sideKept(width, left), right: right - sideKept(width, right) };
}

/** Keeps everything a page draws clear of what the phone keeps at its sides: the opened iPhone Duo's clock and battery run
 *  down its right edge, over the page, and a press there opens Apple's Control Center instead of the button under it (41j-i;
 *  Apple: "Use safe areas to make sure controls don't cover your content"). Around the app, and inside every page or box that
 *  opens over it. The strip left at the side is `ground`, the page's own colour, or what lies behind a box that opens over
 *  the page. A button placed on a page's edge lies inside, as it lies inside the page. */
export function Sides({ children, ground }: { children: ReactNode; ground?: string }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // On a wide screen whose column's margin is already wider than the side kept, the page runs to the edge (`sideKept`).
  return (
    <View
      testID="sides"
      style={[styles.whole, { paddingLeft: sideKept(width, side(insets.left)), paddingRight: sideKept(width, side(insets.right)) }, ground === undefined ? null : { backgroundColor: ground }]}
    >
      <View style={styles.whole}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  whole: { flex: 1 },
});
