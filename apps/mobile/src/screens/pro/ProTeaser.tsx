// What only KWAZO Pro has, as a free person sees it (ROADMAP Stage 5 21e-iii; Kd's drawing of 2026-12-14,
// reviews/21e-iii-drawing): a look of the thing, from one fixed example marked EXAMPLE, fading into its own box's
// ground, and over the fade KWAZO Pro, one line from Kd's own list of what it gives, and See KWAZO Pro, which opens the
// KWAZO Pro page. Only that box; the rest of the page is as it always is. The example is never the person's own
// numbers, and a screen reader hears only KWAZO Pro, the line and the button.
import type { ReactNode } from "react";
import { PixelRatio, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Button } from "../../look/Button";
import { colours, raisedShade, sizes } from "../../look/colours";
import { Icon } from "../../look/Icon";
import { Txt } from "../../look/Txt";
import { useProState, type ProNow } from "./ProState";

/** The button's words: the same as Settings' Subscription part. */
export const SEE_PRO = "See KWAZO Pro";
export const EXAMPLE_WORD = "Example";

/** The line under KWAZO Pro in each place, from Kd's own list on the KWAZO Pro page (rulings/2026-12-13-21e-ii.md). */
export const PRO_LINES = {
  eat: "Personalized meal plans and meal recommendations.",
  ownNumbers: "Personalized daily goals.",
  nutrients: "Comprehensive nutrient tracking.",
  runPlan: "Personalized running plans.",
  pace: "Pace analysis for every run.",
  predictions: "Predictions from your training.",
} as const;
export type TeaserPlace = keyof typeof PRO_LINES;

/** The grounds a look fades into: a page's box, and a raised box (its colour runs across it). */
export const GROUND = {
  box: { backgroundColor: colours.box },
  raised: { backgroundColor: colours.raised, experimental_backgroundImage: raisedShade },
  sheet: { backgroundColor: colours.box },
  /** A box of its own inside a sheet. */
  inner: { backgroundColor: colours.raised },
} satisfies Record<string, ViewStyle>;

/** Whether the person has what only KWAZO Pro has, as the server says it. */
export const useProNow = (): ProNow => useProState().now;

/** Not to be read yet: the person is free, or not known yet (the first moment after the app opens). A read the server
 *  could not answer ("unknown") is made anyway: the server's own refusal then reads the plan again. */
export const holdsRead = (now: ProNow): boolean => now === "free" || now === "loading";

/** The fade is drawn as thin strips of the box's own ground, each a little less see-through, so it ends in exactly the
 *  box's colour whatever that colour is (a raised box's runs from left to right). Each strip starts and ends on a whole
 *  pixel of the phone's screen: strips that met between pixels left thin lines across the words (21e-iii's walk). */
const STRIPS = Array.from({ length: 24 }, (_, i) => i);
const FADE_SHARE = 0.62;

export function ProTeaser({
  place,
  children,
  ground,
  peek = 150,
  inset = 0,
  exampleTop = 0,
  mark = true,
}: {
  place: TeaserPlace;
  /** The look: one fixed example, the same for everybody. */
  children: ReactNode;
  /** The box's own ground, which the look fades into. */
  ground: StyleProp<ViewStyle>;
  /** How much of the look shows, fade included. */
  peek?: number;
  /** The box's padding at each side, so the fade reaches the box's edges. */
  inset?: number;
  /** How far down the EXAMPLE mark sits: under a picture at the look's top right, never on it. */
  exampleTop?: number;
  /** False: the box draws `ExampleMark` itself, in its title row. */
  mark?: boolean;
}) {
  const { open } = useProState();
  const strip = Math.max(PixelRatio.roundToNearestPixel((peek * FADE_SHARE) / STRIPS.length), 1 / PixelRatio.get());
  const fade = strip * STRIPS.length;
  const height = PixelRatio.roundToNearestPixel(peek);
  return (
    <View testID={`pro-teaser-${place}`}>
      {/* Out to the box's edges, so nothing near them is cut; the look itself keeps the box's own width. */}
      <View style={[styles.look, { height, marginHorizontal: -inset, paddingHorizontal: inset }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {children}
        <View style={[styles.fade, { top: height - fade, height: fade, left: 0, right: 0 }]}>
          {STRIPS.map((i) => (
            <View key={i} style={[styles.strip, ground, { top: i * strip, height: strip, opacity: (i + 1) / STRIPS.length }]} />
          ))}
        </View>
        {mark ? <ExampleMark style={[styles.markAt, { top: exampleTop, right: inset }]} /> : null}
      </View>
      <View style={styles.pro}>
        <View style={styles.head}>
          <Icon name="crown" size={22} colour="orange" />
          <Txt kind="h2">KWAZO Pro</Txt>
        </View>
        <Txt kind="body" style={styles.line}>
          {PRO_LINES[place]}
        </Txt>
        <Button label={SEE_PRO} onPress={open} style={styles.button} />
      </View>
    </View>
  );
}

/** EXAMPLE, over a look made from the example: never read out, as the look is not. */
export function ExampleMark({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.example, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Txt kind="tiny" colour="textSoft" style={styles.exampleWords}>
        {EXAMPLE_WORD.toUpperCase()}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  look: { overflow: "hidden" },
  fade: { position: "absolute" },
  strip: { position: "absolute", left: 0, right: 0 },
  markAt: { position: "absolute" },
  example: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: sizes.round,
    borderWidth: 1,
    borderColor: colours.lineStrong,
    backgroundColor: colours.overWords,
  },
  exampleWords: { letterSpacing: 1.2, fontSize: 12 },
  pro: { alignItems: "center", gap: 6, marginTop: -18, paddingBottom: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  line: { textAlign: "center", color: colours.textSoft },
  button: { marginTop: 8, alignSelf: "center" },
});
