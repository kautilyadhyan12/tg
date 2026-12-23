import { Children, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { colours } from "./colours";
import { Icon } from "./Icon";
import { Txt } from "./Txt";

// Lines of one shape (44b, Kd's drawing of My membership): a name at the left, one fact about it at the right, and an arrow
// where it opens a page of its own. A fact in orange waits for the person.

export function LineGroup({ heading, testID, children }: { heading: string; testID?: string; children: ReactNode }) {
  const lines = Children.toArray(children);
  if (lines.length === 0) return null;
  return (
    <View testID={testID}>
      <Txt kind="eyebrow" style={styles.heading}>
        {heading}
      </Txt>
      {lines.map((line, i) => (
        <View key={i} style={i === 0 ? null : styles.rule}>
          {line}
        </View>
      ))}
    </View>
  );
}

interface LineRowProps {
  name: string;
  fact?: string | null;
  /** The fact waits for the person: something to pay, to sign or to put right. */
  waits?: boolean;
  /** What a screen reader calls it, where its name alone does not say what it does; the fact is read after it. */
  say?: string;
  testID?: string;
  /** Null for a line that opens nothing. */
  onPress: (() => void) | null;
}

export function LineRow({ name, fact = null, waits = false, say, testID, onPress }: LineRowProps) {
  const inside = (
    <>
      <Txt kind="strong" style={styles.name}>
        {name}
      </Txt>
      <Txt kind="small" colour={waits ? "orange" : "text"} style={styles.fact}>
        {fact ?? ""}
      </Txt>
      {onPress === null ? null : <Icon name="go" size={16} colour="textSoft" />}
    </>
  );
  if (onPress === null)
    return (
      <View testID={testID} style={styles.line}>
        {inside}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={say ?? name}
      {...(fact === null || fact === "" ? {} : { accessibilityValue: { text: fact } })}
      onPress={onPress}
      style={({ pressed }) => [styles.line, pressed ? styles.pressed : null]}
    >
      {inside}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: 8, marginBottom: 2 },
  rule: { borderTopWidth: 1, borderTopColor: colours.line },
  line: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  // The name keeps its words whole; the fact takes the rest of the line and goes on under itself.
  name: { flexShrink: 1, maxWidth: "62%" },
  fact: { flex: 1, textAlign: "right" },
  pressed: { opacity: 0.7 },
});
