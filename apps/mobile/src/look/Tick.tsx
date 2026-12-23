import { Pressable, StyleSheet, View } from "react-native";
import { colours, orangeGradient, sizes } from "./colours";
import { Icon } from "./Icon";
import { fonts, Txt } from "./Txt";

interface TickProps {
  label: string;
  ticked: boolean;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  /** Printed on a sheet of paper (44a): dark ink, in place of the page's light words. */
  onPaper?: boolean;
  testID?: string;
}

/** A box to tick, with its words beside it; the whole row takes the press. The box stands beside the words' first line,
 *  as standard forms place it, so a long sentence reads from the box down (Kd, 43g); one line sits in the row's middle. */
export function Tick({ label, ticked, onPress, disabled = false, busy = false, onPaper = false, testID }: TickProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: ticked, disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.inner}>
        <View testID={testID} style={[styles.box, onPaper ? styles.paperBox : null, ticked ? styles.on : null]}>
          {ticked ? <Icon name="check" size={13} colour="onOrange" /> : null}
        </View>
        <Txt colour={onPaper ? "ink" : ticked ? "text" : "textSoft"} style={[styles.label, onPaper ? styles.paperLabel : null]}>
          {label}
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", minHeight: sizes.press },
  inner: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 12 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colours.textFaint,
    alignItems: "center",
    justifyContent: "center",
  },
  paperLabel: { fontSize: 14, lineHeight: 20 },
  paperBox: { borderColor: colours.ink },
  on: { borderColor: colours.orange, backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient },
  // The first line's middle (10 + 1) meets the box's (11).
  label: { flex: 1, marginTop: 1, fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
});
