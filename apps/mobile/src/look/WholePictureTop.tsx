import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sizes, wholePictureBlackFoot, wholePictureFade } from "./colours";
import { PictureGround, type Floor, type Wall } from "./PictureGround";
import { wholePictureHeight } from "./sizing";
import { FadesAtTop, useStripBlackFoot } from "./TopStrip";
import { usePageSize } from "./Sides";

/** The band's own foot under the picture, which the picture's floor runs on over (and a clip's, `ClipOver`'s `below`). */
export const WHOLE_PICTURE_FOOT = 16;

/** A page's own picture shown WHOLE (an exercise's, 62a, as drawn): never cut, nothing over the person. Its own colour
 *  round its edge (`ground`, measured from the picture) runs from the top of the phone and to both sides, its wall's
 *  shading down its sides and its floor's from its floor line down (65a), so it is never a box; the page's top buttons sit above it and the page's words come
 *  under it. `over` is laid on the picture in the
 *  same box (the exercise's clip, 62b), told how far the band runs above that box (65c); `corner` sits at the band's foot on `cornerSide` (the clip's pause button, kept off
 *  KWAZO's corner). */
export function WholePictureTop({
  uri,
  width,
  height,
  ground,
  wall,
  floor,
  above,
  over,
  corner,
  cornerSide = "right",
  testID,
}: {
  /** Null until it has come: its wall and floor stand alone meanwhile (21o). */
  uri: string | null;
  width: number;
  height: number;
  ground: string;
  wall: Wall | null;
  floor: Floor | null;
  above?: ReactNode;
  over?: (above: number) => ReactNode;
  corner?: ReactNode;
  cornerSide?: "left" | "right";
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const screen = usePageSize();
  // The phone's clock, then the row of the close button.
  const top = insets.top + 8 + sizes.press + 8;
  const shown = wholePictureHeight(screen.width, screen.height, { width, height }, top);
  // Its fade is black only over its last few points: scrolled, the page's colour comes over those alone (21j).
  useStripBlackFoot(Math.round((top + shown + WHOLE_PICTURE_FOOT) * wholePictureBlackFoot));
  return (
    // The picture's own colour, read from the picture: the one colour a screen takes from data.
    <View style={[styles.band, { backgroundColor: ground, paddingTop: top }]}>
      <View style={{ height: shown }}>
        <PictureGround shape={{ width, height }} ground={ground} wall={wall} floor={floor} below={WHOLE_PICTURE_FOOT} {...(testID === undefined ? {} : { testID: `${testID}-ground` })} />
        {uri === null ? null : <Image testID={testID} source={{ uri }} resizeMode="contain" style={styles.picture} accessible={false} />}
        {over?.(top)}
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fade]} />
      {/* Scrolled, what lies on the picture fades as it nears the phone's clock (21j). */}
      {above === undefined ? null : (
        <FadesAtTop testID="picture-above" style={[styles.above, { top: insets.top + 8 }]}>
          {above}
        </FadesAtTop>
      )}
      {corner === undefined ? null : (
        <FadesAtTop testID="picture-corner" style={[styles.corner, cornerSide === "left" ? styles.cornerLeft : styles.cornerRight]}>
          {corner}
        </FadesAtTop>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Cut to its own edges: the room run on over its foot (`below`) stood a pixel past the fade, a light line under it (65c).
  band: { paddingBottom: WHOLE_PICTURE_FOOT, overflow: "hidden" },
  picture: { width: "100%", height: "100%" },
  fade: { experimental_backgroundImage: wholePictureFade },
  // Beside the close button, on the right of the same row.
  above: { position: "absolute", left: sizes.press + 16, right: sizes.edge, minHeight: sizes.press, justifyContent: "center" },
  corner: { position: "absolute", bottom: 22 },
  cornerLeft: { left: sizes.edge },
  cornerRight: { right: sizes.edge },
});
