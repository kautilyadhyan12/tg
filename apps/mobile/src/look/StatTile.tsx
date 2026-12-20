import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Card } from "./Card";
import { boxShade } from "./colours";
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

const styles = StyleSheet.create({
  stat: { width: "47%", flexGrow: 1, minHeight: 62, borderRadius: 16, paddingVertical: 9, paddingHorizontal: 12, justifyContent: "center" },
  art: { position: "absolute", top: 0, bottom: 0, right: 0, width: "46%", opacity: 0.95 },
  artFill: { width: "100%", height: "100%" },
  shade: { experimental_backgroundImage: boxShade },
  value: { fontSize: 20, lineHeight: 24 },
  label: { fontSize: 12, lineHeight: 16 },
});
