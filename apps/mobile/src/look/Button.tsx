import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { colours, lightGradient, orangeGradient, raisedOrangeGradient, shadows, sizes, type ColourName } from "./colours";
import { READABLE_MOST } from "./sizing";
import { Icon, type IconName } from "./Icon";
import { fonts, Txt } from "./Txt";

/** `link`, `dangerLink` and `quiet` are words alone, with no box: a second thing to do beside a main button
 *  (`dangerLink` for one that removes something, such as Delete account; `lightLink` white, on an orange box).
 *  `light` is Google's white button; `dark` the black main button on sign-in's orange box. */
export type ButtonKind = "main" | "plain" | "soft" | "danger" | "light" | "dark" | "link" | "lightLink" | "dangerLink" | "quiet";

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  /** A mark of its own in the icon's place, such as Google's G. */
  lead?: ReactNode;
  small?: boolean;
  /** Drawn 34 tall over a picture where a full button would hide it; its touch area stays 44. */
  compact?: boolean;
  wide?: boolean;
  /** With `wide`: under a card wider than a form (an opened folding phone), it stands in the card's middle (44b). */
  middle?: boolean;
  /** Drawn 52 tall with depth: a main button lit along its top, a white one lifted (sign-in, 12e). */
  raised?: boolean;
  /** Drawn faint, and a press does nothing. */
  disabled?: boolean;
  /** Grey rather than faint while it waits for something the page asks (Sign, before the name and the tick; 44a, as drawn). */
  greyOff?: boolean;
  /** Its own work is away: it turns, and a press does nothing. */
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  /** What a screen reader says, where the label alone does not say what it is for. */
  say?: string;
}

const ink: Record<ButtonKind, ColourName> = {
  main: "onOrange",
  plain: "text",
  soft: "orange",
  danger: "badText",
  light: "onLight",
  dark: "onOrange",
  link: "orange",
  lightLink: "onOrange",
  dangerLink: "badText",
  quiet: "textSoft",
};

/** A main button is 48 tall, a small one 44; a compact one is drawn 34 tall and still pressed over 44. */
export function Button({
  label,
  onPress,
  kind = "main",
  icon,
  lead,
  small = false,
  compact = false,
  wide = false,
  middle = false,
  raised = false,
  disabled = false,
  greyOff = false,
  busy = false,
  style,
  say,
}: ButtonProps) {
  const words = kind === "link" || kind === "lightLink" || kind === "dangerLink" || kind === "quiet";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={say ?? label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      hitSlop={compact ? COMPACT_SLOP : undefined}
      style={({ pressed }) => [
        styles.button,
        styles[kind],
        small || words ? styles.small : null,
        compact ? styles.compact : null,
        words ? styles.words : null,
        wide ? styles.wide : null,
        middle ? styles.middle : null,
        raised ? (kind === "main" ? styles.raisedMain : kind === "dark" ? styles.raisedDark : styles.raised) : null,
        pressed ? styles.pressed : null,
        disabled ? (greyOff && !busy ? styles.grey : styles.disabled) : null,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colours[ink[kind]]} />
      ) : (
        <>
          {lead ?? (icon === undefined ? null : <Icon name={icon} size={compact ? 14 : small ? 16 : 18} colour={ink[kind]} />)}
          <Txt colour={disabled && greyOff ? "textSoft" : ink[kind]} style={compact ? styles.compactLabel : small || words ? styles.smallLabel : styles.label}>
            {label}
          </Txt>
        </>
      )}
    </Pressable>
  );
}

const COMPACT_SLOP = { top: 5, bottom: 5, left: 4, right: 4 };

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    gap: 8,
    height: sizes.button,
    paddingHorizontal: 22,
    borderRadius: sizes.round,
    borderWidth: 1,
    borderColor: "transparent",
  },
  main: { backgroundColor: colours.orange, experimental_backgroundImage: orangeGradient, boxShadow: shadows.button },
  plain: { backgroundColor: colours.fill, borderColor: colours.lineStrong },
  soft: { backgroundColor: colours.orangeFill, borderColor: colours.orangeLine },
  danger: { backgroundColor: colours.badFill, borderColor: colours.badLine },
  light: { backgroundColor: colours.light, experimental_backgroundImage: lightGradient, borderColor: colours.lightLine },
  dark: { backgroundColor: colours.darkButton },
  raised: { height: 52, boxShadow: shadows.lightButton },
  raisedDark: { height: 52, boxShadow: shadows.darkButton },
  raisedMain: { height: 52, experimental_backgroundImage: raisedOrangeGradient, boxShadow: shadows.buttonRaised },
  link: {},
  lightLink: {},
  dangerLink: {},
  quiet: {},
  small: { height: sizes.press, paddingHorizontal: 16 },
  compact: { height: 34, paddingHorizontal: 13, gap: 6 },
  words: { paddingHorizontal: 4 },
  // As wide as its box on a phone; on a wide screen no wider than a form, never a bar across a tablet (21h-iii-a).
  wide: { alignSelf: "stretch", maxWidth: READABLE_MOST },
  // In the middle of what it is under, where that is wider than a form.
  middle: { alignSelf: "center", width: "100%" },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.45 },
  // The same edge as lit: Android closed the app where a gradient came as a border went (15b).
  grey: { backgroundColor: colours.grab, experimental_backgroundImage: [], boxShadow: [] },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  smallLabel: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  compactLabel: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
});
