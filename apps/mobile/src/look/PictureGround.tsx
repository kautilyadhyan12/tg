import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { floorLineIn } from "./sizing";

/** Where a picture's or clip's floor meets its wall, as its file says (65a): the row, in the file, and the floor's colour. */
export type Floor = { at: number; colour: string };
/** A picture's or clip's wall down each of its sides, as its file says (65a): colours evenly spaced from its top to its
 *  floor line, the first of each its ground. */
export type Wall = { left: readonly string[]; right: readonly string[] };

/** What the phone runs round a picture or clip shown whole in its box, laid behind it (62a; 65a): the colour of its top
 *  (`ground`) above it, each side's wall shading (`wall`) down that half of the box to its floor line, and from its floor
 *  line down its floor's colour, so a person standing on a floor before a wall stands in one room that runs on to the
 *  box's edges, never in a box of their own. The two halves meet behind the picture, which always covers the box's middle.
 *  The file's own sides, top and foot are made to meet these colours. With no floor, the wall's last colour (one for both
 *  sides) runs on below it; with neither, its one ground colour all round, as before. `below` runs the floor on under the
 *  box, over the foot of the band it sits in. `beside` is how much of the box's right the picture leaves free (a card's
 *  small muscle box, 65c): a wide picture is drawn smaller for it, and its floor line with it. `above` runs the ground on
 *  over the box, up the band it sits in: for a clip that stands in another room than its picture (65c). */
export function PictureGround({
  shape,
  ground,
  wall,
  floor,
  below = 0,
  beside = 0,
  above = 0,
  testID,
}: {
  shape: { width: number; height: number };
  ground: string;
  wall: Wall | null;
  floor: Floor | null;
  below?: number;
  beside?: number;
  above?: number;
  testID?: string;
}) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const part = (name: string) => (testID === undefined ? undefined : `${testID}-${name}`);
  const own = box === null ? null : { width: box.width - beside, height: box.height };
  const top = own === null ? 0 : floorLineIn(own, shape, 0);
  const line = own === null ? 0 : floorLineIn(own, shape, floor?.at ?? shape.height);
  const last = wall?.left[wall.left.length - 1] ?? ground;
  const side = (stops: readonly string[], half: ViewStyle) => [styles.band, half, { top, height: line - top, experimental_backgroundImage: `linear-gradient(to bottom, ${stops.join(", ")})` }];
  return (
    // The picture's own colours, read from the picture: the colours a screen takes from data.
    <View
      testID={testID}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: ground }]}
      onLayout={(e: LayoutChangeEvent) => {
        setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
      }}
    >
      {above === 0 ? null : <View testID={part("above")} style={[styles.band, styles.across, { top: -above, height: above, backgroundColor: ground }]} />}
      {box === null || wall === null ? null : (
        <>
          <View testID={part("wall-left")} style={side(wall.left, styles.left)} />
          <View testID={part("wall-right")} style={side(wall.right, styles.right)} />
        </>
      )}
      {box === null || (floor === null && wall === null) ? null : (
        <View testID={part("floor")} style={[styles.band, styles.across, { top: line, bottom: -below, backgroundColor: floor?.colour ?? last }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: "absolute" },
  across: { left: 0, right: 0 },
  left: { left: 0, width: "50%" },
  right: { right: 0, width: "50%" },
});
