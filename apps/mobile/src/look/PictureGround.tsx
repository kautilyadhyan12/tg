import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { floorLineIn } from "./sizing";

/** Where a picture's or clip's floor meets its wall, as its file says (65a): the row, in the file, and the floor's colour. */
export type Floor = { at: number; colour: string };

/** What the phone runs round a picture or clip shown whole in its box, laid behind it (62a; 65a): the colour of its top
 *  (`ground`) above it, its wall's shading (`wall`, colours evenly spaced from its top to its floor line) down its sides,
 *  and from its floor line down its floor's colour, so a person standing on a floor before a wall stands in one room that
 *  runs on to the box's edges, never in a box of their own. The file's own sides and foot are made to meet these colours.
 *  With no floor, the wall's last colour runs on below it; with neither, its one ground colour all round, as before.
 *  `below` runs the floor on under the box, over the foot of the band it sits in. */
export function PictureGround({
  shape,
  ground,
  wall,
  floor,
  below = 0,
  testID,
}: {
  shape: { width: number; height: number };
  ground: string;
  wall: readonly string[] | null;
  floor: Floor | null;
  below?: number;
  testID?: string;
}) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const part = (name: string) => (testID === undefined ? undefined : `${testID}-${name}`);
  const top = box === null ? 0 : floorLineIn(box, shape, 0);
  const line = box === null ? 0 : floorLineIn(box, shape, floor?.at ?? shape.height);
  const last = wall?.[wall.length - 1] ?? ground;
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
      {box === null || wall === null ? null : (
        <View testID={part("wall")} style={[styles.band, { top, height: line - top, experimental_backgroundImage: `linear-gradient(to bottom, ${wall.join(", ")})` }]} />
      )}
      {box === null || (floor === null && wall === null) ? null : (
        <View testID={part("floor")} style={[styles.band, { top: line, bottom: -below, backgroundColor: floor?.colour ?? last }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: "absolute", left: 0, right: 0 },
});
