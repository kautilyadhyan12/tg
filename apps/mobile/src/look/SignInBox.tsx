// The orange box of the sign-in screens (12e), and of Before you start since 14e-i-b (Kd, 2026-12-06: "b and image not
// needed box in middle"): one box, drawn once, and the white pill that says what happened on it.
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colours, shadows, signInGradient } from "./colours";
import { READABLE, READABLE_MOST } from "./sizing";
import { Txt } from "./Txt";

export function SignInBox({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View testID="sign-in-column" style={styles.column}>
      <View style={[styles.box, style]}>{children}</View>
    </View>
  );
}

/** What happened, on the orange box: a white pill, so that red and green read on it. */
export function Said({ tone, words }: { tone: "bad" | "good"; words: string }) {
  return (
    <View style={styles.said}>
      <Txt kind="strong" colour={tone} style={styles.centre}>
        {words}
      </Txt>
    </View>
  );
}

/** The box's own room at each side of the screen. */
const BOX_SIDE = 12;

const styles = StyleSheet.create({
  // On a wide screen the box stays a column in the middle, as wide as a page's (21h-iii-a), never stretched across.
  column: { ...READABLE, maxWidth: READABLE_MOST + BOX_SIDE * 2 },
  box: {
    marginHorizontal: BOX_SIDE,
    padding: 16,
    paddingTop: 20,
    gap: 14,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: colours.light,
    backgroundColor: colours.signInFoot,
    experimental_backgroundImage: signInGradient,
    boxShadow: shadows.signInBox,
  },
  centre: { textAlign: "center" },
  said: { alignSelf: "stretch", paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colours.light },
});
