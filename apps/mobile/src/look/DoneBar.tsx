// What puts an iPhone's keyboard away where the keyboard has no key for it (ROADMAP Stage 5 item 41b-ii): a number keypad
// has no return key, and in a box of several lines the return key starts a new line. On Android the phone's own back closes
// any keyboard; on an iPhone somebody typing grams or a weight was left with the keypad over Save. The iPhone's own apps put
// a bar with Done over such a keypad: this is that bar, in the look.
import { useId, type ReactNode } from "react";
import { InputAccessoryView, Keyboard, Platform, StyleSheet, View, type TextInputProps } from "react-native";
import { Button } from "./Button";
import { colours, sizes } from "./colours";

type KeyboardKind = NonNullable<TextInputProps["keyboardType"]>;

/** The keyboards an iPhone draws with no key that puts them away. */
const NO_RETURN: ReadonlySet<KeyboardKind> = new Set<KeyboardKind>(["number-pad", "decimal-pad", "numeric", "phone-pad"]);

/** Whether a box needs the bar: on an iPhone, a keyboard with no return key, or a box of several lines. */
export function needsDoneBar(os: string, keyboard: TextInputProps["keyboardType"], manyLines: boolean): boolean {
  return os === "ios" && (manyLines || (keyboard !== undefined && NO_RETURN.has(keyboard)));
}

/** What a screen reader says of the bar's Done, so it is never taken for a page's own Done. */
export const DONE_SAYS = "Close the keyboard";

/** For one box: `input`, spread on its TextInput, ties the bar to it; `bar`, drawn beside it, is the bar (nothing where it
 *  is not needed). Done does what Android's own key does on the same keypad (`onDone`, the box's submit, a box of one line
 *  only), then puts the keyboard away. */
export function useDoneBar(keyboard: TextInputProps["keyboardType"], manyLines = false, onDone?: () => void): { input: { inputAccessoryViewID?: string }; bar: ReactNode } {
  const id = `done-bar-${useId()}`;
  if (!needsDoneBar(Platform.OS, keyboard, manyLines)) return { input: {}, bar: null };
  return {
    input: { inputAccessoryViewID: id },
    bar: (
      <InputAccessoryView nativeID={id} backgroundColor={colours.raised}>
        {/* Named as the box's own tie to it, so a test finds the bar of each box. */}
        <View testID={id} style={styles.bar}>
          <Button
            kind="link"
            label="Done"
            say={DONE_SAYS}
            onPress={() => {
              if (!manyLines) onDone?.();
              Keyboard.dismiss();
            }}
          />
        </View>
      </InputAccessoryView>
    ),
  };
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingHorizontal: sizes.edge - 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colours.lineStrong,
    backgroundColor: colours.raised,
  },
});
