import { ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { Options } from "../../look/Choice";
import { Field } from "../../look/Field";
import { ASK_MOST } from "../../look/sizing";
import { Txt } from "../../look/Txt";
import { reportNoteLine } from "./updatesView";

/** Why something is reported: one reason, and a note for the staff that may be left empty. A post, a comment and a person's
 *  photo each bring their own words and reasons. */
export function ReportFields<R extends string>({ line, noteLabel, notePlaceholder, reasons, reason, onReason, note, onNote, disabled }: { line: string; noteLabel: string; notePlaceholder: string; reasons: readonly { id: R; word: string }[]; reason: R | null; onReason: (reason: R) => void; note: string; onNote: (note: string) => void; disabled: boolean }) {
  const { height } = useWindowDimensions();
  const room = reportNoteLine(note);
  return (
    <ScrollView style={{ maxHeight: height * ASK_MOST }} contentContainerStyle={styles.gap} keyboardShouldPersistTaps="handled">
      <Txt colour="text">{line}</Txt>
      <Options options={reasons.map((r) => ({ value: r.id, label: r.word }))} selected={reason} onPick={onReason} solid disabled={disabled} />
      <Field label={noteLabel} value={note} onChange={onNote} placeholder={notePlaceholder} lines={3} />
      <Txt kind="small" colour={room.over ? "badText" : "textSoft"} style={styles.right}>
        {room.text}
      </Txt>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  right: { textAlign: "right" },
});
