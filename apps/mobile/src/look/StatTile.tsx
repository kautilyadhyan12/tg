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
        {/* Each word of the name whole, the next line taking a word that does not fit; a word too long for the box's
            words on its own grows smaller to fit, never cut in two ("Leaderboa / rd", Kd's click-through of 43e). */}
        <View style={styles.nameWords}>
          {props.label.split(" ").filter((word) => word !== "").map((word, at) => (
            <Txt key={`${String(at)}-${word}`} kind="h3" fit numberOfLines={1} style={styles.nameWord}>
              {word}
            </Txt>
          ))}
        </View>
        {props.line === undefined ? null : (
          <Txt kind="small" style={styles.boxLine}>
            {props.line}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}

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
  nameWords: { flexDirection: "row", flexWrap: "wrap", columnGap: 5 },
  nameWord: { flexShrink: 1 },
  boxLine: { fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.85 },
});
