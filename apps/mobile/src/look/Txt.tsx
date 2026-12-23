import type { ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from "react-native";
import { colours, type ColourName } from "./colours";
import { MOST_TEXT_GROWTH } from "./sizing";

/** The eyebrow's measures: small gold capitals over a thing. The camera screen's phone draws its own (CameraSet). */
export const EYEBROW = { size: 11, line: 14, spacing: 1.54 } as const;

/** Inter, one file a weight: Android picks a weight by the font's name. */
export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  /** Oswald, tall and condensed: the Dashboard clock alone (Kd, 2026-10-28). */
  display: "Oswald_600SemiBold",
  displayLight: "Oswald_400Regular",
  /** Cinzel, carved Roman capitals: Achievements' title and level (Kd, 2026-11-05). */
  carved: "Cinzel_800ExtraBold",
  /** Caveat, a hand's writing: a name signed on its line (44a). A letter it has none of (a name in Hindi, Arabic or
   *  Chinese) is the phone's own. */
  hand: "Caveat_400Regular",
} as const;

/** For large words: lines as tall as their letters, whatever the phone's text size. At a height of their own the last line's g, y or p
 *  was cut off on Android (53n, 53o), and none beside a large size is safe: Android grows a large number less than a small one, so the
 *  line falls behind its letters. Inter's own line is 1.21 of the size; without the font's padding, so words stand where they stood. */
export const WHOLE_LETTERS = { lineHeight: undefined, includeFontPadding: false } as const;

export type TxtKind = keyof typeof kinds;

interface TxtProps {
  kind?: TxtKind;
  colour?: ColourName;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** Words that open something: a link inside a line. */
  onPress?: () => void;
  /** A number in a fixed space (a ring's): it grows smaller to fit whole, never cut to "1,3…". */
  fit?: boolean;
  /** Its lines as drawn, for a piece that sizes words by them (the Gym tab's box names, 43e). */
  onTextLayout?: TextProps["onTextLayout"];
  children: ReactNode;
}

/** Every word on a screen. No size here is under 11. */
export function Txt({ kind = "body", colour, style, numberOfLines, onPress, fit = false, onTextLayout, children }: TxtProps) {
  return (
    <Text
      accessibilityRole={onPress !== undefined ? "link" : kind === "hero" || kind === "h1" || kind === "h2" || kind === "h3" ? "header" : undefined}
      onPress={onPress}
      onTextLayout={onTextLayout}
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={fit}
      minimumFontScale={fit ? 0.6 : undefined}
      maxFontSizeMultiplier={MOST_TEXT_GROWTH}
      style={[kinds[kind], colour === undefined ? null : { color: colours[colour] }, style]}
    >
      {children}
    </Text>
  );
}

const kinds = StyleSheet.create({
  /** A first screen's own heading. */
  hero: { fontFamily: fonts.bold, fontSize: 36, ...WHOLE_LETTERS, letterSpacing: -1.2, color: colours.text },
  h1: { fontFamily: fonts.bold, fontSize: 28, ...WHOLE_LETTERS, letterSpacing: -0.56, color: colours.text },
  h2: { fontFamily: fonts.bold, fontSize: 22, ...WHOLE_LETTERS, letterSpacing: -0.44, color: colours.text },
  h3: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colours.text },
  big: { fontFamily: fonts.bold, fontSize: 22, ...WHOLE_LETTERS, color: colours.text },
  /** A gift's words on a ticket (Invite a friend, 20a, as Kd's drawing of 2026-11-06). */
  ticket: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 24, letterSpacing: -0.3, color: colours.text },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: EYEBROW.size,
    lineHeight: EYEBROW.line,
    letterSpacing: EYEBROW.spacing,
    textTransform: "uppercase",
    color: colours.orange,
  },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colours.textSoft },
  strong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colours.text },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colours.textSoft },
  tiny: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, color: colours.textFaint },
  /** What is printed on an object (44a): small carved capitals. */
  printed: { fontFamily: fonts.carved, fontSize: 12, lineHeight: 16, letterSpacing: 1.8, textTransform: "uppercase", color: colours.inkHead },
  /** A sentence written on paper, and what it says under it. */
  paper: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colours.ink },
  paperStrong: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colours.ink },
  paperSmall: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colours.inkSoft },
});
