// The orange box of the sign-in screens (12e), and of Before you start since 14e-i-b (Kd, 2026-12-06: "b and image not
// needed box in middle"): one box, drawn once, and the white pill that says what happened on it.
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colours, shadows, signInGradient } from "./colours";
import { Txt } from "./Txt";

export function SignInBox({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.box, style]}>{children}</View>;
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

const styles = StyleSheet.create({
  box: {
    marginHorizontal: 12,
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
