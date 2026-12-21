import { useState } from "react";
import { Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Card } from "./Card";
import { boxShade, colours } from "./colours";
import { pictures, type PictureName } from "./pictures";
import { Txt } from "./Txt";
import { Shown } from "./Waiting";

/** A number in its box, two to a row, its picture standing on the right behind a shade, as on the
 *  Dashboard: the number, what it counts, and a note under that where there is one; short (43a). `style`: its share of a wider
 *  row (four to a row on a tablet, 21h-iii-a). */
export function StatTile(props: { picture: PictureName; value: string | null; failed?: boolean; label: string; note?: string; say?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[styles.stat, props.style]}>
      {/* In a View of its own: a picture's "100%" is measured inside the box's padding, which drew it small and high. */}
      <View style={styles.art}>
        <Image source={pictures[props.picture]} resizeMode="contain" style={styles.artFill} accessible={false} />
      </View>
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <View accessible accessibilityLabel={props.say ?? `${props.value !== null ? `${props.value} ${props.label}` : props.failed === true ? `${props.label}, couldn’t load` : `${props.label}, loading`}${props.note === undefined ? "" : `, ${props.note}`}`}>
        <Shown kind="big" style={styles.value} width={48} value={props.value} failed={props.failed ?? false} />
        <Txt kind="small" style={styles.label}>
          {props.label}
        </Txt>
        {props.note === undefined ? null : <Txt kind="tiny">{props.note}</Txt>}
      </View>
    </Card>
  );
}

/** A thing to open, two to a row, as the Dashboard's boxes: its name, one short line where there is one, and its own picture
 *  standing on the right on black (the Gym tab, 43e). `picture` null: a box with no picture yet. */
export function PictureBox(props: { picture: PictureName | null; label: string; line?: string; say: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.say}
      onPress={props.onPress}
      style={({ pressed }) => [styles.box, props.style, pressed ? styles.pressed : null]}
    >
      {props.picture === null ? null : (
        <View style={styles.boxArt}>
          <Image source={pictures[props.picture]} resizeMode="contain" style={styles.artFill} accessible={false} />
        </View>
      )}
      {/* The words keep to the box's left, clear of the picture, on two lines where they need them. */}
      <View style={[styles.boxWords, props.picture === null ? null : styles.besidePicture]}>
        <BoxName label={props.label} />
        {props.line === undefined ? null : (
          <Txt kind="small" style={styles.boxLine}>
            {props.line}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}

/** A box's name, each word whole: the next line takes a word that does not fit, and where the widest word is wider than
 *  the room the whole name grows smaller together, never cut in two ("Leaderboa / rd", Kd's click-through of 43e) and
 *  never two sizes in one name (its review, L1). The words are measured once, one to a line, where nobody sees them. */
function BoxName({ label }: { label: string }) {
  const [room, setRoom] = useState<number | null>(null);
  const [widest, setWidest] = useState<number | null>(null);
  const shrink = room === null || widest === null || widest <= room ? 1 : (room / widest) * SHRINK_SPARE;
  return (
    <View
      onLayout={(event) => {
        setRoom(event.nativeEvent.layout.width);
      }}
    >
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Txt
          kind="h3"
          onTextLayout={(event) => {
            setWidest(Math.max(0, ...event.nativeEvent.lines.map((line) => line.width)));
          }}
        >
          {label.split(" ").filter((word) => word !== "").join("\n")}
        </Txt>
      </View>
      <Txt kind="h3" style={shrink < 1 ? { fontSize: NAME_SIZE * shrink, lineHeight: NAME_LINE * shrink } : null}>
        {label}
      </Txt>
    </View>
  );
}

/** The box name's own size, the look's `h3`. */
const NAME_SIZE = 15;
const NAME_LINE = 20;
/** A little under the measured room, so a shrunk word is never a hair too wide and cut after all. */
const SHRINK_SPARE = 0.97;

const styles = StyleSheet.create({
  stat: { width: "47%", flexGrow: 1, minHeight: 62, borderRadius: 16, paddingVertical: 9, paddingHorizontal: 12, justifyContent: "center" },
  art: { position: "absolute", top: 0, bottom: 0, right: 0, width: "46%", opacity: 0.95 },
  artFill: { width: "100%", height: "100%" },
  shade: { experimental_backgroundImage: boxShade },
  value: { fontSize: 20, lineHeight: 24 },
  label: { fontSize: 12, lineHeight: 16 },
  box: {
    width: "47%",
    flexGrow: 1,
    minHeight: 76,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colours.line,
    backgroundColor: colours.pictureBlack,
    overflow: "hidden",
    padding: 12,
  },
  boxArt: { position: "absolute", top: 0, bottom: 0, right: 4, width: "40%" },
  boxWords: { gap: 2 },
  besidePicture: { maxWidth: "56%" },
  // Off the box, never seen: wide enough that no word of a name wraps while it is measured.
  measure: { position: "absolute", left: 0, top: 0, width: 1000, opacity: 0 },
  boxLine: { fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.85 },
});
