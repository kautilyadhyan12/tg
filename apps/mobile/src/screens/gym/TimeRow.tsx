import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { colours, sizes } from "../../look/colours";
import { MOST_TEXT_GROWTH } from "../../look/sizing";
import { usePageSize } from "../../look/Sides";
import { fonts, Txt, WHOLE_LETTERS } from "../../look/Txt";

// One row of a timetable (44c, Kd's drawing): when, large, with a smaller line under it; a bar; what it is, with one fact; and
// its button. A class, a training session and an inbox message are all this row, so the three pages read alike.

interface TimeRowProps {
  when: string;
  /** Beside the time, small: "PM". */
  half?: string | null;
  /** Under the time: "60 min", "Wed 23 Dec", "hours ago". */
  under?: string | null;
  /** In the time's place: a pinned note's pin. */
  mark?: ReactNode;
  /** The time column's width at the phone's usual text, one for all of a page's rows so their bars line up. */
  wide: number;
  bar: "orange" | "grey" | "gold";
  /** The first of its list has no line over it. */
  first: boolean;
  /** Over or already read: its time a little softer. */
  quiet?: boolean;
  /** A message's words run long: its time stays at the top beside them, and its bar runs their whole length. */
  long?: boolean;
  children: ReactNode;
  /** What can be pressed, at the right; under the words where the phone is too narrow for both. */
  acts?: ReactNode;
  /** Lines under the row, in line with its words. */
  below?: ReactNode;
  testID?: string;
}

const BAR = 3;
const GAP = 14;

export function TimeRow({ when, half = null, under = null, mark, wide, bar, first, quiet = false, long = false, children, acts, below, testID }: TimeRowProps) {
  const column = Math.round(wide * Math.min(MOST_TEXT_GROWTH, Math.max(1, usePageSize().fontScale)));
  return (
    <View testID={testID} style={[styles.row, first ? null : styles.line]}>
      <View style={[styles.main, long ? styles.top : null]}>
        <View style={{ width: column }}>
          {mark ?? (
            <Txt style={styles.when} colour={quiet ? "textSoft" : "text"} numberOfLines={1} fit>
              {when}
              {half === null ? null : <Txt style={styles.half} colour={quiet ? "textSoft" : "text"}>{` ${half}`}</Txt>}
            </Txt>
          )}
          {under === null ? null : (
            <Txt kind="small" numberOfLines={1} fit>
              {under}
            </Txt>
          )}
        </View>
        <View style={[styles.bar, styles[bar]]} />
        <View style={styles.body}>
          <View style={styles.words}>{children}</View>
          {acts === undefined || acts === null ? null : <View style={styles.acts}>{acts}</View>}
        </View>
      </View>
      {below === undefined || below === null ? null : <View style={[styles.below, { paddingLeft: column + BAR + GAP * 2 }]}>{below}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 14, gap: 8 },
  line: { borderTopWidth: 1, borderTopColor: colours.line },
  main: { flexDirection: "row", alignItems: "center", gap: GAP },
  top: { alignItems: "flex-start" },
  when: { fontFamily: fonts.bold, fontSize: 18, ...WHOLE_LETTERS },
  half: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  bar: { width: BAR, alignSelf: "stretch", borderRadius: 2, minHeight: 36 },
  orange: { backgroundColor: colours.orange },
  grey: { backgroundColor: colours.grab },
  gold: { backgroundColor: colours.gold },
  // The words keep room for themselves; the button goes under them where both do not fit in one line.
  body: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 8 },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 104, gap: 2 },
  acts: { flexShrink: 0, maxWidth: "100%", alignItems: "flex-end", gap: 2, marginLeft: "auto" },
  below: { gap: 6, paddingRight: sizes.edge / 2 },
});
