import type { ReactNode } from "react";
import { Image, Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colours, objects, shadows, sizes, type ColourName } from "./colours";
import { Icon } from "./Icon";
import { pictures, type PictureName } from "./pictures";
import { MOST_TEXT_GROWTH } from "./sizing";
import { fonts, Txt } from "./Txt";

// Paper (44a, Kd's drawings of 2026-12-22): a sheet with its corner turned, the clipboard it lies on, the line it is
// signed on, the stamp it carries once signed, and the slip clipped to a place's card that asks for a signature.
// Every sheet grows with its words.

const FOLD = 26;

/** A sheet of cream paper, its top corner turned over; `ground` is what shows behind the corner. */
export function Paper({ ground = "page", style, testID, children }: { ground?: ColourName; style?: StyleProp<ViewStyle>; testID?: string; children: ReactNode }) {
  return (
    <View testID={testID} style={[styles.paper, style]}>
      {children}
      <View style={styles.fold} pointerEvents="none">
        <Svg width={FOLD} height={FOLD} viewBox="0 0 26 26">
          <Path d="M0 0H26V26Z" fill={colours[ground]} />
          <Path d="M0 0V26H26Z" fill={colours.paperFold} />
        </Svg>
      </View>
    </View>
  );
}

/** A sheet of paper on its clipboard, under a gold clip. */
export function Clipboard({ testID, children }: { testID?: string; children: ReactNode }) {
  return (
    <View style={styles.board}>
      <Paper ground="board" style={styles.sheet} {...(testID === undefined ? {} : { testID })}>
        {children}
      </Paper>
      <View style={styles.clip} pointerEvents="none">
        <View style={styles.clipSlot} />
        <View style={styles.clipLip} />
      </View>
    </View>
  );
}

/** A line across the paper; `thin` between its words and where it is signed. */
export function PaperRule({ thin = false }: { thin?: boolean }) {
  return <View style={[styles.rule, thin ? styles.ruleThin : null]} />;
}

interface SignLineProps {
  /** Under the line, and what a screen reader calls it. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  fills: TextInputProps["autoComplete"];
  maxLength: number;
  disabled?: boolean;
}

/** The line a paper is signed on: a name typed is written on it by hand. What is kept is the name as typed. */
export function SignLine({ label, value, onChange, fills, maxLength, disabled = false }: SignLineProps) {
  return (
    <View>
      <View style={styles.sign}>
        <Cross />
        <TextInput
          accessibilityLabel={label}
          accessibilityState={{ disabled }}
          editable={!disabled}
          maxFontSizeMultiplier={MOST_TEXT_GROWTH}
          value={value}
          onChangeText={onChange}
          placeholder={label}
          placeholderTextColor={colours.inkHint}
          autoComplete={fills}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={maxLength}
          selectionColor={colours.orange}
          style={[styles.input, value === "" ? styles.waiting : styles.hand]}
        />
      </View>
      <Txt kind="paperSmall" style={styles.under}>
        {label}
      </Txt>
    </View>
  );
}

/** The line once signed: the name in its hand, whole however long it is, and the stamp with the day over its end. */
export function SignedLine({ label, name, day }: { label: string; name: string; day: string }) {
  return (
    <View>
      <View style={styles.sign}>
        <Cross />
        <Txt fit numberOfLines={1} style={[styles.hand, styles.signedName]}>
          {name}
        </Txt>
      </View>
      <Txt kind="paperSmall" style={styles.under}>
        {label}
      </Txt>
      {/* The day is said again in words under it, so the stamp is a picture to a screen reader. */}
      <View style={styles.stamp} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.stampInside}>
          <Txt kind="printed" style={styles.stampWord}>
            Signed
          </Txt>
          <Txt style={styles.stampDay}>{day}</Txt>
        </View>
      </View>
    </View>
  );
}

const Cross = () => (
  <View style={styles.cross}>
    <Icon name="x" size={14} colour="inkSoft" />
  </View>
);

/** A slip of paper that asks for something: the sticker of what it is, what it asks, and an arrow. It leans a little. */
export function PaperSlip({ picture, title, line, testID, lean = "left", onPress }: { picture: PictureName; title: string; line: string; testID: string; lean?: "left" | "right"; onPress: () => void }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${line}`}
      onPress={onPress}
      style={({ pressed }) => [styles.slip, lean === "left" ? styles.leanLeft : styles.leanRight, pressed ? styles.pressed : null]}
    >
      <View style={styles.chip}>
        <Image source={pictures[picture]} resizeMode="contain" style={styles.chipPicture} accessible={false} />
      </View>
      <View style={styles.grow}>
        <Txt kind="paperStrong">{title}</Txt>
        <Txt kind="paperSmall">{line}</Txt>
      </View>
      <Icon name="go" size={18} colour="inkOrange" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  paper: { borderRadius: 5, paddingTop: 30, paddingHorizontal: 18, paddingBottom: 20, backgroundColor: colours.paperMiddle, experimental_backgroundImage: objects.paper },
  fold: { position: "absolute", top: 0, right: 0, width: FOLD, height: FOLD },
  board: {
    marginTop: 22,
    marginHorizontal: -4,
    paddingTop: 30,
    paddingHorizontal: 10,
    paddingBottom: 12,
    borderRadius: 22,
    backgroundColor: colours.board,
    experimental_backgroundImage: objects.board,
    boxShadow: shadows.object,
  },
  sheet: { gap: 12 },
  clip: {
    position: "absolute",
    top: -18,
    alignSelf: "center",
    width: 128,
    height: 40,
    borderRadius: 12,
    backgroundColor: colours.goldFoil,
    experimental_backgroundImage: objects.gold,
    boxShadow: shadows.metal,
    alignItems: "center",
  },
  clipSlot: { marginTop: 8, width: 30, height: 12, borderRadius: 6, backgroundColor: colours.boardDark },
  clipLip: { position: "absolute", left: 10, right: 10, bottom: 6, height: 3, borderRadius: 2, backgroundColor: colours.goldLip },
  rule: { height: 1.5, backgroundColor: colours.inkRule },
  ruleThin: { height: 1, backgroundColor: colours.inkRuleThin },
  sign: { flexDirection: "row", alignItems: "flex-end", gap: 8, minHeight: 52, paddingHorizontal: 4, borderBottomWidth: 1.6, borderBottomColor: colours.ink },
  cross: { paddingBottom: 6 },
  input: { flex: 1, minHeight: sizes.press, padding: 0, paddingBottom: 2, textAlignVertical: "bottom" },
  waiting: { fontFamily: fonts.regular, fontSize: 15, color: colours.ink },
  hand: { fontFamily: fonts.hand, fontSize: 32, color: colours.inkPen },
  signedName: { flex: 1, lineHeight: 40 },
  under: { marginTop: 4 },
  stamp: {
    position: "absolute",
    right: -2,
    top: 14,
    padding: 2,
    borderWidth: 1.5,
    borderColor: colours.stampGreen,
    borderRadius: 10,
    transform: [{ rotate: "-9deg" }],
    opacity: 0.92,
  },
  stampInside: { paddingHorizontal: 9, paddingVertical: 4, borderWidth: 2, borderColor: colours.stampGreen, borderRadius: 7, backgroundColor: colours.stampFill, alignItems: "center" },
  stampWord: { fontSize: 13, color: colours.stampGreen },
  stampDay: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, textTransform: "uppercase", color: colours.stampGreen },
  slip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 78,
    paddingVertical: 12,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: 8,
    backgroundColor: colours.paperMiddle,
    experimental_backgroundImage: objects.paper,
    boxShadow: shadows.slip,
  },
  leanLeft: { transform: [{ rotate: "-1deg" }] },
  leanRight: { transform: [{ rotate: "1deg" }] },
  chip: { width: 54, height: 54, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colours.pictureBlack },
  chipPicture: { width: 50, height: 50 },
  grow: { flex: 1, gap: 2 },
  pressed: { opacity: 0.9 },
});
