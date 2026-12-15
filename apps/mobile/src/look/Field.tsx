import { useState } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { colours, shadows, sizes } from "./colours";
import { useDoneBar } from "./DoneBar";
import { Icon, type IconName } from "./Icon";
import { MOST_TEXT_GROWTH } from "./sizing";
import { fonts, Txt } from "./Txt";

interface FieldProps {
  /** Above the box, and what a screen reader calls it. */
  label: string;
  /** No words above the box: its own faint words say what goes in it. */
  bare?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  keyboard?: TextInputProps["keyboardType"];
  /** What the phone may offer to fill in: its saved email, or a code from a message. */
  fills?: TextInputProps["autoComplete"];
  maxLength?: number;
  /** Wide-set digits, for a code. */
  spaced?: boolean;
  /** Opens with the keyboard up: the one thing this step is for. */
  ready?: boolean;
  onDone?: () => void;
  /** A person's name: each word starts with a capital. */
  name?: boolean;
  /** Several lines of words: the box starts this many lines tall and grows with them. */
  lines?: number;
  /** Shown, and not changed while something is being saved. */
  disabled?: boolean;
  /** A small orange sign inside the box's start, saying what goes in it (sign-in's envelope, 12e). */
  icon?: IconName;
  /** The sign alone, grey, with no box round it: a search box's magnifier (32c-ii-a). */
  iconBare?: boolean;
  /** A white box with dark words, on a coloured box (sign-in's, 12e). */
  light?: boolean;
  /** Pressed into to type: a page may move the box where what it changes is seen over the keyboard (the Library's search). */
  onFocus?: () => void;
}

/** One line to type in, as tall as a main button; its edge turns orange while it is typed in.
 *  The box is a View round the input: Android drops an input's own padding when its edge is restyled. */
export function Field({ label, bare = false, value, onChange, placeholder, keyboard, fills, maxLength, spaced = false, ready = false, onDone, name = false, lines, disabled = false, icon, iconBare = false, light = false, onFocus }: FieldProps) {
  const many = lines !== undefined && lines > 1;
  const [on, setOn] = useState(false);
  // An iPhone's number keypad, and a box of several lines, has no key that puts the keyboard away (41b-ii).
  const done = useDoneBar(keyboard, many, onDone);
  return (
    <View style={styles.field}>
      {bare ? null : (
        <Txt kind="tiny" style={styles.label}>
          {label}
        </Txt>
      )}
      <View style={[styles.box, many ? [styles.manyBox, { minHeight: LINE * lines + 24 }] : null, icon === undefined ? null : styles.withIcon, on ? styles.on : null, light ? styles.light : null]}>
        {icon === undefined ? null : (
          <View style={iconBare ? styles.iconBare : styles.icon}>
            <Icon name={icon} size={18} colour={iconBare ? "textSoft" : "orange"} />
          </View>
        )}
        <TextInput
          accessibilityLabel={label}
          accessibilityState={{ disabled }}
          editable={!disabled}
          maxFontSizeMultiplier={MOST_TEXT_GROWTH}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={light ? colours.lightPlaceholder : colours.textFaint}
          keyboardType={keyboard}
          autoComplete={fills}
          autoCapitalize={name ? "words" : many ? "sentences" : "none"}
          autoCorrect={many}
          multiline={many}
          maxLength={maxLength}
          autoFocus={ready}
          onSubmitEditing={onDone}
          onFocus={() => {
            setOn(true);
            onFocus?.();
          }}
          onBlur={() => {
            setOn(false);
          }}
          selectionColor={colours.orange}
          style={[styles.input, icon === undefined ? null : styles.inputBeside, light ? styles.lightInput : null, many ? [styles.manyInput, { minHeight: LINE * lines }] : null, spaced && value !== "" ? styles.spaced : null]}
          {...done.input}
        />
      </View>
      {done.bar}
    </View>
  );
}

/** One line of words in a box of several. */
const LINE = 21;

const styles = StyleSheet.create({
  field: { gap: 8 },
  // Read without leaning in (14f): the small capitals over a box at 7 to 1, as every word.
  label: { textTransform: "uppercase", letterSpacing: 0.9, color: colours.textSoft },
  box: {
    height: sizes.button,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colours.fieldLine,
    backgroundColor: colours.field,
    paddingHorizontal: 16,
  },
  withIcon: { height: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 6, paddingRight: 14 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.orangeFill,
    borderWidth: 1,
    borderColor: colours.orangeLine,
  },
  iconBare: { width: 28, height: 40, alignItems: "flex-end", justifyContent: "center" },
  inputBeside: { flex: 1, height: 50 },
  light: { backgroundColor: colours.light, borderColor: colours.light },
  lightInput: { color: colours.onLight },
  input: { height: sizes.button - 2, padding: 0, color: colours.text, fontFamily: fonts.regular, fontSize: 15 },
  // Several lines: the box grows with the words (minHeight, never height), the words start at its top.
  manyBox: { height: undefined, paddingVertical: 12 },
  manyInput: { height: undefined, lineHeight: LINE, textAlignVertical: "top" },
  on: { borderColor: colours.fieldOnLine, backgroundColor: colours.fieldOn, boxShadow: shadows.fieldOn },
  spaced: { fontSize: 18, letterSpacing: 7 },
});
