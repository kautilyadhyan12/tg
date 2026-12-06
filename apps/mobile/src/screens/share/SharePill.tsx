import { Pressable, StyleSheet } from "react-native";
import { colours, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";

/** Share on a page's own picture, across from its ✕ (39a, Kd's drawing `where.html`): round-ended, dark glass with a
 *  light edge, as the ✕ beside it. */
export function SharePill({ onPress, say }: { onPress: () => void; say: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={say} onPress={onPress} style={({ pressed }) => [styles.pill, pressed ? styles.pressed : null]}>
      <Icon name="shareUp" size={18} />
      <Txt kind="strong">Share</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: sizes.press,
    paddingLeft: 14,
    paddingRight: 16,
    borderRadius: sizes.round,
    backgroundColor: colours.veil,
    borderWidth: 1,
    borderColor: colours.grab,
  },
  pressed: { opacity: 0.8 },
});
